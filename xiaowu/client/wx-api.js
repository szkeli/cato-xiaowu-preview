// 模拟 wx.*。未实现的方法会在控制台给出警告并走 fail 回调，不会让页面崩掉。
import { cfg, state } from './config.js'
import { mapSelector } from './wxss.js'
import { resolvePath } from './wxml.js'
import { dispatch, reportError } from './events.js'
import { playVideo } from './builtins.js'
import { ui } from './shell.js'
import { createMedia } from './wx-media.js'
import { createFs } from './wx-fs.js'

const once = new Set()
function warnOnce(msg) {
  if (once.has(msg)) return
  once.add(msg)
  console.warn(msg)
}

const safe = (fn, ...a) => { try { return fn?.(...a) } catch (e) { reportError(e, 'wx 回调') } }
const fire = (set, ...a) => { for (const f of [...set]) safe(f, ...a) }

/** 出错时 throw new Fail('auth deny') → errMsg: "xxx:fail auth deny"。 */
export class Fail extends Error {
  constructor(msg, extra) { super(msg); this.extra = extra }
}

const override = (name) => state.mock.wx?.[name]

/** 异步接口：有回调走回调，没有回调返回 Promise。 */
function asyncApi(name, impl) {
  return (o = {}) => {
    const run = async () => {
      const m = override(name)
      if (m?.fail !== undefined) throw new Fail(m.fail)
      if (m?.success !== undefined) return m.success
      return await impl(o)
    }
    const hasCb = o && (o.success || o.fail || o.complete)
    const p = run().then(
      (r) => ({ ...(r ?? {}), errMsg: `${name}:ok` }),
      (e) => {
        if (!(e instanceof Fail)) console.error(`[wx.${name}]`, e)
        return Promise.reject({ ...(e.extra ?? {}), errMsg: `${name}:fail${e.message ? ` ${e.message}` : ''}` })
      },
    )
    if (!hasCb) return p
    p.then((r) => { safe(o.success, r); safe(o.complete, r) }, (r) => { safe(o.fail, r); safe(o.complete, r) })
    return undefined
  }
}

// ---------- 资源地址 ----------

/** mock.files 可把任意网络地址换成本地文件；以 / 结尾表示前缀替换。 */
function mapFile(url) {
  for (const [from, to] of Object.entries(state.mock.files ?? {})) {
    const target = from.endsWith('/') && url.startsWith(from) ? to.replace(/\/?$/, '/') + url.slice(from.length).split('?')[0] : url === from || url.split('?')[0] === from ? to : null
    if (target !== null) return /^(https?|data):/.test(target) ? target : `/__file?path=${encodeURIComponent(target)}`
  }
  return null
}

