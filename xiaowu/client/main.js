// 启动、页面栈与路由、__preview 调试入口。
import { cfg, state } from './config.js'
import { loadWxml, resolvePath } from './wxml.js'
import { compileSheet, tagOnlySheet, mapSelector } from './wxss.js'
import { Instance, normalizeComponent, normalizePage, mountComponent, destroyTree, flush, clone } from './component.js'
import { installGestures, onReportedError, reportError } from './events.js'
import { baseCss } from './builtins.js'
import { wx, api, Fail, emitGlobal, eventChannel } from './wx-api.js'
import { ui } from './shell.js'

const $ = (id) => document.getElementById(id)

// ---------- 读取文件 ----------

const textCache = new Map()
function fetchText(file) {
  if (!textCache.has(file)) {
    textCache.set(file, (async () => {
      const r = await fetch(`${__B}dist/${encodeURI(file)}`)
      if (!r.ok) throw new Error(`包内没有 ${file}`)
      return r.text()
    })())
  }
  return textCache.get(file)
}
const optional = (file) => (state.files.has(file) ? fetchText(file) : Promise.resolve(''))

async function readJson(file) {
  const t = await optional(file)
  try { return t ? JSON.parse(t) : {} } catch (e) { throw new Error(`${file} 不是合法 JSON：${e.message}`) }
}

async function readWxss(file, seen = []) {
  if (seen.includes(file)) return ''
  const text = await optional(file)
  const parts = await Promise.all([...text.matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]\)?\s*;/g)].map((m) => readWxss(resolvePath(file, m[1]), [...seen, file])))
  return parts.join('\n') + text.replace(/@import[^;]+;/g, '')
}

// ---------- 定义注册 ----------

let registering = null
const registered = new Map()
const reg = (kind) => (options) => {
  if (!registering) { console.warn(`[${kind}] 在文件加载以外的时机调用，已忽略`); return registering }
  registered.set(registering, { kind, options })
  return registering
}

let importChain = Promise.resolve()
/** 逐个加载脚本，这样能知道 Page()/Component() 属于哪个文件。 */
function runScript(path) {
  const p = importChain.then(async () => {
    registering = path
    try { await import(`${__B}dist/${path}.js`) } finally { registering = null }
  })
  importChain = p.catch(() => {})
  return p
}

const defs = new Map()
function loadDef(path, asPage) {
  const key = `${asPage}:${path}`
  if (!defs.has(key)) defs.set(key, buildDef(path, asPage))
  return defs.get(key)
}

async function buildDef(path, asPage) {
  const [json, template, wxss] = await Promise.all([readJson(`${path}.json`), loadWxml(`${path}.wxml`, fetchText), readWxss(`${path}.wxss`)])
  if (!registered.has(path)) await runScript(path)
  const r = registered.get(path)
  if (!r) throw new Error(`${path}.js 没有调用 Page() 或 Component()`)
  if (!asPage && r.kind === 'Page') throw new Error(`${path} 是页面，不能当组件用`)
  const def = r.kind === 'Page' ? normalizePage(r.options, path) : normalizeComponent(r.options, path)
  Object.assign(def, { json, template, wxss, components: {} })
  def.isPage = asPage
  if (json.styleIsolation) def.options.styleIsolation ??= json.styleIsolation
  // 先放进缓存，组件可以递归引用自己。
  defs.set(`${asPage}:${path}`, def)
  await Promise.all(Object.entries({ ...state.appJson.usingComponents, ...json.usingComponents }).map(async ([tag, p]) => {
    if (/^(plugin|dynamicLib|weui-miniprogram)/.test(p)) { console.warn(`[component] 预览不支持插件/扩展库组件 ${tag}（${p}）`); return }
    const target = resolvePath(json.usingComponents?.[tag] ? path : 'app', p)
    const file = state.files.has(`${target}.json`) || !state.files.has(`${target}/index.json`) ? target : `${target}/index`
    try { def.components[tag] = await loadDef(file, false) } catch (e) { console.error(`[component] <${tag}> 加载失败：${e.message}`) }
  }))
  return def
}

