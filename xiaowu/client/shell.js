// 手机外壳：状态栏、胶囊、原生导航栏、原生 tabBar，以及 toast / modal 等系统弹层。
import { cfg } from './config.js'

const $ = (id) => document.getElementById(id)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }

let toastTimer = 0

function sheet(build) {
  return new Promise((resolve) => {
    const mask = el('div', 'mask bottom')
    const box = el('div', 'sheet')
    const close = (v) => { mask.remove(); resolve(v) }
    mask.addEventListener('click', (e) => { if (e.target === mask) close(null) })
    build(box, close)
    mask.append(box)
    $('overlay').append(mask)
  })
}

export const ui = {
  init() {
    const s = document.documentElement.style
    s.setProperty('--w', `${cfg.width}px`)
    s.setProperty('--h', `${cfg.height}px`)
    s.setProperty('--sb', `${cfg.statusBar}px`)
    s.setProperty('--nav', `${cfg.navHeight}px`)
    s.setProperty('--cap-top', `${cfg.capsule.top}px`)
    document.body.classList.toggle('no-chrome', !cfg.chrome)
    document.body.classList.toggle('notch', cfg.notch)
  },

  /** 按当前页面的导航配置重画顶部。 */
  nav(page, canBack) {
    const n = page.nav
    const dark = n.textStyle === 'white'
    $('phone').classList.toggle('light-text', dark)
    const bar = $('navbar')
    bar.hidden = page.customNav
    bar.style.background = n.backgroundColor
    $('nav-title').textContent = n.title
    $('nav-back').hidden = !canBack
    $('nav-loading').hidden = !n.loading
  },

  toast({ title = '', icon = 'success', image, duration = 1500, mask = false }, loading = false) {
    this.hideToast()
    const box = el('div', `toast ${icon === 'none' && !loading ? 'text' : ''}`)
    if (loading || icon === 'loading') box.append(el('i', 'spin'))
    else if (image) { const i = el('img'); i.src = image; box.append(i) } else if (icon !== 'none') box.append(el('b', '', icon === 'error' ? '✕' : '✓'))
    box.append(el('span', '', title))
    const wrap = el('div', `toast-wrap ${mask ? 'block' : ''}`)
    wrap.append(box)
    $('toast').replaceChildren(wrap)
    if (!loading) toastTimer = setTimeout(() => this.hideToast(), duration)
  },
  hideToast() { clearTimeout(toastTimer); $('toast').replaceChildren() },

  modal(o) {
    return new Promise((resolve) => {
      const mask = el('div', 'mask center')
      const box = el('div', 'modal')
      if (o.title) box.append(el('h3', '', o.title))
      let input
      if (o.editable) { input = el('textarea'); input.placeholder = o.placeholderText ?? ''; input.value = o.content ?? ''; box.append(input) } else box.append(el('p', '', o.content ?? ''))
      const row = el('div', 'row')
      const done = (confirm) => { mask.remove(); resolve({ confirm, cancel: !confirm, ...(input && confirm ? { content: input.value } : {}) }) }
      if (o.showCancel !== false) {
        const c = el('button', 'cancel', o.cancelText ?? '取消')
        c.style.color = o.cancelColor ?? '#000'
        c.onclick = () => done(false)
        row.append(c)
      }
      const k = el('button', 'confirm', o.confirmText ?? '确定')
      k.style.color = o.confirmColor ?? '#576B95'
      k.onclick = () => done(true)
      row.append(k)
      box.append(row)
      mask.append(box)
      $('overlay').append(mask)
    })
  },

  actionSheet(o) {
    return sheet((box, close) => {
      if (o.alertText) box.append(el('div', 'tip', o.alertText))
      o.itemList.forEach((t, i) => {
        const b = el('button', '', t)
        b.style.color = o.itemColor ?? '#000'
        b.onclick = () => close(i)
        box.append(b)
      })
      const c = el('button', 'last', '取消')
      c.onclick = () => close(null)
      box.append(c)
    })
  },

  /** 简化的原生选择器：用下拉框代替滚轮，返回值格式和微信一致。 */
  picker(p, onColumn) {
    return sheet((box, close) => {
      const head = el('div', 'phead')
      const no = el('button', '', '取消')
      const ok = el('button', 'confirm', '确定')
      head.append(no, el('span', '', p['header-text'] ?? ''), ok)
      const body = el('div', 'pbody')
      box.append(head, body)
      no.onclick = () => close(null)
      const label = (x) => (x !== null && typeof x === 'object' ? x[p['range-key']] : x)
      if (p.mode === 'time' || p.mode === 'date') {
        const i = el('input')
        i.type = p.mode === 'time' ? 'time' : { month: 'month' }[p.fields] ?? 'date'
        i.value = p.value ?? ''
        if (p.start) i.min = p.start
        if (p.end) i.max = p.end
        body.append(i)
        ok.onclick = () => close(p.fields === 'year' ? i.value.slice(0, 4) : i.value)
      } else if (p.mode === 'region') {
        const i = el('input')
        i.value = (p.value ?? ['广东省', '深圳市', '南山区']).join(' ')
        body.append(i)
        ok.onclick = () => close(i.value.split(/\s+/))
      } else {
        const multi = p.mode === 'multiSelector'
        const cols = multi ? p.range ?? [] : [p.range ?? []]
        const values = multi ? p.value ?? [] : [p.value ?? 0]
        const sel = cols.map((c, ci) => {
          const s = el('select')
          s.size = 6
          c.forEach((x, i) => { const o = el('option', '', label(x)); o.value = i; s.append(o) })
          s.selectedIndex = Number(values[ci] ?? 0)
          s.onchange = () => { if (multi) onColumn({ column: ci, value: s.selectedIndex }) }
          return s
        })
        body.append(...sel)
        ok.onclick = () => close(multi ? sel.map((s) => s.selectedIndex) : String(sel[0].selectedIndex))
      }
    })
  },

  keyboard(show) {
    const k = $('keyboard')
    k.style.height = show && cfg.keyboard ? `${cfg.keyboard}px` : '0'
  },

  tabBar(conf, active, onTap) {
    const bar = $('tabbar')
    if (!conf) { bar.hidden = true; return }
    bar.hidden = false
    bar.style.background = conf.backgroundColor ?? '#fff'
    bar.style.height = `${cfg.tabHeight + cfg.safeBottom}px`
    bar.replaceChildren(...conf.list.map((t, i) => {
      const on = t.pagePath === active
      const b = el('button')
      const icon = on ? t.selectedIconPath ?? t.iconPath : t.iconPath
      if (icon) { const m = el('img'); m.src = `${__B}dist/${icon.replace(/^\//, '')}`; b.append(m) }
      b.append(el('span', '', t.text))
      b.style.color = on ? conf.selectedColor ?? '#07c160' : conf.color ?? '#888'
      b.onclick = () => onTap(t, i)
      return b
    }))
  },
}