function resolve(src, base = '') {
  const s = String(src)
  const m = mapFile(s)
  if (m) return m
  if (fs.has(s)) return fs.url(s)
  if (/^(https?:)?\/\/(tmp|usr|store)\//.test(s) || s.startsWith('wxfile://')) { warnOnce(`[文件] 找不到本地文件 ${s}`); return 'data:,' }
  if (/^([a-z]+:|\/\/)/i.test(s)) return s
  const file = s.startsWith('/') ? s.slice(1) : resolvePath(base, s)
  const clean = decodeURI(file.split(/[?#]/)[0])
  if (!state.files.has(clean)) {
    const other = state.filesLower.get(clean.toLowerCase())
    if (other) {
      warnOnce(`[资源] 大小写不一致：代码写的是 ${clean}，文件是 ${other}。预览仍显示，真机可能找不到`)
      return `${__B}dist/${encodeURI(other)}`
    }
    warnOnce(`[资源] 包内没有 ${clean}（${base || '未知位置'} 引用）`)
  }
  return `${__B}dist/${encodeURI(file)}`
}

const fs = createFs({ Fail, asyncApi, readPackage: (p) => {
  const x = new XMLHttpRequest()
  x.open('GET', `${__B}dist/${p.replace(/^\//, '')}`, false)
  x.overrideMimeType('text/plain; charset=x-user-defined')
  x.send()
  return x.status === 200 ? Uint8Array.from(x.responseText, (c) => c.charCodeAt(0) & 255) : null
} })

// ---------- 网络 ----------

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms) })
const counters = new Map()

const RULE_KEYS = new Set(['method', 'url', 'status', 'data', 'delay', 'fail', 'file', 'responses', 'header'])

function matchMock(method, url) {
  const list = state.mock.request ?? []
  const rules = Array.isArray(list) ? list : Object.entries(list).map(([k, v]) => {
    const m = /^([A-Z]+)\s+(.+)$/.exec(k)
    // 所有字段都是规则字段才当规则，{ code: 0, data: … } 这类普通响应体原样返回。
    const isRule = v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0
      && Object.keys(v).every((x) => RULE_KEYS.has(x)) && (v.status === undefined || typeof v.status === 'number')
    const rule = isRule ? v : { data: v }
    return { method: m?.[1], url: m ? m[2] : k, ...rule }
  })
  const u = new URL(url, 'http://mock.local')
  const re = (p) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*')}$`)
  return rules.find((r) => {
    if (r.method && r.method.toUpperCase() !== method) return false
    const subject = r.url.includes('?') ? u.pathname + u.search : u.pathname
    return re(r.url).test(/^https?:/.test(r.url) ? (r.url.includes('?') ? u.href : u.origin + u.pathname) : subject)
  })
}

async function viaServer(url, { method, header, body }) {
  if (globalThis.__B) { const r = await fetch(url, { method, body }); return { status: r.status, header: Object.fromEntries(r.headers), buf: await r.arrayBuffer() } }
  const r = await fetch('/__proxy', {
    method: 'POST',
    headers: { 'x-preview-url': encodeURIComponent(url), 'x-preview-method': method, 'x-preview-headers': encodeURIComponent(JSON.stringify(header ?? {})) },
    body,
  })
  if (r.headers.get('x-preview-error')) throw new Fail(decodeURIComponent(r.headers.get('x-preview-error')))
  return { status: Number(r.headers.get('x-preview-status')), header: JSON.parse(decodeURIComponent(r.headers.get('x-preview-headers') ?? '%7B%7D')), buf: await r.arrayBuffer() }
}

async function doRequest(o) {
  const method = (o.method ?? 'GET').toUpperCase()
  const header = Object.fromEntries(Object.entries(o.header ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]))
  let url = o.url
  if (!/^https?:\/\//.test(url ?? '')) throw new Fail(`invalid url "${url}"`)
  let body
  const form = (d) => new URLSearchParams(Object.entries(d).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])).toString()
  if (o.data !== undefined && o.data !== null) {
    if (method === 'GET' || method === 'HEAD') {
      if (typeof o.data === 'object') { const q = form(o.data); if (q) url += (url.includes('?') ? '&' : '?') + q }
    } else if (typeof o.data === 'string' || o.data instanceof ArrayBuffer) body = o.data
    else body = (header['content-type'] ?? '').includes('urlencoded') ? form(o.data) : JSON.stringify(o.data)
  }
  if (body !== undefined) header['content-type'] ??= 'application/json'

  let rule = matchMock(method, url)
  if (rule) {
    if (rule.responses) {
      // 依次返回，用完后停在最后一个。
      const n = counters.get(rule.responses) ?? 0
      counters.set(rule.responses, n + 1)
      rule = { ...rule, ...rule.responses[Math.min(n, rule.responses.length - 1)] }
    }
    await sleep(rule.delay ?? 30)
    if (rule.fail !== undefined) throw new Fail(rule.fail === true ? '' : rule.fail)
    let data = typeof rule.data === 'function' ? await rule.data({ url, method, data: o.data, header }) : rule.data
    if (rule.file) { const r = await fetch(`/__file?path=${encodeURIComponent(rule.file)}`); if (!r.ok) throw new Fail(`mock 文件不存在 ${rule.file}`); data = o.responseType === 'arraybuffer' ? await r.arrayBuffer() : rule.file.endsWith('.json') ? await r.json() : await r.text() }
    console.info(`[request] ${method} ${url} → mock ${rule.status ?? 200}`)
    return { statusCode: rule.status ?? 200, data: data === undefined ? '' : data, header: rule.header ?? { 'content-type': 'application/json' }, cookies: [] }
  }
  const srv = state.server
  if (srv.backend) { const u = new URL(url); url = new URL(u.pathname + u.search, srv.backend).href } else if (!srv.allowNet) {
    console.warn(`[request] ${method} ${url} 没有匹配的 mock，也没有配置 --backend，已按失败处理（预览默认不连真实服务）`)
    throw new Fail('preview: no mock or backend')
  }
  const timeout = o.timeout ?? 60000
  const r = await Promise.race([viaServer(url, { method, header, body }), sleep(timeout).then(() => { throw new Fail('timeout') })])
  console.info(`[request] ${method} ${url} → ${r.status}`)
  let data = r.buf
  if (o.responseType !== 'arraybuffer') {
    data = new TextDecoder().decode(r.buf)
    if ((o.dataType ?? 'json') === 'json') { try { data = JSON.parse(data) } catch { /* 不是 JSON 时保留文本 */ } }
  }
  return { statusCode: r.status, data, header: r.header, cookies: [] }
}

function task(promiseFn, name, o) {
  let abort
  const aborted = new Promise((_, rej) => { abort = () => rej(new Fail('abort')) })
  aborted.catch(() => {})
  const heads = new Set()
  const progress = new Set()
  const ret = asyncApi(name, () => Promise.race([promiseFn(progress).then((r) => { fire(heads, { header: r.header }); return r }), aborted]))(o)
  const t = {
    abort,
    onHeadersReceived: (f) => heads.add(f),
    offHeadersReceived: (f) => heads.delete(f),
    onProgressUpdate: (f) => progress.add(f),
    offProgressUpdate: (f) => progress.delete(f),
    onChunkReceived: () => console.warn(`[wx.${name}] 预览不支持分块接收 onChunkReceived`),
    offChunkReceived() {},
  }
  return ret ? Object.assign(ret, t) : t
}

