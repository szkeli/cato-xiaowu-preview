// 事件派发与手势（tap / longpress / 触摸），冒泡规则按微信组件树处理。

const parentOf = (n) => n.assignedSlot || n.parentNode || n.host || null

export function pathOf(el) {
  const out = []
  for (let n = el; n; n = parentOf(n)) if (n.nodeType === 1 && n.__owner) out.push(n)
  return out
}

const targetInfo = (el) => ({
  id: el.id ?? '',
  offsetLeft: el.offsetLeft ?? 0,
  offsetTop: el.offsetTop ?? 0,
  dataset: { ...el.__dataset },
})

const missing = new Set()

/** 触发微信事件，返回 { caught, value }：是否被 catch 拦下，以及处理函数的返回值。 */
export function dispatch(el, type, detail = {}, opt = {}) {
  const { bubbles = false, composed = true, capture = bubbles, touches, changedTouches } = opt
  let path = bubbles || capture ? pathOf(el) : [el]
  if (!composed) path = path.filter((n) => n.__owner === el.__owner)
  const mark = {}
  for (const n of [...pathOf(el)].reverse()) Object.assign(mark, n.__mark)
  const result = { caught: false, value: undefined }
  let mutUsed = false

  const call = (node, ev) => {
    const inst = node.__owner
    if (ev.mode === 'mut') { if (mutUsed) return; mutUsed = true }
    if (ev.mode === 'catch') result.caught = true
    const name = ev.handler
    if (!name || name === true) return
    const fn = typeof name === 'function' ? name : inst[name]
    if (typeof fn !== 'function') {
      const msg = `Component "${inst.is}" does not have a method "${name}" to handle event "${type}".`
      if (!missing.has(msg)) { missing.add(msg); console.warn(msg) }
      return
    }
    const target = path.find((n) => n.__owner === inst) ?? node
    const e = {
      type,
      timeStamp: Math.round(performance.now()),
      target: targetInfo(target),
      currentTarget: targetInfo(node),
      mark: { ...mark },
      detail,
      ...(touches ? { touches, changedTouches } : {}),
    }
    try {
      const v = fn.call(inst, e)
      if (v !== undefined) result.value = v
    } catch (err) {
      reportError(err, `${inst.is} 的 ${name}`)
    }
  }

  if (capture) {
    for (const node of [...path].reverse()) {
      for (const ev of node.__events ?? []) if (ev.capture && ev.type === type) call(node, ev)
      if (result.caught) return result
    }
  }
  for (const node of path) {
    for (const ev of node.__events ?? []) if (!ev.capture && ev.type === type) call(node, ev)
    if (result.caught) break
  }
  return result
}

const errorSinks = []
export const onReportedError = (fn) => errorSinks.push(fn)
export function reportError(err, where) {
  console.error(`[页面报错] ${where}：${err?.stack ?? err}`)
  for (const f of errorSinks) f(err)
}

const hasHandler = (path, types) => path.some((n) => n.__events?.some((e) => types.includes(e.type)))

const LONG = 350

function blurActive(doc) {
  let a = doc.activeElement
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
  if (a && a !== doc.body) a.blur()
}

