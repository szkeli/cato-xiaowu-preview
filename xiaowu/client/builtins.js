// 内置组件。每项可带：shadow（内部结构）、setup、update、attached、removed、childrenChanged。
import { cfg } from './config.js'
import { fixCss } from './wxss.js'
import { setSysStyle } from './component.js'
import { api } from './wx-api.js'
import { ui } from './shell.js'

const num = (v, d) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? d : Number(v))
const bool = (v) => v !== undefined && v !== null && v !== false && v !== '' && v !== 'false'
const px = (el, v) => parseFloat(fixCss(String(v ?? 0), el.__c.page.insets)) || 0
const $ = (el, id) => el.shadowRoot.getElementById(id)
const HOST = '<style>:host{box-sizing:border-box}*{box-sizing:border-box}'

// 所有页面和组件内部都要用到的基础样式（对应微信的内置样式，含 style: v2 按钮）。
export const baseCss = `
wx-view,wx-swiper,wx-scroll-view,wx-form,wx-navigator,wx-movable-area,wx-movable-view{display:block}
wx-text{display:inline;white-space:pre-line}
wx-label{cursor:pointer}
wx-image{display:inline-block;overflow:hidden;width:320px;height:240px}
wx-cover-view{display:block;line-height:1.2;overflow:hidden;white-space:nowrap}
wx-cover-image{display:block;width:100%}
wx-scroll-view{width:100%}
wx-swiper{height:150px;overflow:hidden;position:relative}
wx-swiper-item{display:block;overflow:hidden;position:absolute;left:0;top:0;width:100%;height:100%}
wx-video{display:inline-block;position:relative;width:300px;height:225px;overflow:hidden;line-height:0}
wx-canvas{display:block;position:relative;width:300px;height:150px}
wx-web-view{display:block;position:fixed;inset:0;z-index:10000}
wx-input{display:block;overflow:hidden;height:1.4rem;min-height:1.4rem;white-space:nowrap;position:relative}
wx-textarea{display:block;position:relative;width:300px;height:150px}
wx-placeholder{position:absolute;inset:0;pointer-events:none;color:gray;display:flex;align-items:center;overflow:hidden}
wx-textarea>wx-placeholder{align-items:flex-start;white-space:pre-wrap}
wx-switch{display:inline-block}
wx-slider{display:block;margin:10px 18px}
wx-picker{display:block}
wx-picker-view{display:block;position:relative;height:200px}
wx-picker-view-column{display:block;flex:1;height:100%;position:relative;overflow:hidden}
wx-progress{display:block}
wx-rich-text{display:block}
wx-icon{display:inline-block}
wx-page-meta,wx-navigation-bar{display:none}
wx-root-portal{display:contents}
wx-button{position:relative;display:block;margin-left:auto;margin-right:auto;padding:8px 24px;box-sizing:border-box;font-size:17px;font-weight:700;text-align:center;text-decoration:none;line-height:1.41176471;border-radius:4px;overflow:hidden;color:#06ae56;background-color:#f2f2f2}
wx-button:not([size=mini]){width:184px}
wx-button[size=mini]{display:inline-block;line-height:2;font-size:16px;padding:0 12px}
wx-button[type=primary]{color:#fff;background-color:#07c160}
wx-button[type=warn]{color:#fa5151;background-color:#f2f2f2}
wx-button[disabled]{color:rgba(0,0,0,.2);background-color:#f7f7f7}
wx-button[type=primary][disabled]{color:rgba(255,255,255,.6);background-color:#9ed99d}
wx-button[plain]{background-color:transparent;border:1px solid #353535;color:#353535}
.button-hover{background-image:linear-gradient(rgba(0,0,0,.1),rgba(0,0,0,.1))}
wx-view[hidden],wx-text[hidden],wx-image[hidden],wx-button[hidden],wx-scroll-view[hidden],wx-swiper[hidden],wx-video[hidden],wx-input[hidden],wx-textarea[hidden],wx-canvas[hidden],wx-picker[hidden],wx-cover-view[hidden],wx-slider[hidden],wx-switch[hidden],[hidden]{display:none}
`

// ---------- image ----------

const IMG_MODE = {
  scaleToFill: ['fill', '50% 50%'], aspectFit: ['contain', '50% 50%'], aspectFill: ['cover', '50% 50%'],
  top: ['none', '50% 0'], bottom: ['none', '50% 100%'], center: ['none', '50% 50%'], left: ['none', '0 50%'], right: ['none', '100% 50%'],
  'top left': ['none', '0 0'], 'top right': ['none', '100% 0'], 'bottom left': ['none', '0 100%'], 'bottom right': ['none', '100% 100%'],
}

