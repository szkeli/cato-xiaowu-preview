// {{ }} 表达式：自写解析器，不用 eval/with，保持和微信一致的「取值不抛错」语义。

const PUNCT = ['...', '===', '!==', '>>>', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '+', '-', '*', '/', '%', '<', '>', '!', '~', '&', '|', '^', '?', ':', '(', ')', '[', ']', '{', '}', ',', '.']
const BIN = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '===': 6, '!==': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 }

function tokenize(src) {
  const out = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '"' || c === "'") {
      let s = ''
      let j = i + 1
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\') {
          j++
          const map = { n: '\n', t: '\t', r: '\r' }
          s += map[src[j]] ?? src[j]
        } else s += src[j]
        j++
      }
      if (j >= src.length) throw new Error(`字符串没有结束：${src}`)
      out.push({ t: 'str', v: s })
      i = j + 1
      continue
    }
    const num = /^(0x[\da-f]+|\d+\.?\d*(e[+-]?\d+)?|\.\d+(e[+-]?\d+)?)/i.exec(src.slice(i))
    if (num) { out.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue }
    const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i))
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue }
    if (src.startsWith('?.', i) || src.startsWith('??', i) || c === '`') {
      throw new Error(`WXML 不支持 ${c === '`' ? '模板字符串' : src.slice(i, i + 2)}：{{${src}}}`)
    }
    const p = PUNCT.find((x) => src.startsWith(x, i))
    if (!p) throw new Error(`无法识别的字符 ${c}：{{${src}}}`)
    out.push({ t: 'p', v: p })
    i += p.length
  }
  return out
}

const warned = new Set()
function warnOnce(msg) {
  if (warned.has(msg)) return
  warned.add(msg)
  console.error(msg)
}

/** 解析一段花括号里的内容，返回 (scope) => value。asObject 用于 template 的 data。 */
export function compileExpr(src, asObject = false) {
  const toks = tokenize(src)
  let p = 0
  const peek = (v) => toks[p]?.t === 'p' && toks[p].v === v
  const eat = (v) => (peek(v) ? (p++, true) : false)
  const need = (v) => { if (!eat(v)) throw new Error(`表达式缺少 ${v}：{{${src}}}`) }

  function objectBody(end) {
    const parts = []
    while (p < toks.length && !(end && peek(end))) {
      if (eat('...')) {
        const e = ternary()
        parts.push((s, o) => Object.assign(o, e(s)))
      } else {
        const k = toks[p++]
        if (!k || k.t === 'p') throw new Error(`对象写法有误：{{${src}}}`)
        const name = String(k.v)
        if (eat(':')) {
          const e = ternary()
          parts.push((s, o) => { o[name] = e(s) })
        } else parts.push((s, o) => { o[name] = s.get(name) })
      }
      if (!eat(',')) break
    }
    return (s) => { const o = {}; for (const f of parts) f(s, o); return o }
  }

  function primary() {
    const k = toks[p++]
    if (!k) throw new Error(`表达式不完整：{{${src}}}`)
    if (k.t === 'num' || k.t === 'str') return { f: () => k.v }
    if (k.t === 'id') {
      const lit = { true: true, false: false, null: null, undefined }
      if (Object.hasOwn(lit, k.v)) return { f: () => lit[k.v] }
      return { f: (s) => s.get(k.v), root: k.v }
    }
    if (k.v === '(') { const e = ternary(); need(')'); return { f: e } }
    if (k.v === '[') {
      const items = []
      while (!peek(']')) {
        if (eat('...')) { const e = ternary(); items.push((s, a) => a.push(...(e(s) ?? []))) } else { const e = ternary(); items.push((s, a) => a.push(e(s))) }
        if (!eat(',')) break
      }
      need(']')
      return { f: (s) => { const a = []; for (const g of items) g(s, a); return a } }
    }
    if (k.v === '{') { const f = objectBody('}'); need('}'); return { f } }
    throw new Error(`表达式有误，多余的 ${k.v}：{{${src}}}`)
  }

  function postfix() {
    let { f, root } = primary()
    for (;;) {
      if (eat('.')) {
        const k = toks[p++]
        if (k?.t !== 'id') throw new Error(`属性名有误：{{${src}}}`)
        const o = f
        f = (s) => o(s)?.[k.v]
      } else if (eat('[')) {
        const o = f
        const e = ternary()
        need(']')
        f = (s) => o(s)?.[e(s)]
      } else if (eat('(')) {
        const args = []
        while (!peek(')')) { args.push(ternary()); if (!eat(',')) break }
        need(')')
        const fn = f
        const r = root
        f = (s) => {
          // 真机里只有 wxs 模块能在模板中调用函数，这里保持一致，避免预览正常、真机空白。
          if (!r || !s.isWxs(r)) {
            warnOnce(`[wxml] 模板里不能调用函数，真机取不到值：{{${src}}}`)
            return undefined
          }
          return fn(s)?.(...args.map((a) => a(s)))
        }
      } else return f
    }
  }

  function unary() {
    if (eat('!')) { const e = unary(); return (s) => !e(s) }
    if (eat('-')) { const e = unary(); return (s) => -e(s) }
    if (eat('+')) { const e = unary(); return (s) => +e(s) }
    if (eat('~')) { const e = unary(); return (s) => ~e(s) }
    if (toks[p]?.t === 'id' && toks[p].v === 'typeof') { p++; const e = unary(); return (s) => typeof e(s) }
    return postfix()
  }

  function binary(min) {
    let l = unary()
    for (;;) {
      const op = toks[p]?.t === 'p' ? toks[p].v : null
      const prec = op && BIN[op]
      if (!prec || prec < min) return l
      p++
      const r = binary(prec + 1)
      const a = l
      l = OPS[op](a, r)
    }
  }

  function ternary() {
    const c = binary(1)
    if (!eat('?')) return c
    const a = ternary()
    need(':')
    const b = ternary()
    return (s) => (c(s) ? a(s) : b(s))
  }

  const t0 = toks[0]
  const t1 = toks[1]
  const objectLike = asObject || (t0?.t === 'p' && t0.v === '...')
    || ((t0?.t === 'id' || t0?.t === 'str') && t1?.t === 'p' && (t1.v === ':' || t1.v === ','))
  if (!toks.length) return () => undefined
  const f = objectLike ? objectBody() : ternary()
  if (p < toks.length) throw new Error(`表达式有误，多余的 ${toks[p].v}：{{${src}}}`)
  return f
}