/** 给一个页面 iframe 装上手势。 */
export function installGestures(doc) {
  const win = doc.defaultView
  let g = null
  let lastTouch = 0

  const conv = (t) => ({ identifier: t.identifier, pageX: t.pageX, pageY: t.pageY, clientX: t.clientX, clientY: t.clientY, force: t.force || 1 })
  const realTarget = (e) => {
    const p = e.composedPath().find((n) => n.nodeType === 1 && n.__owner)
    return p ?? null
  }

  const start = (el, touches, changed) => {
    const path = pathOf(el)
    const t = changed[0]
    g = { el, path, x: t.clientX, y: t.clientY, moved: false, long: false, longBound: hasHandler(path, ['longpress', 'longtap']), widgets: path.filter((n) => n.__gesture) }
    for (const w of g.widgets) w.__gesture.start?.(t)
    dispatch(el, 'touchstart', {}, { bubbles: true, touches, changedTouches: changed })
    setHover(g, path)
    const cur = g
    cur.timer = setTimeout(() => {
      if (g !== cur || cur.moved) return
      cur.long = true
      const detail = { x: cur.x, y: cur.y }
      dispatch(el, 'longpress', detail, { bubbles: true, touches, changedTouches: changed })
      dispatch(el, 'longtap', detail, { bubbles: true, touches, changedTouches: changed })
    }, LONG)
  }
  const move = (touches, changed) => {
    if (!g) return false
    const t = changed[0]
    const dx = t.clientX - g.x
    const dy = t.clientY - g.y
    if (!g.moved && Math.hypot(dx, dy) > 10) { g.moved = true; clearTimeout(g.timer); clearHover(g) }
    let claimed = false
    for (const w of g.widgets) if (!claimed && w.__gesture.move?.(t, dx, dy)) claimed = true
    const r = dispatch(g.el, 'touchmove', {}, { bubbles: true, touches, changedTouches: changed })
    return r.caught || claimed
  }
  const end = (type, touches, changed) => {
    if (!g) return
    const cur = g
    clearTimeout(cur.timer)
    clearHover(cur)
    const t = changed[0]
    for (const w of cur.widgets) w.__gesture.end?.(t)
    dispatch(cur.el, type, {}, { bubbles: true, touches, changedTouches: changed })
    g = null
    if (type === 'touchend' && !cur.moved && !(cur.long && cur.longBound)) {
      tap(cur.el, { x: cur.x, y: cur.y }, touches, changed)
    }
  }

  const opt = { capture: true, passive: false }
  doc.addEventListener('touchstart', (e) => {
    lastTouch = Date.now()
    const el = realTarget(e)
    if (el && e.touches.length === 1) start(el, [...e.touches].map(conv), [...e.changedTouches].map(conv))
    else if (el && g) dispatch(g.el, 'touchstart', {}, { bubbles: true, touches: [...e.touches].map(conv), changedTouches: [...e.changedTouches].map(conv) })
  }, opt)
  doc.addEventListener('touchmove', (e) => {
    if (move([...e.touches].map(conv), [...e.changedTouches].map(conv)) && e.cancelable) e.preventDefault()
  }, opt)
  doc.addEventListener('touchend', (e) => {
    lastTouch = Date.now()
    if (e.touches.length) return
    const native = g?.path.some((n) => ['wx-input', 'wx-textarea', 'wx-video', 'wx-web-view'].includes(n.localName))
    if (g && !native) {
      // 阻止浏览器补发 click，否则会误点刚弹出的弹窗；输入框失焦要自己处理。
      if (e.cancelable) e.preventDefault()
      if (!g.moved) blurActive(doc)
    }
    end('touchend', [], [...e.changedTouches].map(conv))
  }, opt)
  doc.addEventListener('touchcancel', (e) => end('touchcancel', [], [...e.changedTouches].map(conv)), opt)

  // 桌面浏览器用鼠标时，合成一根手指；触摸后的兼容鼠标事件忽略。
  const mouse = (e) => [{ identifier: 0, pageX: e.pageX, pageY: e.pageY, clientX: e.clientX, clientY: e.clientY, force: 1 }]
  const skip = (e) => e.button !== 0 || Date.now() - lastTouch < 800
  let down = false
  doc.addEventListener('mousedown', (e) => { const el = realTarget(e); if (skip(e) || !el) return; down = true; const t = mouse(e); start(el, t, t) }, true)
  win.addEventListener('mousemove', (e) => { if (down) { const t = mouse(e); move(t, t) } }, true)
  win.addEventListener('mouseup', (e) => { if (down) { down = false; end('touchend', [], mouse(e)) } }, true)
  doc.addEventListener('contextmenu', (e) => e.preventDefault())

  installAnimationEvents(doc)
}

/** transition/animation 事件可能不跨 shadow，所以每个组件根都要监听。 */
export function installAnimationEvents(root) {
  for (const type of ['transitionend', 'animationstart', 'animationiteration', 'animationend']) {
    root.addEventListener(type, (e) => {
      const el = e.composedPath()[0]
      if (e.__done || !el?.__owner || e.pseudoElement) return
      e.__done = true
      dispatch(el, type, { animationName: e.animationName, propertyName: e.propertyName, elapsedTime: e.elapsedTime }, { bubbles: true })
    }, true)
  }
}

export function tap(el, detail, touches = [], changedTouches = []) {
  const path = pathOf(el)
  // 禁用的按钮不触发 tap，也不让父节点收到。
  if (path.some((n) => n.localName === 'wx-button' && n.__props?.disabled)) return
  dispatch(el, 'tap', detail, { bubbles: true, touches, changedTouches })
  for (const n of path) if (n.__onTap?.(detail) === false) break
}

function setHover(g, path) {
  const el = path.find((n) => n.__hoverClass && n.__hoverClass !== 'none')
  if (!el) return
  g.hover = setTimeout(() => { g.hovered = el; el.classList.add(...el.__hoverClass.split(/\s+/)) }, 20)
}

function clearHover(g) {
  clearTimeout(g.hover)
  const el = g.hovered
  if (!el) return
  g.hovered = null
  setTimeout(() => el.classList.remove(...el.__hoverClass.split(/\s+/)), 70)
}