const image = {
  shadow: `${HOST}
    img{display:block;width:100%;height:100%}
    img:not([src]){visibility:hidden}
    :host([mode=widthFix]){height:auto!important} :host([mode=widthFix]) img{height:auto}
    :host([mode=heightFix]){width:auto!important} :host([mode=heightFix]) img{width:auto}
    </style><img id="img" draggable="false">`,
  setup(el, c) {
    el.__c = c
    const img = $(el, 'img')
    img.style.objectFit = 'fill'
    img.addEventListener('load', () => c.emit('load', { width: img.naturalWidth, height: img.naturalHeight }))
    img.addEventListener('error', () => {
      if (!img.getAttribute('src')) return
      img.style.visibility = 'hidden'
      console.warn(`[image] 图片加载失败：${el.__props.src}`)
      c.emit('error', { errMsg: `GET ${el.__props.src} failed` })
    })
  },
  update(el, name, v) {
    const img = $(el, 'img')
    if (name === 'src') {
      img.style.visibility = ''
      if (v) img.src = api.resolve(v, el.__owner.is)
      else img.removeAttribute('src')
    } else if (name === 'mode') {
      const m = IMG_MODE[v]
      if (m) { img.style.objectFit = m[0]; img.style.objectPosition = m[1] }
    }
  },
}

// ---------- button / navigator / form ----------

const button = {
  setup(el, c) {
    el.__c = c
    el.__hoverClass = 'button-hover'
    el.__onTap = () => {
      const p = el.__props
      if (p['form-type']) {
        let f = el
        while (f && f.localName !== 'wx-form') f = f.parentNode
        if (f) f.__form(p['form-type'])
      }
      if (p['open-type']) api.openType(el, p['open-type'], c.emit)
    }
  },
}

const navigator = {
  setup(el) {
    el.__hoverClass = 'navigator-hover'
    el.__onTap = () => {
      const { url, 'open-type': t = 'navigate', delta } = el.__props
      const fn = { navigate: 'navigateTo', redirect: 'redirectTo', switchTab: 'switchTab', reLaunch: 'reLaunch', navigateBack: 'navigateBack', exit: 'exitMiniProgram' }[t]
      api.wx[fn]({ url, delta: num(delta, 1), fail: (e) => console.warn(e.errMsg) })
    }
  },
}

const form = {
  setup(el, c) {
    el.__form = (type) => {
      if (type === 'reset') { c.emit('reset', {}); return }
      const value = {}
      for (const n of el.querySelectorAll('[name]')) if (n.__value) value[n.__props.name] = n.__value()
      c.emit('submit', { value })
    }
  },
}

const label = {
  setup(el) {
    el.__onTap = () => {
      const id = el.__props.for
      const t = id ? el.getRootNode().getElementById?.(id) : el.querySelector('wx-switch,wx-input,wx-textarea')
      t?.__activate?.()
    }
  },
}

// ---------- input / textarea ----------

const textField = (tag) => ({
  shadow: `${HOST}
    ${tag}{display:block;width:100%;height:100%;padding:0;margin:0;border:0;outline:0;background:none;font:inherit;color:inherit;text-align:inherit;letter-spacing:inherit;line-height:inherit;resize:none;opacity:1;caret-color:#07c160}
    input{line-height:normal}
    </style><${tag} id="f"></${tag}><slot></slot>`,
  setup(el, c) {
    el.__c = c
    const f = $(el, 'f')
    // 占位文字放在宿主的子节点里，placeholder-class 才能命中外层样式。
    const ph = c.page.doc.createElement('wx-placeholder')
    el.append(ph)
    el.__ph = ph
    el.__syncPh = () => { ph.style.visibility = f.value ? 'hidden' : '' }
    el.__value = () => f.value
    el.__activate = () => f.focus()
    f.addEventListener('input', () => {
      const max = num(el.__props.maxlength, 140)
      if (max >= 0 && f.value.length > max) f.value = f.value.slice(0, max)
      c.model('value', f.value)
      const r = c.emit('input', { value: f.value, cursor: f.selectionStart ?? f.value.length, keyCode: 0 })
      if (typeof r.value === 'string') f.value = r.value
      else if (r.value && typeof r.value === 'object' && 'value' in r.value) f.value = r.value.value
      el.__syncPh()
      grow()
    })
    const grow = () => {
      if (tag !== 'textarea' || !bool(el.__props['auto-height'])) return
      f.style.height = 'auto'
      const h = f.scrollHeight
      f.style.height = '100%'
      setSysStyle(el, `height:${h}px`)
      c.emit('linechange', { height: h, lineCount: Math.round(h / (parseFloat(getComputedStyle(f).lineHeight) || 20)) })
    }
    el.__grow = grow
    f.addEventListener('focus', () => {
      ui.keyboard(true)
      c.emit('focus', { value: f.value, height: cfg.keyboard })
      if (cfg.keyboard) c.emit('keyboardheightchange', { height: cfg.keyboard, duration: 0.25 })
    })
    f.addEventListener('blur', () => {
      ui.keyboard(false)
      c.emit('blur', { value: f.value, cursor: f.selectionStart })
      if (cfg.keyboard) c.emit('keyboardheightchange', { height: 0, duration: 0.25 })
    })
    f.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      const type = el.__props['confirm-type'] ?? (tag === 'input' ? 'done' : 'return')
      if (tag === 'textarea' && type === 'return') return
      e.preventDefault()
      c.emit('confirm', { value: f.value })
      if (!bool(el.__props['confirm-hold'])) f.blur()
    })
  },
  update(el, name, v, first) {
    const f = $(el, 'f')
    if (name === 'value') { const s = v === undefined || v === null ? '' : String(v); if (f.value !== s) f.value = s; el.__syncPh(); if (!first) el.__grow() } else if (name === 'placeholder') el.__ph.textContent = v ?? ''
    else if (name === 'placeholder-class') el.__ph.className = v ?? ''
    else if (name === 'placeholder-style') el.__ph.setAttribute('style', fixCss(String(v ?? ''), el.__c.page.insets))
    else if (name === 'disabled') f.disabled = bool(v)
    else if (name === 'password') f.type = bool(v) ? 'password' : 'text'
    else if (name === 'type' && tag === 'input') f.inputMode = { number: 'numeric', digit: 'decimal', idcard: 'text' }[v] ?? 'text'
    else if (name === 'focus' && !first) { if (bool(v)) f.focus(); else f.blur() }
    if (['value', 'placeholder-style'].includes(name)) el.__syncPh()
  },
  attached(el) {
    if (bool(el.__props.focus) || bool(el.__props['auto-focus'])) $(el, 'f').focus()
    el.__grow()
  },
})

