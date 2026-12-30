// Page / Component 实例、setData 和虚拟节点 diff。
import { renderNodes } from './wxml.js'
import { fixCss } from './wxss.js'
import { dispatch, installAnimationEvents, reportError } from './events.js'
import { builtins } from './builtins.js'
import { api } from './wx-api.js'

// ---------- 数据工具 ----------

export function clone(v) {
  if (typeof v === 'function') return undefined
  if (v === null || typeof v !== 'object') return v
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v
  if (v instanceof Date) return new Date(v)
  if (Array.isArray(v)) return v.map(clone)
  const o = {}
  for (const k of Object.keys(v)) o[k] = clone(v[k])
  return o
}

const pathCache = new Map()
function parsePath(p) {
  let r = pathCache.get(p)
  if (!r) {
    r = [...p.matchAll(/[^.[\]]+/g)].map((m) => m[0])
    // [0] 是数组下标，.0 是对象键；创建中间容器时要区分。
    r.kinds = [...p.matchAll(/(\[)?[^.[\]]+/g)].map((m) => Boolean(m[1]))
    pathCache.set(p, r)
  }
  return r
}

/** 沿路径复制后再改：引用变了就代表内容变了，没改到的子组件不会被误触发。 */
function setPath(data, path, value) {
  const keys = parsePath(path)
  let o = data
  for (let i = 0; i < keys.length - 1; i++) {
    const v = o[keys[i]]
    if (v === null || typeof v !== 'object') o[keys[i]] = keys.kinds[i + 1] ? [] : {}
    else o[keys[i]] = Array.isArray(v) ? [...v] : { ...v }
    o = o[keys[i]]
  }
  o[keys.at(-1)] = value
}

/** 模板里现写的 {{[a, b]}} 每次都是新对象，只能比内容。 */
function sameValue(a, b, literal) {
  if (Object.is(a, b)) return true
  if (!literal || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  const k = Object.keys(a)
  return k.length === Object.keys(b).length && k.every((x) => sameValue(a[x], b[x], true))
}

const getPath = (data, path) => parsePath(path).reduce((o, k) => o?.[k], data)

const ZERO = new Map([[String, ''], [Number, 0], [Boolean, false], [Array, []], [Object, null], [null, null]])

function coerce(type, value, optional, where) {
  const ok = (t, v) => (t === null || t === undefined)
    || (t === String && typeof v === 'string') || (t === Number && typeof v === 'number')
    || (t === Boolean && typeof v === 'boolean') || (t === Array && Array.isArray(v))
    || (t === Object && (v === null || (typeof v === 'object' && !Array.isArray(v))))
  if (value === undefined) return clone(ZERO.get(type) ?? null)
  if (ok(type, value) || optional?.some((t) => ok(t, value))) return value
  if (type === Boolean) return Boolean(value)
  if (type === String && typeof value === 'number') return String(value)
  if (type === Number && typeof value === 'string' && value.trim() !== '' && !Number.isNaN(+value)) return +value
  console.warn(`[component] ${where} received type-uncompatible value: expected <${type?.name}> but get ${value === null ? 'null' : typeof value} value.`)
  return type === String ? (value === null ? '' : String(value)) : clone(ZERO.get(type))
}

// ---------- 定义归一化 ----------

const LIFETIMES = ['created', 'attached', 'ready', 'moved', 'detached', 'error']

export function normalizeComponent(o, path) {
  const def = { path, isPage: false, properties: {}, data: {}, methods: {}, observers: [], lifetimes: {}, pageLifetimes: {}, options: { ...o.options }, externalClasses: o.externalClasses ?? [], relations: o.relations, exportFn: o.export }
  const add = (map, k, f) => { if (typeof f === 'function') (map[k] ??= []).push(f) }
  const merge = (x) => {
    for (const b of x.behaviors ?? []) {
      if (typeof b === 'string') { if (!b.startsWith('wx://')) console.warn(`[component] 不支持 behavior ${b}`) } else merge(b)
    }
    for (const [k, v] of Object.entries(x.properties ?? {})) {
      def.properties[k] = v === null || typeof v === 'function' ? { type: v } : v
    }
    Object.assign(def.data, clone(typeof x.data === 'function' ? {} : x.data))
    Object.assign(def.methods, x.methods)
    for (const l of LIFETIMES) add(def.lifetimes, l, x.lifetimes?.[l] ?? x[l])
    for (const [k, f] of Object.entries(x.pageLifetimes ?? {})) add(def.pageLifetimes, k, f)
    for (const [k, f] of Object.entries(x.observers ?? {})) def.observers.push({ fields: k.split(',').map((s) => s.trim()), fn: f })
  }
  merge(o)
  return def
}

export function normalizePage(o, path) {
  const def = { path, isPage: true, properties: {}, data: {}, methods: {}, observers: [], lifetimes: {}, pageLifetimes: {}, options: { ...o.options }, externalClasses: [] }
  const merge = (x) => {
    for (const b of x.behaviors ?? []) if (typeof b !== 'string') merge(b)
    for (const [k, v] of Object.entries(x)) {
      if (k === 'data') Object.assign(def.data, clone(v))
      else if (k === 'methods') Object.assign(def.methods, v)
      else if (!['behaviors', 'options', 'properties', 'lifetimes', 'observers', 'pageLifetimes'].includes(k)) def.methods[k] = v
    }
  }
  merge(o)
  return def
}

// ---------- 渲染调度 ----------

const dirty = new Set()
const attachQueue = []
let patching = false

export function flush() {
  if (patching) return
  while (dirty.size || attachQueue.length) {
    if (dirty.size) {
      const inst = dirty.values().next().value
      dirty.delete(inst)
      if (inst.__destroyed) continue
      patching = true
      try { inst.__render() } catch (e) { reportError(e, `${inst.is} 渲染`) } finally { patching = false }
      continue
    }
    attachQueue.shift()()
  }
}

let instSeq = 0

export class Instance {
  constructor(def, { page, owner, host, root, props = {} }) {
    this.is = def.path
    this.__def = def
    this.__page = page
    this.__owner = owner
    this.__host = host
    this.__root = root
    this.__vnodes = []
    this.__id = ++instSeq
    this.__extClass = {}
    this.id = host?.id ?? ''
    this.dataset = host?.__dataset ?? {}
    this.data = clone(def.data)
    for (const [k, p] of Object.entries(def.properties)) {
      this.data[k] = clone(p.value !== undefined ? p.value : ZERO.get(p.type ?? null) ?? null)
    }
    this.properties = this.data
    for (const [k, v] of Object.entries(def.methods)) this[k] = v
    this.__life('created')
    this.__setProps(props, true)
  }

  __life(name, ...args) {
    for (const f of this.__def.lifetimes[name] ?? []) {
      try { f.apply(this, args) } catch (e) { reportError(e, `${this.is} ${name}`) }
    }
  }

  __pageLife(name, ...args) {
    for (const f of this.__def.pageLifetimes[name] ?? []) {
      try { f.apply(this, args) } catch (e) { reportError(e, `${this.is} pageLifetimes.${name}`) }
    }
  }

  __setProps(props, first = false) {
    const changed = {}
    for (const [k, v] of Object.entries(props)) {
      const p = this.__def.properties[k]
      const next = clone(coerce(p.type ?? null, v, p.optionalTypes, `${this.is} 的属性 ${k}`))
      if (!first && next === this.data[k] && (next === null || typeof next !== 'object')) continue
      changed[k] = next
    }
    if (Object.keys(changed).length) this.__apply(changed)
  }

  __apply(patch) {
    const old = {}
    for (const [k, v] of Object.entries(patch)) {
      if (this.__def.properties[k]) old[k] = this.data[k]
      setPath(this.data, k, v)
    }
    this.__observe(Object.keys(patch))
    for (const k of Object.keys(old)) {
      if (old[k] === this.data[k]) continue
      let f = this.__def.properties[k].observer
      if (typeof f === 'string') f = this[f]
      try { f?.call(this, this.data[k], old[k], [k]) } catch (e) { reportError(e, `${this.is} 属性 ${k} 的 observer`) }
    }
    dirty.add(this)
  }

  __observe(paths) {
    const norm = paths.map((p) => parsePath(p).join('.'))
    const hit = (field) => {
      if (field === '**') return true
      const deep = field.endsWith('.**')
      const f = parsePath(deep ? field.slice(0, -3) : field).join('.')
      return norm.some((p) => p === f || f.startsWith(`${p}.`) || (deep && p.startsWith(`${f}.`)))
    }
    for (const o of this.__def.observers) {
      if (!o.fields.some(hit)) continue
      const args = o.fields.map((f) => (f === '**' ? this.data : getPath(this.data, f.replace(/\.\*\*$/, ''))))
      try { o.fn.apply(this, args) } catch (e) { reportError(e, `${this.is} observers "${o.fields.join(', ')}"`) }
    }
  }

  setData(patch, cb) {
    if (this.__destroyed) return
    const next = {}
    for (const [k, v] of Object.entries(patch ?? {})) {
      if (v === undefined) {
        if (getPath(this.data, k) !== undefined) console.warn(`[setData] ${this.is} 把 "${k}" 设成了 undefined，真机不会更新这一项`)
        continue
      }
      next[k] = clone(v)
    }
    this.__apply(next)
    flush()
    if (cb) setTimeout(() => { try { cb.call(this) } catch (e) { reportError(e, `${this.is} setData 回调`) } })
  }

  groupSetData(fn) { fn?.() }

  __render() {
    const next = renderNodes(this.__def.template, this.data)
    patchChildren(this.__root, this.__vnodes, next, this)
    this.__vnodes = next
  }

  triggerEvent(name, detail = {}, opt = {}) {
    if (!this.__host) return
    dispatch(this.__host, name, detail, { bubbles: Boolean(opt?.bubbles), composed: Boolean(opt?.composed), capture: Boolean(opt?.capturePhase) })
  }

  __find(selector, all) {
    const list = api.query(this.__root, selector, true).filter((e) => e.__inst).map((e) => e.__inst.__def.exportFn ? e.__inst.__def.exportFn.call(e.__inst) : e.__inst)
    return all ? list : list[0] ?? null
  }

  selectComponent(s) { return this.__find(s, false) }
  selectAllComponents(s) { return this.__find(s, true) }
  selectOwnerComponent() { return this.__owner ?? null }
  getRelationNodes() { console.warn('[component] 预览不支持 relations'); return [] }
  createSelectorQuery() { return api.createSelectorQuery().in(this) }
  createIntersectionObserver(o) { return api.createIntersectionObserver(this, o) }
  createMediaQueryObserver() { return { observe() {}, disconnect() {} } }
  getTabBar() { return this.__page?.tabBar ?? null }
  getPageId() { return `pageId:${this.__page?.id}` }
  animate(selector, frames, duration, a, b) { api.animate(this, selector, frames, duration, typeof a === 'function' ? a : b) }
  clearAnimation(selector, a, b) { api.clearAnimation(this, selector, typeof a === 'function' ? a : b) }
  getOpenerEventChannel() { return this.__page?.eventChannel ?? api.eventChannel() }
  applyAnimatedStyle() { console.warn('[component] 预览不支持 worklet 动画') }
  clearAnimatedStyle() {}
  setUpdatePerformanceListener() {}
  getPassiveEvent(cb) { cb?.({}) }
  setPassiveEvent() {}
  setInitialRenderingCache() {}
  getAppBar() { return null }
  hasBehavior() { return false }
}

// ---------- 挂载自定义组件 ----------

export function mountComponent(def, tag, { page, owner, props }, before) {
  const host = page.doc.createElement(`wx-${tag}`)
  before?.(host)
  const root = host.attachShadow({ mode: 'open' })
  root.adoptedStyleSheets = page.sheetsFor(def)
  if (def.options.virtualHost) host.style.display = 'contents'
  installAnimationEvents(root)
  const inst = new Instance(def, { page, owner, host, root, props })
  host.__inst = inst
  dirty.add(inst)
  attachQueue.push(() => {
    if (inst.__destroyed) return
    inst.__life('attached')
    flush()
    page.whenReady(() => { if (!inst.__destroyed) inst.__life('ready') })
  })
  page.instances.add(inst)
  return host
}

export function destroyTree(node) {
  if (node.__inst && !node.__inst.__destroyed) {
    node.__inst.__life('detached')
    node.__inst.__destroyed = true
    node.__inst.__page.instances.delete(node.__inst)
  }
  if (node.nodeType !== 1) return
  node.__b?.removed?.(node)
  for (const c of node.childNodes) destroyTree(c)
  if (node.__inst) for (const c of node.shadowRoot.childNodes) destroyTree(c)
}

// ---------- 节点 ----------

const COMMON = new Set(['class', 'style', 'id', 'hidden', 'slot'])
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
const unknown = new Set()

function mapClass(value, inst) {
  const s = value === undefined || value === null || value === true ? '' : Array.isArray(value) ? value.join(' ') : String(value)
  if (!inst.__def.externalClasses.length) return s
  return s.split(/\s+/).map((c) => inst.__extClass[c] ?? c).join(' ')
}

export function writeStyle(el) {
  const css = `${el.__userStyle ?? ''}${el.__sysStyle ? `;${el.__sysStyle}` : ''}`
  if (css) el.setAttribute('style', css)
  else el.removeAttribute('style')
}

/** 内置组件自己要改的样式放这里，不会被模板里的 style 更新冲掉。 */
export function setSysStyle(el, css) {
  el.__sysStyle = css
  writeStyle(el)
}

function applyCommon(el, name, value, inst) {
  if (name === 'class') {
    const hover = el.__hoverClass?.split(/\s+/).filter((c) => el.classList.contains(c)) ?? []
    el.setAttribute('class', [mapClass(value, inst), ...hover].join(' '))
  } else if (name === 'style') {
    if (value && typeof value === 'object') console.warn(`[wxml] ${inst.is} 的 style 需要字符串，收到了对象`)
    el.__userStyle = typeof value === 'string' ? fixCss(value, inst.__page.insets) : ''
    writeStyle(el)
  } else if (name === 'id') { el.id = value ?? ''; if (el.__inst) el.__inst.id = el.id } else if (name === 'hidden') {
    el.toggleAttribute('hidden', Boolean(value) && value !== undefined)
  } else if (name === 'slot') el.setAttribute('slot', value ?? '')
}

function applyAttr(el, name, value, inst) {
  if (COMMON.has(name)) applyCommon(el, name, value, inst)
  else if (name.startsWith('data-')) {
    const k = camel(name.slice(5).toLowerCase())
    ;(el.__dataset ??= {})[k] = clone(value)
    el.setAttribute(name.toLowerCase(), typeof value === 'object' ? '' : String(value))
  } else if (name.startsWith('mark:')) (el.__mark ??= {})[name.slice(5)] = value
  else if (name.startsWith('generic:')) console.warn('[wxml] 预览不支持抽象节点 generic:')
  else if (name === 'animation') api.playAnimation(el, value)
  else if (name === 'hover-class') el.__hoverClass = value
  else if (name.startsWith('aria-')) el.setAttribute(name, value)
  else return false
  return true
}

function createDom(v, inst) {
  const doc = inst.__page.doc
  if (v.text !== undefined) return doc.createTextNode(v.text)
  if (v.tag === 'slot') {
    const s = doc.createElement('slot')
    if (v.attrs.name) s.name = v.attrs.name
    return s
  }
  const compDef = inst.__def.components?.[v.tag]
  let el
  if (compDef) {
    const props = {}
    for (const [k, val] of Object.entries(v.attrs)) {
      const n = camel(k)
      if (compDef.properties[n]) props[n] = val
    }
    el = mountComponent(compDef, v.tag, { page: inst.__page, owner: inst, props }, (host) => {
      host.__owner = inst
      host.__comp = compDef
      for (const [k, val] of Object.entries(v.attrs)) applyAttr(host, k, val, inst)
    })
    setExtClasses(el, v.attrs, inst)
  } else {
    const b = builtins[v.tag]
    if (!b && !unknown.has(v.tag)) {
      unknown.add(v.tag)
      console.warn(`[wxml] 预览不支持 <${v.tag}>，按 <view> 渲染（${v.where.file}:${v.where.line}）；若是自定义组件，请检查 usingComponents`)
    }
    el = doc.createElement(`wx-${v.tag}`)
    el.__owner = inst
    el.__props = {}
    if (!b) el.style.display = 'block'
    el.__b = b
    if (b?.shadow) {
      const root = el.attachShadow({ mode: 'open' })
      root.innerHTML = b.shadow
    }
    b?.setup?.(el, {
      page: inst.__page,
      emit: (type, detail, opt) => dispatch(el, type, detail, opt),
      model: (name, value) => {
        const path = el.__model?.[name]
        if (path) inst.setData({ [path]: value })
      },
    })
    for (const [k, val] of Object.entries(v.attrs)) setBuiltinAttr(el, k, val, inst, true)
    if (b?.attached) attachQueue.push(() => { if (el.isConnected) b.attached(el) })
  }
  el.__events = v.events
  el.__model = v.model
  if (compDef && v.model) {
    el.__inst.__model = v.model
    bindComponentModel(el.__inst, inst)
  }
  patchChildren(el, [], v.children, inst)
  return el
}

/** 组件上的 model:xx：组件内部 setData 该属性时，同步写回父级。 */
function bindComponentModel(child, parent) {
  const set = child.setData
  child.setData = function (patch, cb) {
    set.call(this, patch, cb)
    for (const [prop, path] of Object.entries(this.__model)) {
      if (patch && prop in patch) parent.setData({ [path]: patch[prop] })
    }
  }
}

function setExtClasses(el, attrs, inst) {
  const child = el.__inst
  let changed = false
  for (const name of child.__def.externalClasses) {
    const next = mapClass(attrs[name], inst)
    if (child.__extClass[name] !== next) { child.__extClass[name] = next; changed = true }
  }
  if (changed) { child.__forceClass = true; dirty.add(child) }
}

function setBuiltinAttr(el, name, value, inst, first) {
  if (applyAttr(el, name, value, inst)) return
  el.__props[name] = value
  const type = typeof value
  // 反映到 DOM 上，供内置样式的属性选择器使用。
  if (value === false || value === undefined || value === null) el.removeAttribute(name)
  else if (type !== 'object' && type !== 'function' && String(value).length < 200) { try { el.setAttribute(name, value === true ? '' : String(value)) } catch { /* 属性名不合法时忽略 */ } }
  try { el.__b?.update?.(el, name, value, first) } catch (e) { reportError(e, `<${el.localName.slice(3)}> 的属性 ${name}`) }
}

function patchNode(o, v, inst) {
  const el = o.el
  v.el = el
  if (v.text !== undefined) { if (o.text !== v.text) el.data = v.text; return }
  if (v.tag === 'slot') { if (o.attrs.name !== v.attrs.name) el.name = v.attrs.name ?? ''; return }
  el.__events = v.events
  const child = el.__inst
  const props = {}
  for (const [k, val] of Object.entries(v.attrs)) {
    if (sameValue(o.attrs[k], val, v.where.literal?.has(k)) && !(k === 'class' && inst.__forceClass)) continue
    if (child) {
      applyAttr(el, k, val, inst)
      const n = camel(k)
      if (child.__def.properties[n]) props[n] = val
    } else setBuiltinAttr(el, k, val, inst, false)
  }
  if (child) {
    child.__setProps(props)
    if (child.__def.externalClasses.length) setExtClasses(el, v.attrs, inst)
  }
  patchChildren(el, o.children, v.children, inst)
}

function patchChildren(parent, oldList, newList, inst) {
  const old = new Map(oldList.map((v) => [v.key, v]))
  const keep = new Set()
  for (const v of newList) {
    const o = old.get(v.key)
    if (o && o.tag === v.tag && (o.text === undefined) === (v.text === undefined)) keep.add(v.key)
  }
  let structural = false
  for (const o of oldList) {
    if (keep.has(o.key)) continue
    destroyTree(o.el)
    o.el.remove()
    structural = true
  }
  let prev = null
  for (const v of newList) {
    const created = !keep.has(v.key)
    if (created) { v.el = createDom(v, inst); structural = true } else patchNode(old.get(v.key), v, inst)
    const at = prev ? prev.nextSibling : parent.firstChild
    if (at !== v.el) {
      structural = true
      // moveBefore 能保住正在播放的视频和 iframe。
      if (!created && parent.moveBefore) parent.moveBefore(v.el, at)
      else parent.insertBefore(v.el, at)
    }
    prev = v.el
  }
  if (parent === inst.__root) inst.__forceClass = false
  if (structural) parent.__b?.childrenChanged?.(parent)
}