async function download(o, progress) {
  const mapped = mapFile(o.url)
  let buf
  let status = 200
  if (mapped || o.url.startsWith('data:')) {
    const r = await fetch(mapped ?? o.url)
    status = r.status
    buf = await r.arrayBuffer()
  } else {
    const rule = matchMock('GET', o.url)
    if (rule?.fail !== undefined) { await sleep(rule.delay ?? 30); throw new Fail(rule.fail === true ? '' : rule.fail) }
    if (rule?.file) buf = await (await fetch(`/__file?path=${encodeURIComponent(rule.file)}`)).arrayBuffer()
    else { const r = await viaServer(o.url, { method: 'GET', header: o.header }); buf = r.buf; status = r.status }
  }
  for (const k of [0.3, 0.7, 1]) fire(progress, { progress: Math.round(k * 100), totalBytesWritten: Math.round(buf.byteLength * k), totalBytesExpectedToWrite: buf.byteLength })
  const ext = /\.(\w{1,5})(?:$|[?#])/.exec(o.url)?.[1] ?? 'bin'
  if (o.filePath) { fs.put(o.filePath, buf); return { statusCode: status, filePath: o.filePath, header: {}, profile: {} } }
  return { statusCode: status, tempFilePath: fs.temp(buf, ext), header: {}, profile: {} }
}

// ---------- 存储 ----------

const SK = 'wxstorage:'
const storage = {
  get: (k) => { const v = localStorage.getItem(SK + k); return v === null ? undefined : JSON.parse(v).v },
  set: (k, v) => localStorage.setItem(SK + k, JSON.stringify({ v })),
  remove: (k) => localStorage.removeItem(SK + k),
  keys: () => Object.keys(localStorage).filter((k) => k.startsWith(SK)).map((k) => k.slice(SK.length)),
  clear: () => storage.keys().forEach(storage.remove),
}
const storageInfo = () => ({ keys: storage.keys(), currentSize: Math.ceil(storage.keys().reduce((n, k) => n + localStorage.getItem(SK + k).length, 0) / 1024), limitSize: 10240 })

// ---------- 设备信息 ----------

const page = () => state.currentPage()
const windowInfo = () => {
  const p = page()
  const top = p && !p.customNav ? cfg.navHeight : 0
  const height = p ? p.frameHeight : cfg.height
  return {
    pixelRatio: devicePixelRatio >= 2 ? devicePixelRatio : 3, screenWidth: cfg.width, screenHeight: cfg.height, windowWidth: cfg.width, windowHeight: height, screenTop: top, statusBarHeight: cfg.statusBar,
    safeArea: { left: 0, right: cfg.width, top: cfg.statusBar, bottom: cfg.height - cfg.safeBottom, width: cfg.width, height: cfg.height - cfg.safeBottom - cfg.statusBar },
  }
}
const deviceInfo = () => ({ abi: 'arm64', benchmarkLevel: -1, brand: 'iPhone', model: 'iPhone 14 Pro<iPhone15,2>', platform: 'ios', system: 'iOS 17.0', memorySize: 6144, cpuType: 'Apple A16', ...state.mock.device })
const appBase = () => ({ SDKVersion: '3.7.10', enableDebug: false, language: 'zh_CN', version: '8.0.50', theme: cfg.theme, host: { env: 'WeChat', appId: '' }, fontSizeSetting: 16, ...state.mock.appBaseInfo })
const systemInfo = () => ({ ...windowInfo(), ...deviceInfo(), ...appBase(), fontSizeSetting: 16, bluetoothEnabled: true, locationEnabled: true, wifiEnabled: true, deviceOrientation: 'portrait' })

// ---------- 权限 ----------

const auth = {}
export function authState(scope) { return scope in auth ? auth[scope] : state.mock.auth?.[scope] }
/** 首次使用时请求授权；默认同意，可用 mock.auth 改成拒绝。 */
async function ask(scope) {
  const s = authState(scope)
  if (s === false) throw new Fail('auth deny')
  auth[scope] = true
}

// ---------- 选择器 ----------

function query(root, selector) {
  // a >>> b 可以跨进自定义组件内部。
  let roots = [root]
  let hits = []
  selector.split('>>>').forEach((part) => {
    const sel = part.split(',').map((x) => mapSelector(x.trim())).join(',')
    hits = roots.flatMap((r) => [...r.querySelectorAll(sel)])
    roots = hits.flatMap((h) => (h.__inst ? [h.shadowRoot, h] : [h]))
  })
  return hits
}

function nodeContext(el) {
  if (!el) return null
  if (el.__video) return videoContext(() => el)
  if (el.__scroller) {
    return {
      scrollTo: ({ top, left, animated = true }) => el.__scroller.scrollTo({ top, left, behavior: animated ? 'smooth' : 'auto' }),
      scrollIntoView: (sel, { animated = true } = {}) => query(el, sel)[0]?.scrollIntoView({ behavior: animated ? 'smooth' : 'auto' }),
    }
  }
  return null
}

function createSelectorQuery() {
  const jobs = []
  let ctx = null
  const root = () => (ctx ? ctx.__root : page()?.instance.__root)
  const q = {
    in(c) { ctx = c; return q },
    select: (s) => ref(() => query(root(), s)[0] ?? null, false),
    selectAll: (s) => ref(() => query(root(), s), true),
    selectViewport: () => ref(() => page().doc.documentElement, false),
    exec(cb) {
      requestAnimationFrame(() => {
        const res = root() ? jobs.map((j) => j()) : []
        safe(cb, res)
      })
      return q
    },
  }
  function ref(find, all) {
    const add = (read, cb) => {
      jobs.push(() => {
        const t = find()
        const r = all ? t.map(read) : t ? read(t) : null
        safe(cb, r)
        return r
      })
      return q
    }
    const rect = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    const size = (e) => { const r = e.getBoundingClientRect(); return { width: r.width, height: r.height } }
    const base = (e) => ({ id: e.id, dataset: { ...e.__dataset } })
    const scroll = (e) => { const s = e.__scroller ?? (e.localName === 'html' ? e.ownerDocument.scrollingElement : e); return { scrollLeft: s.scrollLeft, scrollTop: s.scrollTop, scrollWidth: s.scrollWidth, scrollHeight: s.scrollHeight } }
    return {
      boundingClientRect: (cb) => add((e) => ({ ...base(e), ...rect(e), ...size(e) }), cb),
      scrollOffset: (cb) => add((e) => ({ ...base(e), ...scroll(e) }), cb),
      context: (cb) => add((e) => ({ context: nodeContext(e) }), cb),
      node: (cb) => add((e) => ({ node: e.__canvas ?? e.__inst ?? nodeContext(e) }), cb),
      fields: (f, cb) => add((e) => ({
        ...(f.id ? { id: e.id } : {}), ...(f.dataset ? { dataset: { ...e.__dataset } } : {}), ...(f.mark ? { mark: { ...e.__mark } } : {}),
        ...(f.rect ? rect(e) : {}), ...(f.size ? size(e) : {}), ...(f.scrollOffset ? scroll(e) : {}),
        ...(f.context ? { context: nodeContext(e) } : {}), ...(f.node ? { node: e.__canvas ?? e.__inst ?? nodeContext(e) } : {}),
        ...Object.fromEntries((f.properties ?? []).map((k) => [k, e.__props?.[k] ?? e.__props?.[k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)]])),
        ...Object.fromEntries((f.computedStyle ?? []).map((k) => [k, getComputedStyle(e)[k]])),
      }), cb),
    }
  }
  return q
}

function createIntersectionObserver(comp, opt = {}) {
  let margin = '0px'
  let relative = null
  let io = null
  const m = (o = {}) => ['top', 'right', 'bottom', 'left'].map((k) => `${o[k] ?? 0}px`).join(' ')
  const root = () => comp?.__root ?? page().instance.__root
  const self = {
    relativeTo(sel, mg) { relative = sel; margin = m(mg); return self },
    relativeToViewport(mg) { relative = null; margin = m(mg); return self },
    observe(sel, cb) {
      const doc = root().ownerDocument
      const base = relative ? query(root(), relative)[0] : null
      const start = () => {
        const targets = query(root(), sel)
        if (!targets.length) console.warn(`[IntersectionObserver] 找不到 ${sel}`)
        let first = true
        io = new doc.defaultView.IntersectionObserver((list) => {
          for (const e of list) {
            if (first && e.intersectionRatio <= (opt.initialRatio ?? 0)) continue
            safe(cb, { id: e.target.id, dataset: { ...e.target.__dataset }, intersectionRatio: e.intersectionRatio, intersectionRect: e.intersectionRect, boundingClientRect: e.boundingClientRect, relativeRect: e.rootBounds, time: Date.now() })
          }
          first = false
        }, { root: base?.__scroller ?? base ?? doc, rootMargin: margin, threshold: opt.thresholds ?? [0] })
        for (const t of opt.observeAll ? targets : targets.slice(0, 1)) io.observe(t)
      }
      requestAnimationFrame(start)
    },
    disconnect() { io?.disconnect() },
  }
  return self
}

// ---------- 动画 ----------

const unit = (v) => (typeof v === 'number' ? `${v}px` : String(v).replace(/([\d.]+)rpx/g, (_, n) => `${n * cfg.width / 750}px`))
const TF = {
  rotate: (a) => `rotate(${a}deg)`, rotateX: (a) => `rotateX(${a}deg)`, rotateY: (a) => `rotateY(${a}deg)`, rotateZ: (a) => `rotateZ(${a}deg)`, rotate3d: (x, y, z, a) => `rotate3d(${x},${y},${z},${a}deg)`,
  scale: (x, y = x) => `scale(${x},${y})`, scaleX: (x) => `scaleX(${x})`, scaleY: (x) => `scaleY(${x})`, scaleZ: (x) => `scaleZ(${x})`, scale3d: (...a) => `scale3d(${a})`,
  translate: (x, y = 0) => `translate(${unit(x)},${unit(y)})`, translateX: (x) => `translateX(${unit(x)})`, translateY: (x) => `translateY(${unit(x)})`, translateZ: (x) => `translateZ(${unit(x)})`, translate3d: (x, y, z) => `translate3d(${unit(x)},${unit(y)},${unit(z)})`,
  skew: (x, y = 0) => `skew(${x}deg,${y}deg)`, skewX: (x) => `skewX(${x}deg)`, skewY: (x) => `skewY(${x}deg)`, matrix: (...a) => `matrix(${a})`, matrix3d: (...a) => `matrix3d(${a})`,
}
const ST = ['opacity', 'backgroundColor', 'width', 'height', 'left', 'right', 'top', 'bottom']

function createAnimation(base = {}) {
  const steps = []
  let cur = []
  const a = {
    step(o = {}) {
      const c = { duration: 400, timingFunction: 'linear', delay: 0, transformOrigin: '50% 50% 0', ...base, ...o }
      steps.push({ animates: cur, option: c })
      cur = []
      return a
    },
    export() { return { actions: steps.splice(0) } },
  }
  for (const k of [...Object.keys(TF), ...ST]) a[k] = (...args) => { cur.push({ type: k, args }); return a }
  return a
}

function playAnimation(el, data) {
  if (!data?.actions?.length) return
  el.__anim ??= { tf: {}, chain: Promise.resolve() }
  const st = el.__anim
  // setData 会复制数据，所以每次收到新的 actions 都按新动画播放。
  st.chain = st.chain.then(async () => {
    for (const { animates, option: o } of data.actions) {
      await new Promise(requestAnimationFrame)
      el.style.transition = `all ${o.duration}ms ${o.timingFunction} ${o.delay}ms`
      el.style.transformOrigin = o.transformOrigin
      let tf = false
      for (const { type, args } of animates) {
        if (TF[type]) { st.tf[type] = TF[type](...args); tf = true } else el.style[type] = type === 'opacity' || type === 'backgroundColor' ? args[0] : unit(args[0])
      }
      if (tf) el.style.transform = Object.values(st.tf).join(' ')
      await sleep(o.duration + o.delay)
    }
    // 记入系统样式，之后模板更新 style 也不会丢掉动画终点。
    el.__sysStyle = ['transform', 'transformOrigin', ...ST].filter((k) => el.style[k] && data.actions.some((x) => x.animates.some((y) => y.type === k || (k.startsWith('transform') && TF[y.type])))).map((k) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${el.style[k]}`).join(';')
  })
}

const running = new WeakMap()
function animate(inst, selector, frames, duration, cb) {
  if (duration && typeof duration === 'object') { console.warn('[animate] 预览不支持滚动驱动动画'); return }
  const els = query(inst.__root, selector)
  if (!els.length) console.warn(`[animate] ${inst.is} 里找不到 ${selector}`)
  const conv = frames.map(({ offset, ease, composite, ...f }) => {
    const out = { ...(offset !== undefined ? { offset } : {}), ...(ease ? { easing: ease } : {}) }
    const tf = []
    for (const [k, v] of Object.entries(f)) {
      if (TF[k]) tf.push(TF[k](...(Array.isArray(v) ? v : [v])))
      else out[k] = typeof v === 'string' ? unit(v) : v
    }
    if (tf.length) out.transform = tf.join(' ')
    return out
  })
  const all = els.map((e) => { const x = e.animate(conv, { duration, fill: 'both' }); running.set(e, [...(running.get(e) ?? []), x]); return x.finished })
  Promise.all(all).then(() => safe(cb), () => {})
}
function clearAnimation(inst, selector, cb) {
  for (const e of query(inst.__root, selector)) { for (const a of running.get(e) ?? []) a.cancel(); running.delete(e) }
  safe(cb)
}

// ---------- canvas ----------

function wrapCanvas(cv, el) {
  const win = cv.ownerDocument.defaultView
  cv.createImage = () => {
    const img = new win.Image()
    const d = Object.getOwnPropertyDescriptor(win.HTMLImageElement.prototype, 'src')
    img.crossOrigin = 'anonymous'
    Object.defineProperty(img, 'src', { get: () => d.get.call(img), set: (v) => d.set.call(img, resolve(v, el?.__owner.is)) })
    return img
  }
  cv.createPath2D = (p) => new win.Path2D(p)
  cv.createImageData = (...a) => new win.ImageData(...a)
  cv.requestAnimationFrame = (f) => win.requestAnimationFrame(f)
  cv.cancelAnimationFrame = (id) => win.cancelAnimationFrame(id)
  return cv
}

// ---------- 视频 ----------

function videoContext(find) {
  const use = (name, f) => (...a) => { const el = find(); if (!el) { console.warn(`[VideoContext] ${name}：找不到 video`); return } f(el, ...a) }
  const noop = (name) => () => console.warn(`[VideoContext] 预览不支持 ${name}`)
  return {
    play: use('play', (el) => playVideo(el)),
    pause: use('pause', (el) => el.__video.pause()),
    stop: use('stop', (el) => { el.__video.pause(); el.__video.currentTime = 0 }),
    seek: use('seek', (el, t) => {
      const v = el.__video
      el.__seeking = true
      if (v.readyState >= 1) v.currentTime = Number(t)
      else v.addEventListener('loadedmetadata', () => { v.currentTime = Number(t) }, { once: true })
    }),
    playbackRate: use('playbackRate', (el, r) => { el.__video.playbackRate = r }),
    requestFullScreen: use('requestFullScreen', (el) => { el.__sysStyle = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9999'; el.setAttribute('style', `${el.__userStyle ?? ''};${el.__sysStyle}`); dispatch(el, 'fullscreenchange', { fullScreen: true, direction: 'vertical' }) }),
    exitFullScreen: use('exitFullScreen', (el) => { el.__sysStyle = ''; el.setAttribute('style', el.__userStyle ?? ''); dispatch(el, 'fullscreenchange', { fullScreen: false, direction: 'vertical' }) }),
    sendDanmu() {}, showStatusBar() {}, hideStatusBar() {}, exitPictureInPicture() {},
    requestBackgroundPlayback: noop('requestBackgroundPlayback'), exitBackgroundPlayback() {}, startCasting: noop('startCasting'),
  }
}

// ---------- 事件通道与 on/off ----------

export function eventChannel() {
  const map = new Map()
  const c = {
    on(n, f) { if (!map.has(n)) map.set(n, new Set()); map.get(n).add(f) },
    once(n, f) { const g = (...a) => { c.off(n, g); f(...a) }; c.on(n, g) },
    off(n, f) { if (f) map.get(n)?.delete(f); else map.delete(n) },
    emit(n, ...a) { fire(map.get(n) ?? [], ...a) },
  }
  return c
}

const globals = new Map()
const listeners = (n) => { if (!globals.has(n)) globals.set(n, new Set()); return globals.get(n) }
/** 触发 wx.onXxx 注册的监听，例如 emitGlobal('audioInterruptionBegin')。 */
export function emitGlobal(name, data) {
  fire(listeners(name[0].toLowerCase() + name.slice(1)), data)
}

const media = createMedia({ resolve, asyncApi, Fail, fs, ask, fire, safe })

// ---------- 小工具 ----------

function openType(el, type, emit) {
  if (type === 'share') {
    const p = page()
    const f = p.instance.onShareAppMessage
    if (!f) { console.warn('[share] 页面没有 onShareAppMessage'); return }
    const r = f.call(p.instance, { from: 'button', target: { id: el.id, dataset: { ...el.__dataset } } })
    Promise.resolve(r?.promise ?? r).then((x) => { console.info('[share] 分享内容', JSON.stringify({ ...r, ...x, promise: undefined })); ui.toast({ title: '[预览] 已调起分享', icon: 'none' }) })
  } else if (type === 'openSetting') wx.openSetting({ success: (r) => emit('opensetting', r) })
  else if (type === 'agreePrivacyAuthorization') emit('agreeprivacyauthorization', { errMsg: 'agreePrivacyAuthorization:ok' })
  else {
    const m = state.mock.openType?.[type]
    if (m) emit(type.toLowerCase(), m)
    else console.warn(`[button] 预览里 open-type="${type}" 没有效果；可在 mock.openType.${type} 里写事件 detail`)
  }
}

let clipboard = ''
const sysToast = (t) => ui.toast({ title: `[预览] ${t}`, icon: 'none' })
const NOOP_OK = ['setKeepScreenOn', 'updateShareMenu', 'showShareMenu', 'hideShareMenu', 'hideHomeButton', 'checkSession', 'setBackgroundColor', 'setBackgroundTextStyle', 'hideKeyboard', 'requestSubscribeMessage', 'setScreenBrightness', 'setVisualEffectOnCapture', 'setEnableDebug', 'enableAlertBeforeUnload', 'disableAlertBeforeUnload', 'setInnerAudioOption', 'requirePrivacyAuthorize', 'preloadWebview', 'preloadAssets', 'setWindowSize', 'startAccelerometer', 'stopAccelerometer', 'removeTabBarBadge', 'setTabBarBadge', 'showTabBarRedDot', 'hideTabBarRedDot']

const impl = {
  env: { USER_DATA_PATH: fs.USER },
  canIUse: (s) => {
    const m = state.mock.canIUse
    if (m && s in m) return Boolean(m[s])
    const root = s.split('.')[0]
    return Object.hasOwn(impl, root) || /^(button|view|video|image|input|scroll-view|swiper|canvas|text|web-view|picker|root-portal|page-meta)$/.test(root)
  },
  nextTick: (f) => { requestAnimationFrame(() => safe(f)) },

  getWindowInfo: windowInfo,
  getDeviceInfo: deviceInfo,
  getAppBaseInfo: appBase,
  getSystemInfoSync: systemInfo,
  getSystemInfo: asyncApi('getSystemInfo', systemInfo),
  getSystemInfoAsync: asyncApi('getSystemInfoAsync', systemInfo),
  getSystemSetting: () => ({ bluetoothEnabled: true, locationEnabled: true, wifiEnabled: true, deviceOrientation: 'portrait' }),
  getAppAuthorizeSetting: () => ({ albumAuthorized: 'authorized', cameraAuthorized: 'authorized', locationAuthorized: 'authorized', microphoneAuthorized: state.mock.microphone ?? 'authorized', notificationAuthorized: 'authorized' }),
  openAppAuthorizeSetting: asyncApi('openAppAuthorizeSetting', () => sysToast('打开系统设置')),
  openSystemBluetoothSetting: asyncApi('openSystemBluetoothSetting', () => {}),
  getMenuButtonBoundingClientRect: () => ({ ...cfg.capsule }),
  getAccountInfoSync: () => ({ miniProgram: { appId: 'wxpreview', envVersion: 'develop', version: '', ...state.mock.account }, plugin: {} }),
  getNetworkType: asyncApi('getNetworkType', () => ({ networkType: state.mock.networkType ?? 'wifi' })),
  getBatteryInfoSync: () => ({ level: 80, isCharging: false }),
  getBatteryInfo: asyncApi('getBatteryInfo', () => ({ level: 80, isCharging: false })),
  getPerformance: () => ({ now: () => performance.now(), getEntries: () => [], createObserver: () => ({ observe() {}, disconnect() {} }) }),

  getLaunchOptionsSync: () => structuredClone(state.launch),
  getEnterOptionsSync: () => structuredClone(state.enter),
  getUpdateManager: () => {
    const u = state.mock.update
    const later = (f, v) => setTimeout(() => safe(f, v), 50)
    return {
      onCheckForUpdate: (f) => later(f, { hasUpdate: Boolean(u) }),
      onUpdateReady: (f) => { if (u === 'ready' || u === true) later(f) },
      onUpdateFailed: (f) => { if (u === 'failed') later(f) },
      applyUpdate: () => { console.info('[update] applyUpdate：真机会重启小程序'); sysToast('应用新版本并重启') },
    }
  },

  request: (o) => task(() => doRequest(o), 'request', o),
  downloadFile: (o) => task((p) => download(o, p), 'downloadFile', o),
  uploadFile: (o) => task(async () => {
    const rule = matchMock('POST', o.url)
    if (!rule) throw new Fail('preview: uploadFile 只支持 mock')
    await sleep(rule.delay ?? 30)
    if (rule.fail !== undefined) throw new Fail(rule.fail)
    const data = typeof rule.data === 'function' ? await rule.data({ url: o.url, method: 'POST', filePath: o.filePath, data: o.formData }) : rule.data
    return { statusCode: rule.status ?? 200, data: typeof data === 'string' ? data : JSON.stringify(data) }
  }, 'uploadFile', o),

  getStorageSync: (k) => storage.get(k) ?? '',
  setStorageSync: (k, v) => storage.set(k, v),
  removeStorageSync: (k) => storage.remove(k),
  clearStorageSync: () => storage.clear(),
  getStorageInfoSync: storageInfo,
  getStorage: asyncApi('getStorage', ({ key }) => { const data = storage.get(key); if (data === undefined) throw new Fail('data not found'); return { data } }),
  setStorage: asyncApi('setStorage', ({ key, data }) => { storage.set(key, data) }),
  removeStorage: asyncApi('removeStorage', ({ key }) => { storage.remove(key) }),
  clearStorage: asyncApi('clearStorage', () => { storage.clear() }),
  getStorageInfo: asyncApi('getStorageInfo', storageInfo),

  ...fs.api,
  ...media,
  createVideoContext: (id, comp) => videoContext(() => query(comp?.__root ?? page().instance.__root, `#${CSS.escape(id)}`)[0]),

  createSelectorQuery,
  createIntersectionObserver,
  createAnimation,
  createOffscreenCanvas: ({ width = 300, height = 150 } = {}) => { const c = document.createElement('canvas'); c.width = width; c.height = height; return wrapCanvas(c) },
  canvasToTempFilePath: asyncApi('canvasToTempFilePath', async (o) => {
    if (!o.canvas) throw new Fail('预览只支持传 canvas 节点')
    const blob = await new Promise((r) => { o.canvas.toBlob(r, `image/${o.fileType === 'jpg' ? 'jpeg' : 'png'}`, o.quality) })
    return { tempFilePath: fs.temp(await blob.arrayBuffer(), o.fileType ?? 'png') }
  }),
  loadFontFace: asyncApi('loadFontFace', async (o) => {
    const doc = page().doc
    const f = new doc.defaultView.FontFace(o.family, o.source, o.desc)
    await f.load().catch(() => { throw new Fail('网络错误') })
    doc.fonts.add(f)
    return { status: 'loaded' }
  }),

  showToast: asyncApi('showToast', (o) => { ui.toast({ ...o, image: o.image && resolve(o.image) }) }),
  hideToast: asyncApi('hideToast', () => ui.hideToast()),
  showLoading: asyncApi('showLoading', (o) => { ui.toast(o, true) }),
  hideLoading: asyncApi('hideLoading', () => ui.hideToast()),
  showModal: asyncApi('showModal', async (o) => {
    const a = state.mock.modal
    if (a) { console.info(`[modal] ${o.title ?? ''} ${o.content ?? ''} → 按 mock 选 ${a}`); return { confirm: a === 'confirm', cancel: a !== 'confirm' } }
    return ui.modal(o)
  }),
  showActionSheet: asyncApi('showActionSheet', async (o) => {
    const r = state.mock.actionSheet ?? await ui.actionSheet(o)
    if (r === null || r < 0) throw new Fail('cancel')
    return { tapIndex: r }
  }),
  setNavigationBarTitle: asyncApi('setNavigationBarTitle', ({ title }) => page().setNav({ title })),
  setNavigationBarColor: asyncApi('setNavigationBarColor', (o) => page().setNav(o)),
  showNavigationBarLoading: asyncApi('showNavigationBarLoading', () => page().setNav({ loading: true })),
  hideNavigationBarLoading: asyncApi('hideNavigationBarLoading', () => page().setNav({ loading: false })),
  pageScrollTo: asyncApi('pageScrollTo', ({ scrollTop, selector, duration = 300 }) => {
    const p = page()
    const top = selector ? query(p.instance.__root, selector)[0]?.getBoundingClientRect().top + p.win.scrollY : scrollTop
    p.win.scrollTo({ top, behavior: duration ? 'smooth' : 'auto' })
  }),
  startPullDownRefresh: asyncApi('startPullDownRefresh', () => { page().call('onPullDownRefresh') }),
  stopPullDownRefresh: asyncApi('stopPullDownRefresh', () => {}),

  login: asyncApi('login', () => { const m = state.mock.login; if (m?.fail !== undefined) throw new Fail(m.fail); return { code: m?.code ?? 'preview-code' } }),
  authorize: asyncApi('authorize', async ({ scope }) => ask(scope)),
  getSetting: asyncApi('getSetting', () => ({ authSetting: { ...state.mock.auth, ...auth } })),
  openSetting: asyncApi('openSetting', () => { Object.assign(auth, state.mock.settingAfterOpen); sysToast('打开设置页'); return { authSetting: { ...state.mock.auth, ...auth } } }),
  getPrivacySetting: asyncApi('getPrivacySetting', () => ({ needAuthorization: false, privacyContractName: '《隐私保护指引》' })),
  getUserProfile: asyncApi('getUserProfile', () => ({ userInfo: { nickName: '微信用户', avatarUrl: '' } })),

  vibrateShort: asyncApi('vibrateShort', ({ type }) => { console.info(`[vibrate] ${type ?? 'short'}`) }),
  vibrateLong: asyncApi('vibrateLong', () => { console.info('[vibrate] long') }),
  setClipboardData: asyncApi('setClipboardData', ({ data }) => { clipboard = data; ui.toast({ title: '内容已复制' }) }),
  getClipboardData: asyncApi('getClipboardData', () => ({ data: clipboard })),
  makePhoneCall: asyncApi('makePhoneCall', ({ phoneNumber }) => sysToast(`拨打 ${phoneNumber}`)),
  previewImage: asyncApi('previewImage', () => sysToast('预览图片')),
  getImageInfo: asyncApi('getImageInfo', async ({ src }) => {
    const i = new Image()
    i.src = resolve(src)
    await i.decode().catch(() => { throw new Fail('图片加载失败') })
    return { width: i.naturalWidth, height: i.naturalHeight, path: src, orientation: 'up', type: 'png' }
  }),
  openOfficialAccountChat: asyncApi('openOfficialAccountChat', ({ username }) => { console.info(`[openOfficialAccountChat] ${username}`); sysToast('打开服务号会话') }),
  openOfficialAccountProfile: asyncApi('openOfficialAccountProfile', ({ username }) => { console.info(`[openOfficialAccountProfile] ${username}`); sysToast('打开服务号资料页') }),
  openCustomerServiceChat: asyncApi('openCustomerServiceChat', () => sysToast('打开客服会话')),
  navigateToMiniProgram: asyncApi('navigateToMiniProgram', ({ appId }) => sysToast(`打开小程序 ${appId}`)),
  exitMiniProgram: asyncApi('exitMiniProgram', () => sysToast('退出小程序')),
  showTabBar: asyncApi('showTabBar', () => { state.tabHidden = false; state.refreshChrome() }),
  hideTabBar: asyncApi('hideTabBar', () => { state.tabHidden = true; state.refreshChrome() }),
  reportEvent: () => {}, reportMonitor: () => {}, reportAnalytics: () => {},
  getLogManager: () => ({ log() {}, info() {}, warn() {}, debug() {} }),
  getRealtimeLogManager: () => ({ info() {}, warn() {}, error() {}, setFilterMsg() {}, addFilterMsg() {}, tag: () => ({ info() {}, warn() {}, error() {} }) }),
  arrayBufferToBase64: (b) => btoa(Array.from(new Uint8Array(b), (c) => String.fromCharCode(c)).join('')),
  base64ToArrayBuffer: (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer,
}
for (const n of NOOP_OK) impl[n] ??= asyncApi(n, () => {})

/** 占位对象：随便怎么链式调用都不会报错。 */
const blackHole = new Proxy(function () {}, { get: (_, k) => (k === 'then' || typeof k === 'symbol' ? undefined : blackHole), apply: () => blackHole })

const generated = new Map()
export const wx = new Proxy(impl, {
  get(t, k) {
    if (typeof k === 'symbol' || k in t) return t[k]
    if (generated.has(k)) return generated.get(k)
    const ev = /^(on|off)([A-Z]\w*)$/.exec(k)
    let f
    if (ev) {
      const name = ev[2][0].toLowerCase() + ev[2].slice(1)
      f = ev[1] === 'on' ? (cb) => { listeners(name).add(cb) } : (cb) => { if (cb) listeners(name).delete(cb); else listeners(name).clear() }
    } else {
      f = (o) => {
        if (override(k)) return asyncApi(k, () => {})(o)
        console.warn(`[wx.${k}] 预览没有实现，已忽略；可在 mock.wx.${k} 里写 {"success":{…}} 或 {"fail":"…"}`)
        if (o && (o.fail || o.complete)) setTimeout(() => { const e = { errMsg: `${k}:fail not supported in preview` }; safe(o.fail, e); safe(o.complete, e) })
        return blackHole
      }
    }
    generated.set(k, f)
    return f
  },
  set(t, k, v) { t[k] = v; return true },
})

export const api = { wx, impl, resolve, query, createSelectorQuery, createIntersectionObserver, animate, clearAnimation, playAnimation, wrapCanvas, eventChannel, openType, asyncApi, Fail, storage, fire, listeners, media }