// ---------- scroll-view ----------

const scrollView = {
  shadow: `${HOST}
    :host{overflow:hidden}
    #main{position:relative;width:100%;height:100%;max-height:inherit;overflow:hidden;scrollbar-width:none}
    #content{height:100%}
    :host([scroll-x]:not([scroll-x=false])) #main{overflow-x:auto} :host([scroll-y]:not([scroll-y=false])) #main{overflow-y:auto}
    :host([enable-flex]:not([enable-flex=false])) #content{display:contents}
    :host([enable-flex]:not([enable-flex=false])) #main{display:inherit;flex-direction:inherit;flex-wrap:inherit;justify-content:inherit;align-items:inherit;gap:inherit}
    </style><div id="main"><div id="content"><slot></slot></div></div>`,
  setup(el, c) {
    el.__c = c
    const m = $(el, 'main')
    el.__scroller = m
    let last = { x: 0, y: 0 }
    let edge = ''
    m.addEventListener('scroll', () => {
      const d = { scrollLeft: m.scrollLeft, scrollTop: m.scrollTop, scrollWidth: m.scrollWidth, scrollHeight: m.scrollHeight, deltaX: last.x - m.scrollLeft, deltaY: last.y - m.scrollTop }
      last = { x: m.scrollLeft, y: m.scrollTop }
      c.emit('scroll', d)
      const up = num(el.__props['upper-threshold'], 50)
      const low = num(el.__props['lower-threshold'], 50)
      const y = bool(el.__props['scroll-y'])
      const pos = y ? m.scrollTop : m.scrollLeft
      const rest = y ? m.scrollHeight - m.clientHeight - pos : m.scrollWidth - m.clientWidth - pos
      const now = pos <= up ? 'upper' : rest <= low ? 'lower' : ''
      if (now && now !== edge) c.emit(now === 'upper' ? 'scrolltoupper' : 'scrolltolower', { direction: y ? (now === 'upper' ? 'top' : 'bottom') : (now === 'upper' ? 'left' : 'right') })
      edge = now
    })
  },
  update(el, name, v, first) {
    if (first) return
    const m = el.__scroller
    const behavior = bool(el.__props['scroll-with-animation']) ? 'smooth' : 'auto'
    if (name === 'scroll-top') m.scrollTo({ top: px(el, v), behavior })
    else if (name === 'scroll-left') m.scrollTo({ left: px(el, v), behavior })
    else if (name === 'scroll-into-view' && v) requestAnimationFrame(() => into(el, v, behavior))
  },
  attached(el) {
    const p = el.__props
    if (p['scroll-top'] !== undefined) el.__scroller.scrollTop = px(el, p['scroll-top'])
    if (p['scroll-left'] !== undefined) el.__scroller.scrollLeft = px(el, p['scroll-left'])
    if (p['scroll-into-view']) into(el, p['scroll-into-view'], 'auto')
    if (/flex/.test(getComputedStyle(el).display) && !bool(p['enable-flex'])) console.warn(`[scroll-view] ${el.className || el.id} 设了 display:flex 但没有 enable-flex，真机上子节点不会按 flex 排列`)
    if (!bool(p['scroll-x']) && !bool(p['scroll-y'])) console.warn(`[scroll-view] ${el.className || el.id} 没有写 scroll-x 或 scroll-y，不能滚动`)
  },
}

