// WXSS → CSS：换算 rpx、替换安全区、把标签选择器映射到 wx-*。
import { cfg } from './config.js'

const RPX = /(?<![\w#.-])([-+]?(?:\d+\.?\d*|\.\d+))rpx\b/g
const ENV = /env\(\s*safe-area-inset-(top|right|bottom|left)\s*(?:,(?:[^()]|\([^()]*\))*)?\)/g

/** insets 是当前页面自己的安全区：有原生导航栏时顶部为 0。 */
export function fixCss(text, insets) {
  return text
    .replace(RPX, (_, n) => `${+(n * cfg.width / 750).toFixed(4)}px`)
    .replace(ENV, (_, side) => `${insets[side] ?? 0}px`)
}

const RECURSE = new Set(['not', 'is', 'where', 'has', 'host', 'host-context', 'slotted', '-webkit-any'])

export function mapSelector(sel, mapType = (t) => (t === 'page' ? 'body' : `wx-${t}`)) {
  let out = ''
  let i = 0
  while (i < sel.length) {
    const c = sel[i]
    if (c === '[' || c === '"' || c === "'") {
      const end = c === '[' ? ']' : c
      let j = i + 1
      while (j < sel.length && sel[j] !== end) j += sel[j] === '\\' ? 2 : 1
      out += sel.slice(i, j + 1)
      i = j + 1
    } else if (c === '.' || c === '#' || c === ':') {
      const m = /^(?:::?|[.#])(?:\\.|[\w-]|[^\x00-\x7f])*/.exec(sel.slice(i))[0]
      out += m
      i += m.length
      if (c === ':' && sel[i] === '(') {
        let d = 0
        let j = i
        do { if (sel[j] === '(') d++; if (sel[j] === ')') d--; j++ } while (d && j < sel.length)
        const inner = sel.slice(i + 1, j - 1)
        out += `(${RECURSE.has(m.replace(/^::?/, '')) ? mapSelector(inner, mapType) : inner})`
        i = j
      }
    } else if (/[A-Za-z_]/.test(c)) {
      const m = /^[\w-]+/.exec(sel.slice(i))[0]
      out += mapType(m)
      i += m.length
    } else { out += c; i++ }
  }
  return out
}

function splitComma(sel) {
  const out = []
  let d = 0
  let cur = ''
  for (const c of sel) {
    if (c === '(' || c === '[') d++
    if (c === ')' || c === ']') d--
    if (c === ',' && !d) { out.push(cur.trim()); cur = '' } else cur += c
  }
  out.push(cur.trim())
  return out
}

/** 编译成某个 iframe 文档可用的样式表。 */
export function compileSheet(win, text, insets, file) {
  if (/(^|[\s,}])\*(?=[\s,{:.#[])/.test(text.replace(/\/\*[\s\S]*?\*\//g, ''))) {
    warnOnce(`[wxss] ${file} 用了 * 选择器，微信不支持`)
  }
  for (const m of text.matchAll(/url\(\s*['"]?(?!data:|https?:|\/\/|#)([^'")]+)/g)) {
    warnOnce(`[wxss] ${file} 用 url(${m[1]}) 引用本地文件，真机不显示；请改用 <image>、网络地址或 base64`)
  }
  const sheet = new win.CSSStyleSheet()
  sheet.replaceSync(fixCss(text, insets))
  const fonts = []
  const walk = (rules) => {
    for (const r of rules) {
      if (r.selectorText !== undefined && r.style) r.selectorText = mapSelector(r.selectorText)
      if (r instanceof win.CSSFontFaceRule) fonts.push(r.cssText)
      if (r.cssRules && !(r instanceof win.CSSKeyframesRule)) walk(r.cssRules)
    }
  }
  walk(sheet.cssRules)
  return { sheet, fonts }
}

/** app/page 样式里只有「纯标签选择器」会影响自定义组件内部。 */
export function tagOnlySheet(win, sheets) {
  const css = []
  const pick = (rules) => {
    let out = ''
    for (const r of rules) {
      if (r.selectorText !== undefined && r.style) {
        const keep = splitComma(r.selectorText).filter((s) => !/[.#[:]/.test(s))
        if (keep.length) out += `${keep.join(',')}{${r.style.cssText}}\n`
      } else if (r instanceof win.CSSMediaRule) out += `@media ${r.conditionText}{${pick(r.cssRules)}}\n`
    }
    return out
  }
  for (const s of sheets) css.push(pick(s.cssRules))
  const sheet = new win.CSSStyleSheet()
  sheet.replaceSync(css.join('\n'))
  return sheet
}

const warned = new Set()
function warnOnce(msg) {
  if (warned.has(msg)) return
  warned.add(msg)
  console.warn(msg)
}