// ---------- 页面 ----------

let pageSeq = 0

class PageView {
  constructor(path, query, def) {
    this.id = ++pageSeq
    this.path = path
    this.query = query
    this.def = def
    this.instances = new Set()
    this.readyQueue = []
    this.isReady = false
    const conf = { ...state.appJson.window, ...def.json }
    this.conf = conf
    this.customNav = conf.navigationStyle === 'custom'
    this.nav = { title: conf.navigationBarTitleText ?? '', textStyle: conf.navigationBarTextStyle ?? 'white', backgroundColor: conf.navigationBarBackgroundColor ?? '#000', loading: false }
    this.nativeTab = isTab(path) && !state.appJson.tabBar.custom
    this.top = this.customNav ? 0 : cfg.navHeight
    this.frameHeight = cfg.height - this.top - (this.nativeTab ? cfg.tabHeight + cfg.safeBottom : 0)
    this.insets = { top: this.customNav ? cfg.statusBar : 0, bottom: this.nativeTab ? 0 : cfg.safeBottom, left: 0, right: 0 }

    const f = document.createElement('iframe')
    f.style.cssText = `top:${this.top}px;height:${this.frameHeight}px`
    $('frames').append(f)
    this.frame = f
    this.win = f.contentWindow
    const doc = f.contentDocument
    doc.open()
    doc.write('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body></body></html>')
    doc.close()
    this.doc = doc
    // 用 iframe 承载页面，vh、fixed 和页面滚动都以「导航栏以下」为准，和真机一致。
    this.fonts = doc.createElement('style')
    this.fonts.textContent = fontCss
    this.meta = doc.createElement('style')
    doc.head.append(this.fonts, this.meta)
    doc.body.__page = this

    this.base = new this.win.CSSStyleSheet()
    this.base.replaceSync(`${pageCss}${baseCss}`)
    this.sheets = new Map()
    this.appSheet = this.compile(state.appWxss, 'app.wxss')
    this.pageSheet = this.compile(def.wxss, `${path}.wxss`)
    this.tagSheet = tagOnlySheet(this.win, [this.appSheet, this.pageSheet])
    doc.adoptedStyleSheets = [this.base, this.appSheet, this.pageSheet]
    installGestures(doc)

    this.win.addEventListener('scroll', () => {
      const top = this.win.scrollY
      if (this.instance.onPageScroll) this.call('onPageScroll', { scrollTop: top })
      const rest = doc.scrollingElement.scrollHeight - this.win.innerHeight - top
      const near = rest <= (conf.onReachBottomDistance ?? 50)
      if (near && !this.near) this.call('onReachBottom')
      this.near = near
    })
  }

  compile(text, file) {
    const { sheet, fonts } = compileSheet(this.win, text, this.insets, file)
    // shadow DOM 里的 @font-face 不生效，统一放到文档上。
    if (fonts.length) this.fonts.textContent += fonts.join('\n')
    return sheet
  }

  sheetsFor(def) {
    if (!this.sheets.has(def)) this.sheets.set(def, this.compile(def.wxss, `${def.path}.wxss`))
    const iso = def.options.styleIsolation
    const shared = iso === 'apply-shared' || iso === 'shared' || def.options.addGlobalClass || def.externalClasses.length
    return [this.base, ...(shared ? [this.appSheet, this.pageSheet] : [this.tagSheet]), this.sheets.get(def)]
  }

  create() {
    const inst = new Instance(this.def, { page: this, owner: null, host: null, root: this.doc.body, props: pickProps(this.def, this.query) })
    Object.assign(inst, { route: this.path, options: this.query, router: router(this), pageRouter: router(this), renderer: 'webview', exitState: undefined, __wxExparserNodeId__: String(this.id), __wxWebviewId__: this.id })
    this.instance = inst
  }