function into(el, id, behavior) {
  const t = el.querySelector(`#${CSS.escape(id)}`)
  if (!t) return
  const a = t.getBoundingClientRect()
  const m = el.__scroller
  const b = m.getBoundingClientRect()
  m.scrollTo({ top: m.scrollTop + a.top - b.top, left: m.scrollLeft + a.left - b.left, behavior })
}

// ---------- swiper ----------

const swiper = {
  shadow: `${HOST}
    #box{position:absolute;inset:0}
    #dots{position:absolute;display:flex;gap:8px;left:50%;bottom:10px;transform:translateX(-50%);z-index:1}
    #dots.v{flex-direction:column;left:auto;right:10px;bottom:auto;top:50%;transform:translateY(-50%)}
    #dots i{width:8px;height:8px;border-radius:50%}
    </style><div id="box"><slot></slot></div><div id="dots"></div>`,
  setup(el, c) {
    el.__c = c
    const s = { cur: 0, pos: 0, raf: 0, timer: 0, items: [], ready: false }
    el.__s = s
    const P = (k, d) => num(el.__props[k], d)
    const V = () => bool(el.__props.vertical)
    const circular = () => bool(el.__props.circular) && s.items.length > P('display-multiple-items', 1)
    const mod = (a, n) => ((a % n) + n) % n
    const size = () => { const b = $(el, 'box'); return (V() ? b.offsetHeight : b.offsetWidth) / P('display-multiple-items', 1) || 1 }

    s.layout = () => {
      const multi = P('display-multiple-items', 1)
      const n = s.items.length
      const a = px(el, el.__props['previous-margin'])
      const b = px(el, el.__props['next-margin'])
      $(el, 'box').style.inset = V() ? `${a}px 0 ${b}px 0` : `0 ${b}px 0 ${a}px`
      s.items.forEach((it, i) => {
        let off = i - s.pos
        if (circular()) off = n / 2 - mod(n / 2 - off, n)
        const t = `${+(off * 100).toFixed(3)}%`
        setSysStyle(it, `${V() ? 'height' : 'width'}:${100 / multi}%;transform:translate${V() ? 'Y' : 'X'}(${t})`)
      })
      const dots = $(el, 'dots')
      dots.className = V() ? 'v' : ''
      dots.hidden = !bool(el.__props['indicator-dots'])
      dots.style.display = dots.hidden ? 'none' : ''
      if (!dots.hidden) {
        dots.replaceChildren(...s.items.map((_, i) => {
          const d = document.createElement('i')
          d.style.background = i === s.cur ? el.__props['indicator-active-color'] ?? '#000' : el.__props['indicator-color'] ?? 'rgba(0,0,0,.3)'
          return d
        }))
      }
    }
    s.go = (to, source, dir = 0) => {
      const n = s.items.length
      if (!n) return
      const max = circular() ? n - 1 : Math.max(0, n - P('display-multiple-items', 1))
      const next = circular() ? mod(to, n) : Math.min(max, Math.max(0, to))
      let target = next
      if (circular()) {
        const d = mod(next - s.pos, n)
        target = s.pos + (dir < 0 || (!dir && d > n / 2) ? d - n : d)
        if (Math.abs(target - s.pos) >= n - 1e-6) target = s.pos
      }
      const changed = next !== s.cur
      s.cur = next
      if (changed) {
        c.model('current', next)
        c.emit('change', { current: next, currentItemId: s.items[next]?.__props['item-id'] ?? '', source })
      }
      const from = s.pos
      const dur = P('duration', 500)
      cancelAnimationFrame(s.raf)
      const done = () => {
        s.pos = s.cur
        s.layout()
        c.emit('animationfinish', { current: s.cur, currentItemId: s.items[s.cur]?.__props['item-id'] ?? '', source })
      }
      if (!dur || Math.abs(target - from) < 1e-4) { done(); return }
      const t0 = performance.now()
      const step = (now) => {
        const k = Math.min(1, Math.max(0, (now - t0) / dur))
        s.pos = from + (target - from) * (1 - (1 - k) ** 3)
        if (k >= 1) { done(); return }
        s.layout()
        c.emit('transition', { dx: V() ? 0 : (s.pos - from) * size(), dy: V() ? (s.pos - from) * size() : 0 })
        s.raf = requestAnimationFrame(step)
      }
      s.raf = requestAnimationFrame(step)
    }
    s.auto = () => {
      clearInterval(s.timer)
      if (bool(el.__props.autoplay)) s.timer = setInterval(() => { if (!s.touch) s.go(s.cur + 1 >= s.items.length && !circular() ? 0 : s.cur + 1, 'autoplay', 1) }, P('interval', 5000))
    }
    el.__gesture = {
      start: (t) => { cancelAnimationFrame(s.raf); s.touch = { x: t.clientX, y: t.clientY, pos: s.pos, time: performance.now(), lock: null } },
      move: (t, dx, dy) => {
        const g = s.touch
        if (!g || bool(el.__props['disable-touch'])) return false
        if (!g.lock && Math.hypot(dx, dy) > 6) g.lock = (Math.abs(dy) > Math.abs(dx)) === V() ? 'own' : 'other'
        if (g.lock !== 'own') return false
        let pos = g.pos - (V() ? dy : dx) / size()
        if (!circular()) {
          const max = Math.max(0, s.items.length - P('display-multiple-items', 1))
          if (pos < 0) pos /= 3
          if (pos > max) pos = max + (pos - max) / 3
        }
        s.pos = pos
        s.layout()
        c.emit('transition', { dx: V() ? 0 : -dx, dy: V() ? -dy : 0 })
        return true
      },
      end: () => {
        const g = s.touch
        s.touch = null
        if (!g || s.pos === s.cur) return
        const d = s.pos - g.pos
        const flick = Math.abs(d) > 0.05 && Math.abs(d) / Math.max(1, performance.now() - g.time) > 0.0008
        let to = s.cur
        if (g.lock === 'own') to = flick ? Math.round(g.pos) + Math.sign(d) : Math.round(s.pos)
        s.go(to, 'touch', 0)
      },
    }
  },
  update(el, name, v, first) {
    const s = el.__s
    if (first) { if (name === 'current') { s.cur = num(v, 0); s.pos = s.cur } return }
    if (name === 'current') { if (num(v, 0) !== s.cur) s.go(num(v, 0), '') } else if (name === 'autoplay' || name === 'interval') s.auto()
    else if (name === 'current-item-id') { const i = s.items.findIndex((x) => x.__props['item-id'] === v); if (i >= 0) s.go(i, '') } else s.layout()
  },
  childrenChanged(el) {
    const s = el.__s
    s.items = [...el.children].filter((x) => x.localName === 'wx-swiper-item')
    const id = el.__props['current-item-id']
    if (!s.ready && id) s.cur = Math.max(0, s.items.findIndex((x) => x.__props['item-id'] === id))
    s.cur = Math.min(s.cur, Math.max(0, s.items.length - 1))
    if (!s.touch) s.pos = s.cur
    s.ready = true
    s.layout()
  },
  attached(el) {
    el.style.touchAction = bool(el.__props.vertical) ? 'pan-x' : 'pan-y'
    el.__sysStyle = `touch-action:${el.style.touchAction}`
    el.__s.layout()
    el.__s.auto()
  },
  removed(el) { clearInterval(el.__s.timer); cancelAnimationFrame(el.__s.raf) },
}