const OPS = {
  '||': (a, b) => (s) => a(s) || b(s),
  '&&': (a, b) => (s) => a(s) && b(s),
  '|': (a, b) => (s) => a(s) | b(s),
  '^': (a, b) => (s) => a(s) ^ b(s),
  '&': (a, b) => (s) => a(s) & b(s),
  // eslint-disable-next-line eqeqeq
  '==': (a, b) => (s) => a(s) == b(s),
  // eslint-disable-next-line eqeqeq
  '!=': (a, b) => (s) => a(s) != b(s),
  '===': (a, b) => (s) => a(s) === b(s),
  '!==': (a, b) => (s) => a(s) !== b(s),
  '<': (a, b) => (s) => a(s) < b(s),
  '>': (a, b) => (s) => a(s) > b(s),
  '<=': (a, b) => (s) => a(s) <= b(s),
  '>=': (a, b) => (s) => a(s) >= b(s),
  '<<': (a, b) => (s) => a(s) << b(s),
  '>>': (a, b) => (s) => a(s) >> b(s),
  '>>>': (a, b) => (s) => a(s) >>> b(s),
  '+': (a, b) => (s) => a(s) + b(s),
  '-': (a, b) => (s) => a(s) - b(s),
  '*': (a, b) => (s) => a(s) * b(s),
  '/': (a, b) => (s) => a(s) / b(s),
  '%': (a, b) => (s) => a(s) % b(s),
}

/** 找到 {{ 对应的 }}，跳过字符串和嵌套花括号。 */
export function findMustacheEnd(src, from) {
  let depth = 0
  for (let i = from; i < src.length; i++) {
    const c = src[i]
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1
      i = j
    } else if (c === '{') depth++
    else if (c === '}') {
      if (depth === 0 && src[i + 1] === '}') return i
      depth--
    }
  }
  return -1
}

/** 属性值或文本：整段是一个 {{}} 时保留原类型，否则拼成字符串。 */
export function compileText(src, { asObject = false } = {}) {
  if (!src.includes('{{')) return { fixed: true, get: () => src, src }
  const parts = []
  let i = 0
  while (i < src.length) {
    const s = src.indexOf('{{', i)
    if (s < 0) { parts.push(src.slice(i)); break }
    if (s > i) parts.push(src.slice(i, s))
    const e = findMustacheEnd(src, s + 2)
    if (e < 0) throw new Error(`{{ 没有对应的 }}：${src}`)
    parts.push(compileExpr(src.slice(s + 2, e), asObject))
    i = e + 2
  }
  if (parts.length === 1 && typeof parts[0] === 'function') return { get: parts[0], src }
  return { src, get: (scope) => parts.map((x) => (typeof x === 'function' ? x(scope) : x)).reduce((a, b) => a + str(b), '') }
}

function str(v) {
  if (Array.isArray(v)) return v.join(',')
  return typeof v === 'object' && v !== null ? '[object Object]' : String(v)
}

export class Scope {
  constructor(vars, parent, wxs) {
    this.vars = vars
    this.parent = parent
    this.wxs = wxs ?? parent?.wxs ?? {}
  }

  get(name) {
    for (let s = this; s; s = s.parent) {
      if (s.vars && Object.hasOwn(s.vars, name)) return s.vars[name]
    }
    return Object.hasOwn(this.wxs, name) ? this.wxs[name] : undefined
  }

  isWxs(name) {
    return Object.hasOwn(this.wxs, name)
  }
}