  start() {
    const inst = this.instance
    inst.__render()
    if (isTab(this.path) && state.appJson.tabBar.custom && state.tabBarDef) {
      const host = mountComponent(state.tabBarDef, 'custom-tab-bar', { page: this, owner: inst, props: {} }, (h) => { h.__owner = inst })
      this.doc.documentElement.append(host)
      this.tabHost = host
      this.tabBar = host.__inst
    }
    flush()
    inst.__life('attached')
  }

  whenReady(fn) {
    if (this.isReady) setTimeout(fn)
    else this.readyQueue.push(fn)
  }

  setReady() {
    this.isReady = true
    for (const f of this.readyQueue.splice(0).reverse()) f()
    this.instance.__life('ready')
    this.call('onReady')
  }

  call(name, ...args) {
    const f = this.instance[name]
    if (typeof f !== 'function') return undefined
    try { return f.apply(this.instance, args) } catch (e) { reportError(e, `${this.path} ${name}`) }
  }

  show() {
    this.frame.style.visibility = ''
    this.frame.style.zIndex = 1
    this.visible = true
    for (const i of [...this.instances]) i.__pageLife('show')
    this.instance.__pageLife('show')
    this.call('onShow')
    refreshChrome()
  }

  hide() {
    this.visible = false
    ui.keyboard(false)
    this.call('onHide')
    for (const i of [...this.instances]) i.__pageLife('hide')
    this.instance.__pageLife('hide')
    this.pauseVideos('auto-pause-if-navigate')
  }

  cover() { this.frame.style.visibility = 'hidden'; this.frame.style.zIndex = 0 }

  pauseVideos(attr) {
    for (const el of deepAll(this.doc.body, 'wx-video')) if (el.__props[attr] !== false && el.__props[attr] !== 'false') el.__video.pause()
  }

  destroy() {
    ui.keyboard(false)
    this.call('onUnload')
    this.instance.__life('detached')
    if (this.tabHost) destroyTree(this.tabHost)
    for (const c of [...this.doc.body.childNodes]) destroyTree(c)
    this.instance.__destroyed = true
    this.frame.remove()
  }