// ---------- video ----------

const video = {
  shadow: `${HOST}
    video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
    #slot{position:absolute;inset:0;pointer-events:none;line-height:normal} ::slotted(*){pointer-events:auto}
    </style><video id="v" playsinline preload="auto" controls controlslist="nodownload"></video><div id="slot"><slot></slot></div>`,
  setup(el, c) {
    el.__c = c
    const v = $(el, 'v')
    el.__video = v
    const on = (t, f) => v.addEventListener(t, f)
    on('play', () => c.emit('play', {}))
    on('pause', () => { if (!v.ended) c.emit('pause', {}) })
    on('ended', () => c.emit('ended', {}))
    on('timeupdate', () => { if (!v.seeking) c.emit('timeupdate', { currentTime: v.currentTime, duration: v.duration || 0 }) })
    on('waiting', () => c.emit('waiting', {}))
    // loop 回到开头时浏览器也会发 seeked，真机没有，这里只认主动 seek。
    on('seeked', () => { if (el.__seeking || v.controls) c.emit('seekcomplete', { position: v.currentTime }); el.__seeking = false })
    on('loadedmetadata', () => {
      const t = num(el.__props['initial-time'], 0)
      if (t) v.currentTime = t
      c.emit('loadedmetadata', { width: v.videoWidth, height: v.videoHeight, duration: v.duration })
    })
    on('progress', () => c.emit('progress', { buffered: v.buffered.length && v.duration ? v.buffered.end(v.buffered.length - 1) / v.duration * 100 : 0 }))
    on('error', () => {
      const msg = v.error?.message || `code ${v.error?.code}`
      console.error(`[video] 播放失败：${el.__props.src}（${msg}）。本机 Chrome 不带 HEVC/H.265 解码，请用 H.264 素材预览`)
      c.emit('error', { errMsg: `MEDIA_ERR ${msg}` })
    })
  },
  update(el, name, val, first) {
    const v = el.__video
    if (name === 'src') {
      if (val) { v.src = api.resolve(val, el.__owner.is); if (!first && bool(el.__props.autoplay)) playVideo(el) } else { v.removeAttribute('src'); v.load() }
    } else if (name === 'object-fit') v.style.objectFit = val || 'contain'
    else if (name === 'poster') v.poster = val ? api.resolve(val, el.__owner.is) : ''
    else if (name === 'loop') v.loop = bool(val)
    else if (name === 'muted') v.muted = bool(val)
    else if (name === 'controls') v.controls = bool(val)
  },
  attached(el) { if (bool(el.__props.autoplay) && el.__props.src) playVideo(el) },
  removed(el) { el.__video.pause(); el.__video.removeAttribute('src'); el.__video.load() },
}

export function playVideo(el) {
  el.__video.play().catch((e) => { if (e.name !== 'AbortError') console.warn(`[video] 不能自动播放：${e.message}`) })
}

// ---------- web-view ----------

const webView = {
  shadow: `${HOST}
    iframe{width:100%;height:100%;border:0;background:#fff}
    #ph{height:100%;padding:24px;background:#eef1f5;color:#334155;font:14px/1.6 sans-serif;word-break:break-all;display:flex;flex-direction:column;justify-content:center;gap:8px}
    b{font-size:16px}</style><div id="ph"><b>web-view 占位</b><span id="u"></span><small>加 --webview iframe 可直接打开，或 --webview http://localhost:端口 换成本地网页</small></div>`,
  setup(el, c) { el.__c = c },
  update(el, name, v) {
    if (name !== 'src') return
    $(el, 'u').textContent = v ?? ''
    clearTimeout(el.__t)
    if (!v) return
    if (cfg.webview === 'placeholder') { el.__t = setTimeout(() => el.__c.emit('load', { src: v }), 50); return }
    let url = v
    if (cfg.webview === 'h5') { const u = new URL(v); u.searchParams.delete('ticket'); url = `${__B}h5/index.html?mock=1&__path=${encodeURIComponent(u.pathname)}&${u.search.slice(1)}${u.hash}` }
    else if (/^https?:/.test(cfg.webview)) { const u = new URL(v); url = new URL(u.pathname + u.search + u.hash, cfg.webview).href }
    const f = document.createElement('iframe')
    f.addEventListener('load', () => el.__c.emit('load', { src: v }))
    f.src = url
    $(el, 'ph')?.remove()
    el.shadowRoot.querySelector('iframe')?.remove()
    el.shadowRoot.append(f)
  },
}

// ---------- switch / slider / progress ----------

const switchTag = {
  shadow: `${HOST}
    #t{width:52px;height:32px;border-radius:16px;background:#e5e5e5;position:relative;transition:background .2s}
    #t::after{content:"";position:absolute;left:2px;top:2px;width:28px;height:28px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.4);transition:transform .2s}
    #t.on{background:var(--c,#07c160)} #t.on::after{transform:translateX(20px)}</style><div id="t"></div>`,
  setup(el, c) {
    const set = (v) => { el.__on = v; $(el, 't').classList.toggle('on', v) }
    el.__set = set
    el.__on = false
    el.__value = () => el.__on
    el.__activate = () => { if (bool(el.__props.disabled)) return; set(!el.__on); c.model('checked', el.__on); c.emit('change', { value: el.__on }) }
    el.__onTap = () => { el.__activate(); return false }
  },
  update(el, name, v) {
    if (name === 'checked') el.__set(bool(v))
    if (name === 'color') $(el, 't').style.setProperty('--c', v)
  },
}