  setNav(o) {
    const n = this.nav
    if (o.title !== undefined) n.title = o.title
    if (o.frontColor) n.textStyle = /^(#fff(fff)?|white)$/i.test(o.frontColor) ? 'white' : 'black'
    if (o.backgroundColor) n.backgroundColor = o.backgroundColor
    if (o.loading !== undefined) n.loading = o.loading
    refreshChrome()
  }

  setBodyStyle(css) { this.meta.textContent = `body{${css}}` }
}

const pickProps = (def, query) => Object.fromEntries(Object.entries(query).filter(([k]) => def.properties[k]))
const pageCss = 'html{height:100%;-webkit-text-size-adjust:100%;scrollbar-width:none;-webkit-tap-highlight-color:transparent}body{margin:0;min-height:100%;font-family:-apple-system,"PingFang SC",sans-serif;font-size:16px;user-select:none;touch-action:manipulation}'

// 本机没有苹果字体，用思源黑体顶替，让字宽和字重尽量接近。
const SANS = [['400', 'NotoSansCJKsc-Regular', 'Noto Sans CJK SC'], ['600 900', 'NotoSansCJKsc-Bold', 'Noto Sans CJK SC Bold']]
const fontCss = ['PingFang SC', '-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'SF Pro Display', 'SF Pro Rounded']
  .flatMap((name) => SANS.map(([w, ps, full]) => `@font-face{font-family:"${name}";font-weight:${w};src:local("${ps}"),local("${full}")}`)).join('\n')

// ---------- 路由 ----------

let stack = []
const tabs = new Map()
state.currentPage = () => stack.at(-1) ?? null
const isTab = (path) => Boolean(state.appJson.tabBar?.list?.some((t) => t.pagePath === path))

function parseUrl(url) {
  const cur = state.currentPage()
  const [p, q = ''] = String(url ?? '').split('?')
  const path = resolvePath(cur?.path ?? '', p).replace(/\.html$/, '')
  const query = {}
  for (const kv of q.split('#')[0].split('&').filter(Boolean)) {
    const i = kv.indexOf('=')
    // 和真机一致：路由参数不会自动 decode。
    query[i < 0 ? kv : kv.slice(0, i)] = i < 0 ? '' : kv.slice(i + 1)
  }
  return { path, query }
}

function refreshChrome() {
  const p = state.currentPage()
  if (!p) return
  ui.nav(p, stack.length > 1)
  const t = state.appJson.tabBar
  ui.tabBar(p.nativeTab && !state.tabHidden ? t : null, p.path, (item, index) => {
    if (item.pagePath !== p.path) wx.switchTab({ url: `/${item.pagePath}` })
    p.call('onTabItemTap', { index, pagePath: item.pagePath, text: item.text })
  })
}
state.refreshChrome = refreshChrome

async function openPage(path, query, channel) {
  const def = await loadDef(path, true)
  const p = new PageView(path, query, def)
  p.eventChannel = channel
  p.create()
  return p
}

const frame = () => new Promise((r) => { requestAnimationFrame(() => r()) })

async function launch(p, openType) {
  $('crash')?.remove()
  if (!stack.includes(p)) stack.push(p)
  p.start()
  emitGlobal('appRoute', { path: p.path, query: p.query, openType, webviewId: p.id, routeEventId: `${p.id}` })
  p.call('onLoad', { ...p.query })
  p.show()
  await frame()
  p.setReady()
  p.call('onRouteDone')
  for (const i of [...p.instances]) i.__pageLife('routeDone')
  p.instance.__pageLife('routeDone')
  emitGlobal('appRouteDone', { path: p.path, query: p.query, openType, webviewId: p.id })
}

function checkPath(path) {
  if (!state.appJson.pages.includes(path)) {
    state.app?.onPageNotFound?.({ path, query: {}, isEntryPage: false })
    throw new Fail(`page "${path}" is not found`)
  }
}

const routes = {
  async navigateTo(o) {
    const { path, query } = parseUrl(o.url)
    checkPath(path)
    if (isTab(path)) throw new Fail('can not navigateTo a tabbar page')
    if (stack.length >= 10) throw new Fail('webview count limit exceed')
    const channel = eventChannel()
    for (const [k, f] of Object.entries(o.events ?? {})) channel.on(k, f)
    const next = await openPage(path, query, channel)
    const cur = state.currentPage()
    cur?.hide()
    await launch(next, 'navigateTo')
    cur?.cover()
    return { eventChannel: channel }
  },
  async redirectTo(o) {
    const { path, query } = parseUrl(o.url)
    checkPath(path)
    if (isTab(path)) throw new Fail('can not redirectTo a tabbar page')
    const next = await openPage(path, query)
    const cur = stack.pop()
    if (cur) { tabs.delete(cur.path); cur.destroy() }
    await launch(next, 'redirectTo')
  },
  async reLaunch(o, openType = 'reLaunch') {
    const { path, query } = parseUrl(o.url)
    checkPath(path)
    const next = await openPage(path, query)
    const old = new Set([...stack, ...tabs.values()])
    stack = []
    tabs.clear()
    for (const p of [...old].reverse()) p.destroy()
    if (isTab(path)) tabs.set(path, next)
    await launch(next, openType)
  },
  async switchTab(o) {
    const { path } = parseUrl(o.url)
    if (!isTab(path)) throw new Fail('can not switch to no-tabBar page')
    checkPath(path)
    const cur = state.currentPage()
    if (cur?.path === path) return
    const known = tabs.get(path)
    const next = known ?? await openPage(path, {})
    // 离开的 tab 页只隐藏，叠在上面的普通页销毁。
    if (cur && isTab(cur.path)) cur.hide()
    for (const p of [...stack].reverse()) if (!isTab(p.path)) p.destroy()
    const back = stack.find((p) => isTab(p.path))
    stack = []
    if (known) {
      stack.push(next)
      emitGlobal('appRoute', { path, query: next.query, openType: 'switchTab', webviewId: next.id })
      next.show()
    } else {
      tabs.set(path, next)
      await launch(next, 'switchTab')
    }
    if (back && back !== next) back.cover()
  },
  async navigateBack(o) {
    if (stack.length < 2) throw new Fail('cannot navigate back at first page.')
    const n = Math.min(Math.max(1, o.delta ?? 1), stack.length - 1)
    for (const p of stack.splice(stack.length - n).reverse()) p.destroy()
    const cur = state.currentPage()
    emitGlobal('appRoute', { path: cur.path, query: cur.query, openType: 'navigateBack', webviewId: cur.id })
    cur.show()
  },
}

let routeChain = Promise.resolve()
for (const [name, f] of Object.entries(routes)) {
  api.impl[name] = api.asyncApi(name, (o) => {
    const p = routeChain.then(() => f(o)).catch((e) => {
      if (e instanceof Fail) { console.warn(`[wx.${name}] ${o.url ?? ''} ${e.message}`); throw e }
      showCrash(e)
      throw new Fail(e.message)
    })
    routeChain = p.catch(() => {})
    return p
  })
}

function router(p) {
  const abs = (o) => ({ ...o, url: o.url && `/${resolvePath(p.path, o.url.split('?')[0])}${o.url.includes('?') ? `?${o.url.split('?').slice(1).join('?')}` : ''}` })
  return Object.fromEntries(Object.keys(routes).map((k) => [k, (o = {}) => wx[k](abs(o))]))
}

function showCrash(e) {
  console.error(`[预览] ${e?.stack ?? e}`)
  const d = document.createElement('pre')
  d.id = 'crash'
  d.style.cssText = 'position:absolute;inset:120px 16px auto;z-index:99;margin:0;padding:12px;background:#7f1d1d;color:#fff;font:12px/1.5 monospace;white-space:pre-wrap;word-break:break-all;border-radius:8px;max-height:60%;overflow:auto'
  d.textContent = e?.message ?? String(e)
  $('crash')?.remove()
  $('phone').append(d)
}

// ---------- 全局环境 ----------

const app = {}
Object.assign(globalThis, {
  wx,
  App(o) { Object.assign(app, o); state.app = app },
  Page: reg('Page'),
  Component: reg('Component'),
  Behavior: (o) => o,
  getApp: () => app,
  getCurrentPages: () => stack.map((p) => p.instance),
  requirePlugin: () => { console.warn('[plugin] 预览不支持插件'); return {} },
})

const appCall = (name, arg) => { try { app[name]?.(arg) } catch (e) { reportError(e, `App ${name}`) } }
onReportedError((e) => { app.onError?.(String(e?.stack ?? e)); emitGlobal('error', { message: String(e?.message ?? e), stack: e?.stack }) })
addEventListener('unhandledrejection', (e) => {
  appCall('onUnhandledRejection', { reason: e.reason, promise: e.promise })
  emitGlobal('unhandledRejection', { reason: e.reason, promise: e.promise })
})

// ---------- __preview：截图脚本和控制台都用它 ----------

function deepAll(root, sel) {
  const out = []
  const visit = (r) => {
    out.push(...r.querySelectorAll(sel))
    for (const e of r.querySelectorAll('*')) if (e.__inst) visit(e.shadowRoot)
  }
  visit(root)
  return out
}

/** 找元素：普通选择器会穿透组件；text=文字 按文本找；结尾 @n 取第 n 个（从 0 开始）。 */
function find(target) {
  const m = /^(.*?)(?:@(\d+))?$/s.exec(target)
  const [, sel, nth = '0'] = m
  const scopes = [$('overlay'), $('toast'), $('tabbar'), $('navbar')]
  const p = state.currentPage()
  let list
  if (sel.startsWith('text=')) {
    const t = sel.slice(5)
    const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim()
    const hit = (all) => { const x = all.filter((e) => own(e).includes(t)); const exact = x.filter((e) => own(e) === t); return exact.length ? exact : x }
    list = hit(scopes.flatMap((s) => [...s.querySelectorAll('*')]))
    if (!list.length && p) list = hit(deepAll(p.doc.documentElement, '*'))
  } else {
    const css = sel.split('>>>').map((s) => s.trim())
    list = p ? css.reduce((roots, part) => roots.flatMap((r) => deepAll(r.__inst ? r.shadowRoot : r, part.split(',').map((x) => mapSelector(x.trim())).join(','))), [p.doc.documentElement]) : []
    if (!list.length) list = scopes.flatMap((s) => { try { return [...s.querySelectorAll(sel)] } catch { return [] } })
  }
  const vis = list.filter((e) => e.getClientRects().length)
  return (vis.length ? vis : list)[Number(nth)] ?? null
}

/** 该点最上层的元素不属于 e 时返回它。 */
function coveredBy(e, x, y) {
  let top = e.ownerDocument.elementFromPoint(x, y)
  while (top?.shadowRoot) { const n = top.shadowRoot.elementFromPoint(x, y); if (!n || n === top) break; top = n }
  for (let n = top; n; n = n.assignedSlot || n.parentNode || n.host) if (n === e) return null
  return top
}

/** 返回元素中心在浏览器视口里的坐标，必要时先滚到可见处。 */
function locate(target) {
  const e = find(target)
  if (!e) return { error: `找不到 ${target}` }
  let r = e.getBoundingClientRect()
  if (!r.width && !r.height) return { error: `${target} 没有显示（宽高为 0）` }
  const inPage = e.ownerDocument !== document
  const f = inPage ? state.currentPage().frame.getBoundingClientRect() : { left: 0, top: 0 }
  const vw = inPage ? cfg.width : innerWidth
  const vh = inPage ? state.currentPage().frameHeight : innerHeight
  const cx = () => r.left + r.width / 2
  const cy = () => r.top + r.height / 2
  if (cx() < 0 || cx() > vw || cy() < 0 || cy() > vh) {
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    r = e.getBoundingClientRect()
  }
  const spot = () => [Math.min(vw - 1, Math.max(1, cx())), Math.min(vh - 1, Math.max(1, cy()))]
  let [x, y] = spot()
  let note
  if (inPage && coveredBy(e, x, y)) {
    // 可能只是压在固定底栏下面，滚到中间再试一次。
    e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    r = e.getBoundingClientRect()
    ;[x, y] = spot()
    const top = coveredBy(e, x, y)
    if (top) note = `${target} 的中心被 <${top.localName.replace(/^wx-/, '')} class="${top.getAttribute('class') ?? ''}"> 挡住`
  }
  return { x: x + f.left, y: y + f.top, rect: { left: r.left + f.left, top: r.top + f.top, width: r.width, height: r.height }, note }
}

let appVisible = true
globalThis.__preview = {
  cfg, state, find, locate, emit: emitGlobal,
  get page() { return state.currentPage()?.instance },
  /** 改 mock，立即对之后的调用生效。 */
  setMock(o) { Object.assign(state.mock, o) },
  recorder: api.media.__audio.recorder,
  hide() {
    if (!appVisible) return
    appVisible = false
    const p = state.currentPage()
    p?.hide()
    p?.pauseVideos('auto-pause-if-open-native')
    for (const a of api.media.__audio.live) if (a !== wx.getBackgroundAudioManager()) a.pause()
    appCall('onHide', { reason: 0 })
    emitGlobal('appHide', { reason: 0 })
  },
  show(o = {}) {
    if (appVisible) return
    appVisible = true
    Object.assign(state.enter, o)
    appCall('onShow', structuredClone(state.enter))
    emitGlobal('appShow', structuredClone(state.enter))
    state.currentPage()?.show()
  },
  back() { return stack.length > 1 ? wx.navigateBack() : undefined },
  pullDownRefresh() { state.currentPage().call('onPullDownRefresh') },
  /** 等图片、字体和视频首帧就绪。 */
  async settled(timeout = 8000) {
    const p = state.currentPage()
    if (!p) return
    const media = []
    const visit = (r) => { for (const e of r.querySelectorAll('*')) { if (e.localName === 'img' && e.getAttribute('src') && !e.complete) media.push(new Promise((res) => { e.addEventListener('load', res); e.addEventListener('error', res) })); if (e.localName === 'video' && e.getAttribute('src') && e.readyState < 2 && !e.error) media.push(new Promise((res) => { e.addEventListener('loadeddata', res); e.addEventListener('error', res) })); if (e.shadowRoot) visit(e.shadowRoot) } }
    visit(p.doc)
    await Promise.race([Promise.all([p.doc.fonts.ready, ...media]), new Promise((r) => { setTimeout(r, timeout) })])
    await frame()
  },
}

// ---------- 启动 ----------

async function boot() {
  ui.init()
  const [info, mock] = await Promise.all([fetch(`${__B}info.json`).then((r) => r.json()), loadMock()])
  state.server = info
  if (info.webview && !new URLSearchParams(location.search).has('webview')) cfg.webview = info.webview
  state.files = new Set(info.files)
  state.filesLower = new Map(info.files.map((f) => [f.toLowerCase(), f]))
  state.mock = mock
  for (const [k, v] of Object.entries(mock.storage ?? {})) if (api.storage.get(k) === undefined) api.storage.set(k, v)
  if (info.buildError) throw new Error(`构建失败：\n${info.buildError}`)

  state.appJson = await readJson('app.json')
  const subs = (state.appJson.subPackages ?? state.appJson.subpackages ?? []).flatMap((s) => s.pages.map((x) => `${s.root.replace(/\/$/, '')}/${x}`))
  state.appJson.pages = [...(state.appJson.pages ?? []), ...subs]
  state.appWxss = await readWxss('app.wxss')

  const target = decodeURI(location.hash.replace(/^#\/?/, '')) || mock.page || state.appJson.pages[0]
  const { path, query } = parseUrl(`/${target.replace(/^\//, '')}`)
  $('pages').replaceChildren(...state.appJson.pages.map((x) => { const a = document.createElement('a'); a.href = `${location.search}#/${x}`; a.textContent = x; return a }))
  $('hint').textContent = '点页面名切换；改完代码刷新浏览器即可，会自动重新构建。'
  addEventListener('hashchange', () => location.reload())

  const opts = { path, query, scene: cfg.scene ?? mock.scene ?? 1001, referrerInfo: {}, apiCategory: 'default', ...mock.enterOptions }
  state.launch = clone(opts)
  state.enter = clone(opts)

  if (state.files.has('app.js')) await runScript('app')
  if (state.appJson.tabBar?.custom) state.tabBarDef = await loadDef('custom-tab-bar/index', false)
  $('nav-back').onclick = () => wx.navigateBack()
  appCall('onLaunch', structuredClone(state.launch))
  appCall('onShow', structuredClone(state.enter))
  if (!state.appJson.pages.includes(path)) throw new Error(`app.json 里没有页面 ${path}\n可选：\n${state.appJson.pages.join('\n')}`)
  await (routeChain = routes.reLaunch({ url: `/${target.replace(/^\//, '')}` }, 'appLaunch'))
}

async function loadMock() {
  // 用 import 读取，.mjs 的 mock 可以写函数。
  const m = (await import(`${__B}mock.mjs`)).default ?? {}
  return typeof m === 'function' ? await m() : m
}

globalThis.__previewReady = boot().then(() => __preview.settled()).then(() => ({ ok: true }), (e) => { showCrash(e); return { ok: false, error: e?.message ?? String(e) } })