const slider = {
  shadow: `${HOST}
    #r{display:flex;align-items:center;gap:16px;min-height:28px} #bar{flex:1;height:2px;position:relative;border-radius:2px}
    #act{position:absolute;left:0;top:0;height:100%;border-radius:2px} #dot{position:absolute;top:50%;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 4px rgba(0,0,0,.2)}
    #n{min-width:24px;color:#888;font-size:14px}</style><div id="r"><div id="bar"><div id="act"></div><div id="dot"></div></div><span id="n"></span></div>`,
  setup(el, c) {
    const P = (k, d) => num(el.__props[k], d)
    let v = 0
    const paint = () => {
      const p = el.__props
      const k = (v - P('min', 0)) / (P('max', 100) - P('min', 0)) * 100
      const s = P('block-size', 28)
      $(el, 'bar').style.background = p.backgroundColor ?? p['background-color'] ?? '#e9e9e9'
      Object.assign($(el, 'act').style, { width: `${k}%`, background: p.activeColor ?? p['active-color'] ?? '#07c160' })
      Object.assign($(el, 'dot').style, { left: `${k}%`, width: `${s}px`, height: `${s}px`, background: p['block-color'] ?? '#fff' })
      $(el, 'n').textContent = v
      $(el, 'n').style.display = bool(p['show-value']) ? '' : 'none'
    }
    el.__paint = (next) => { if (next !== undefined) v = Math.min(P('max', 100), Math.max(P('min', 0), num(next, 0))); paint() }
    el.__value = () => v
    const at = (t) => {
      const r = $(el, 'bar').getBoundingClientRect()
      const st = P('step', 1)
      const raw = P('min', 0) + Math.min(1, Math.max(0, (t.clientX - r.left) / r.width)) * (P('max', 100) - P('min', 0))
      return +(Math.round((raw - P('min', 0)) / st) * st + P('min', 0)).toFixed(6)
    }
    let start = 0
    const off = () => bool(el.__props.disabled)
    el.__gesture = {
      start: (t) => { start = v; if (!off()) { el.__paint(at(t)) } },
      move: (t) => { if (off()) return false; const n = at(t); if (n !== v) { el.__paint(n); c.emit('changing', { value: v }) } return true },
      end: () => { if (v !== start) { c.model('value', v); c.emit('change', { value: v }) } },
    }
  },
  update(el, name, val) { el.__paint(name === 'value' ? val : undefined) },
  attached(el) { el.style.touchAction = 'pan-y'; el.__sysStyle = 'touch-action:pan-y'; el.__paint(el.__props.value ?? el.__props.min ?? 0) },
}

const progress = {
  shadow: `${HOST}#o{background:#ebebeb;overflow:hidden} #i{height:100%}</style><div id="o"><div id="i"></div></div>`,
  update(el) {
    const p = el.__props
    Object.assign($(el, 'o').style, { height: `${num(p['stroke-width'], 6)}px`, borderRadius: `${num(p['border-radius'], 0)}px`, background: p.backgroundColor ?? '#ebebeb' })
    Object.assign($(el, 'i').style, { width: `${num(p.percent, 0)}%`, background: p.activeColor ?? p.color ?? '#09bb07' })
  },
}

// ---------- picker-view / picker ----------

const pickerView = {
  shadow: `${HOST}#w{display:flex;height:100%}</style><div id="w"><slot></slot></div>`,
  setup(el, c) {
    el.__c = c
    el.__cols = () => [...el.children].filter((x) => x.localName === 'wx-picker-view-column')
    el.__report = () => {
      const value = el.__cols().map((x) => x.__index ?? 0)
      if (JSON.stringify(value) === JSON.stringify(el.__last)) return
      el.__last = value
      c.model('value', value)
      c.emit('change', { value })
    }
  },
  update(el, name, v, first) {
    if (first) return
    if (name === 'value') { el.__last = [...(v ?? [])]; el.__cols().forEach((x, i) => x.__scrollTo(v?.[i] ?? 0)) } else el.__cols().forEach((x) => x.__layout())
  },
}

const pickerViewColumn = {
  shadow: `${HOST}
    #s{height:100%;overflow-y:auto;scroll-snap-type:y mandatory;scrollbar-width:none}
    ::slotted(*){height:var(--ih)!important;overflow:hidden;scroll-snap-align:center;flex-shrink:0}
    #m{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,hsla(0,0%,100%,.95),hsla(0,0%,100%,.6)) top/100% var(--pad) no-repeat,linear-gradient(0deg,hsla(0,0%,100%,.95),hsla(0,0%,100%,.6)) bottom/100% var(--pad) no-repeat}
    #i{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);height:34px;pointer-events:none;border-top:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5}
    </style><div id="s"><div id="p"><slot></slot></div></div><div id="m"></div><div id="i"></div>`,
  setup(el, c) {
    el.__c = c
    el.__index = 0
    const s = $(el, 's')
    el.__layout = () => {
      const p = el.parentNode?.__props ?? {}
      const ind = $(el, 'i')
      ind.setAttribute('style', fixCss(String(p['indicator-style'] ?? ''), c.page.insets))
      const h = ind.offsetHeight || 34
      const pad = Math.max(0, (el.clientHeight - h) / 2)
      el.shadowRoot.host.style.setProperty('--ih', `${h}px`)
      el.shadowRoot.host.style.setProperty('--pad', `${pad}px`)
      el.__sysStyle = `--ih:${h}px;--pad:${pad}px`
      $(el, 'p').style.padding = `${pad}px 0`
      if (p['mask-style']) $(el, 'm').setAttribute('style', fixCss(String(p['mask-style']), c.page.insets))
      el.__h = h
    }
    el.__scrollTo = (i) => { el.__index = i; s.scrollTop = i * el.__h }
    let picking = false
    s.addEventListener('scroll', () => { if (!picking && Math.abs(s.scrollTop - el.__index * el.__h) > 1) { picking = true; el.parentNode?.__c.emit('pickstart', {}) } })
    s.addEventListener('scrollend', () => {
      el.__index = Math.min(Math.max(0, el.children.length - 1), Math.round(s.scrollTop / el.__h))
      if (picking) { picking = false; el.parentNode?.__report(); el.parentNode?.__c.emit('pickend', {}) }
    })
  },
  attached(el) {
    el.__layout()
    el.__scrollTo(el.parentNode?.__props?.value?.[el.parentNode.__cols().indexOf(el)] ?? 0)
  },
}

const picker = {
  setup(el, c) {
    el.__value = () => el.__props.value
    el.__onTap = async () => {
      const p = el.__props
      if (bool(p.disabled)) return
      const r = await ui.picker({ ...p, mode: p.mode ?? 'selector' }, (d) => c.emit('columnchange', d))
      if (r === null) { c.emit('cancel', {}); return }
      c.model('value', r)
      c.emit('change', { value: r })
    }
  },
}

// ---------- 其余 ----------

const canvas = {
  shadow: `${HOST}canvas{display:block;width:100%;height:100%}#s{position:absolute;inset:0;pointer-events:none}</style><canvas id="c"></canvas><div id="s"><slot></slot></div>`,
  setup(el, c) {
    el.__c = c
    const cv = $(el, 'c')
    el.__canvas = api.wrapCanvas(cv, el)
  },
  attached(el) { if (el.__props.type !== '2d' && el.__props.type !== 'webgl') console.warn('[canvas] 预览只支持 type="2d"（旧版 canvas-id 接口不支持）') },
}

const richText = {
  setup() {},
  update(el, name, v) {
    if (name !== 'nodes') return
    const build = (n) => {
      if (n.type === 'text') return document.createTextNode(n.text)
      const e = document.createElement(n.name)
      for (const [k, x] of Object.entries(n.attrs ?? {})) e.setAttribute(k, x)
      e.append(...(n.children ?? []).map(build))
      return e
    }
    if (Array.isArray(v)) el.replaceChildren(...v.map(build))
    else {
      // 只取结构，不执行脚本。
      const d = new DOMParser().parseFromString(String(v ?? ''), 'text/html')
      d.querySelectorAll('script,iframe').forEach((x) => x.remove())
      d.querySelectorAll('*').forEach((x) => { for (const a of [...x.attributes]) if (/^on/i.test(a.name)) x.removeAttribute(a.name) })
      el.replaceChildren(...d.body.childNodes)
    }
  },
}

const pageMeta = {
  setup(el, c) { el.__c = c },
  update(el, name, v) {
    const { page } = el.__c
    if (name === 'page-style') page.setBodyStyle(fixCss(String(v ?? ''), page.insets))
    else if (name === 'root-font-size') page.doc.documentElement.style.fontSize = v || ''
    else if (name === 'root-background-color' || name === 'background-color') page.doc.documentElement.style.background = v || ''
  },
}

const navigationBar = {
  setup(el, c) { el.__c = c },
  update(el, name, v) {
    const map = { title: { title: v }, 'front-color': { frontColor: v }, 'background-color': { backgroundColor: v } }
    if (map[name]) el.__c.page.setNav(map[name])
  },
}

const rootPortal = {
  shadow: `<style>#p{display:contents}#p[popover]{display:block;position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;color:inherit}::slotted(*){pointer-events:auto}</style><div id="p"><slot></slot></div>`,
  attached(el) {
    if (el.__props.enable === false) return
    // 用浏览器顶层渲染，等价于脱离父节点，同时保留组件内的样式。
    $(el, 'p').setAttribute('popover', 'manual')
    $(el, 'p').showPopover()
  },
}

const icon = {
  update(el, name) {
    const p = el.__props
    const glyph = { success: '✓', success_no_circle: '✓', info: 'i', warn: '!', waiting: '…', cancel: '✕', clear: '✕', search: '⌕', download: '↓' }[p.type] ?? '•'
    if (name === 'type') el.textContent = glyph
    const s = num(p.size, 23)
    setSysStyle(el, `width:${s}px;height:${s}px;line-height:${s}px;text-align:center;font-size:${s * 0.7}px;color:${p.color ?? '#09bb07'}`)
  },
}

const plain = {}

export const builtins = {
  view: plain, text: plain, 'cover-view': plain, 'swiper-item': plain,
  image, 'cover-image': image, button, navigator, form, label,
  input: textField('input'), textarea: textField('textarea'),
  'scroll-view': scrollView, swiper, video, 'web-view': webView, switch: switchTag, slider, progress,
  'picker-view': pickerView, 'picker-view-column': pickerViewColumn, picker, canvas,
  'rich-text': richText, 'page-meta': pageMeta, 'navigation-bar': navigationBar, 'root-portal': rootPortal, icon,
}
