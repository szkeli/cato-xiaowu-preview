// WXML 解析与渲染成虚拟节点。
import { compileText, findMustacheEnd, Scope } from './expr.js'

function parse(src, file) {
  let i = 0
  const root = { tag: '#root', attrs: [], children: [] }
  const stack = [root]
  const line = (at) => src.slice(0, at).split('\n').length
  const fail = (msg, at = i) => { throw new Error(`[wxml] ${file}:${line(at)} ${msg}`) }
  const top = () => stack[stack.length - 1]

  while (i < src.length) {
    if (src.startsWith('<!--', i)) {
      const e = src.indexOf('-->', i)
      if (e < 0) fail('注释没有结束')
      i = e + 3
      continue
    }
    if (src.startsWith('</', i)) {
      const m = /^<\/\s*([\w-]+)\s*>/.exec(src.slice(i))
      if (!m) fail('结束标签有误')
      if (top().tag !== m[1]) fail(`</${m[1]}> 和 <${top().tag}>（第 ${top().line ?? '?'} 行）对不上`)
      stack.pop()
      i += m[0].length
      continue
    }
    if (src[i] === '<' && /[A-Za-z]/.test(src[i + 1] ?? '')) {
      const start = i
      const name = /^<([\w-]+)/.exec(src.slice(i))[1]
      i += name.length + 1
      const node = { tag: name, attrs: [], children: [], line: line(start) }
      let selfClose = false
      for (;;) {
        while (/\s/.test(src[i] ?? '')) i++
        if (i >= src.length) fail(`<${name}> 没有结束`, start)
        if (src.startsWith('/>', i)) { selfClose = true; i += 2; break }
        if (src[i] === '>') { i++; break }
        const m = /^[^\s=/>]+/.exec(src.slice(i))
        if (!m) fail(`<${name}> 的属性写法有误`)
        const an = m[0]
        i += an.length
        while (/\s/.test(src[i] ?? '')) i++
        let value = null
        if (src[i] === '=') {
          i++
          while (/\s/.test(src[i] ?? '')) i++
          const q = src[i]
          if (q !== '"' && q !== "'") fail(`属性 ${an} 的值需要加引号`)
          let j = i + 1
          while (j < src.length && src[j] !== q) {
            if (src.startsWith('{{', j)) {
              // 花括号里可以出现另一种引号；同种引号会提前结束属性，和微信一致。
              const close = src.indexOf(q, j)
              const e = src.indexOf('}}', j)
              if (e < 0 || (close >= 0 && close < e)) { j = close < 0 ? src.length : close; break }
              j = e + 2
            } else j++
          }
          if (j >= src.length) fail(`属性 ${an} 的引号没有结束`)
          value = src.slice(i + 1, j)
          i = j + 1
        }
        node.attrs.push([an, value])
      }
      top().children.push(node)
      if (name === 'wxs' && !selfClose) {
        const e = src.indexOf('</wxs>', i)
        if (e < 0) fail('<wxs> 没有结束')
        node.code = src.slice(i, e)
        i = e + 6
      } else if (!selfClose) stack.push(node)
      continue
    }
    let j = i
    while (j < src.length) {
      if (src.startsWith('{{', j)) {
        const e = findMustacheEnd(src, j + 2)
        if (e < 0) fail('{{ 没有对应的 }}', j)
        j = e + 2
      } else if (src[j] === '<' && /[A-Za-z/!]/.test(src[j + 1] ?? '')) break
      else j++
    }
    if (j === i) j++
    const text = src.slice(i, j)
    if (text.trim()) top().children.push({ text })
    i = j
  }
  if (stack.length > 1) fail(`<${top().tag}>（第 ${top().line} 行）没有结束标签`)
  return root.children
}

const EVENT = /^(capture-bind|capture-catch|mut-bind|bind|catch):?(.+)$/
let nodeSeq = 0

function compileNode(raw, file, inText) {
  if (raw.text !== undefined) {
    // <text> 里手写的 \n 会换行，其余容器里首尾空白不影响显示。
    const t = inText ? raw.text.replace(/\\n/g, '\n') : raw.text
    return { id: ++nodeSeq, text: compileText(t) }
  }
  const node = { id: ++nodeSeq, tag: raw.tag, attrs: [], events: [], line: raw.line, file }
  try {
    for (const [name, value] of raw.attrs) {
      const val = value === null ? { fixed: true, get: () => true, src: '' } : null
      const compile = (o) => val ?? compileText(value, o)
      if (name.startsWith('wx:')) {
        const k = name.slice(3)
        if (k === 'if') node.if = compile()
        else if (k === 'elif') node.elif = compile()
        else if (k === 'else') node.else = true
        else if (k === 'for' || k === 'for-items') node.for = compile()
        else if (k === 'for-item') node.forItem = value
        else if (k === 'for-index') node.forIndex = value
        else if (k === 'key') node.key = value
        else throw new Error(`不认识 ${name}`)
        continue
      }
      const ev = EVENT.exec(name)
      if (ev && !['bindingx'].includes(name)) {
        node.events.push({ type: ev[2], capture: ev[1].startsWith('capture'), mode: ev[1].endsWith('catch') ? 'catch' : ev[1] === 'mut-bind' ? 'mut' : 'bind', val: compile() })
        continue
      }
      if (name.startsWith('model:')) {
        const path = /^\s*\{\{\s*([\w$]+)\s*\}\}\s*$/.exec(value ?? '')?.[1]
        if (!path) throw new Error(`${name} 只能绑定一个顶层字段`)
        node.attrs.push({ name: name.slice(6), val: compile() })
        node.model = { ...node.model, [name.slice(6)]: path }
        continue
      }
      node.attrs.push({ name, val: compile({ asObject: raw.tag === 'template' && name === 'data' }) })
    }
  } catch (e) {
    throw new Error(`[wxml] ${file}:${raw.line} <${raw.tag}> ${e.message}`)
  }
  // 不是单纯取某个字段的绑定，更新时需要按内容比较。
  const literal = node.attrs.filter((a) => !a.val.fixed && !/^\{\{\s*[\w$][\w$.[\]]*\s*\}\}$/.test(a.val.src)).map((a) => a.name)
  if (literal.length) node.literal = new Set(literal)
  node.children = compileChildren(raw.children, file, inText || raw.tag === 'text')
  return node
}

const compileChildren = (list, file, inText = false) => list.map((n) => compileNode(n, file, inText))

function attrOf(raw, name) {
  return raw.attrs.find(([n]) => n === name)?.[1]
}

function dirOf(file) {
  return file.replace(/[^/]*$/, '')
}

export function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1)
  const out = dirOf(base).split('/').filter(Boolean)
  for (const seg of target.split('/')) {
    if (seg === '..') out.pop()
    else if (seg && seg !== '.') out.push(seg)
  }
  return out.join('/')
}

const wxsCache = new Map()
async function loadWxs(file, code, fetchText) {
  // wxs 只允许同步 require，先把依赖读进来再执行。
  const src = code ?? await fetchText(file)
  const deps = {}
  for (const m of src.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const f = resolvePath(file, m[1])
    if (!wxsCache.has(f)) wxsCache.set(f, await loadWxs(f, undefined, fetchText))
    deps[m[1]] = wxsCache.get(f)
  }
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'getRegExp', 'getDate', src)(
    module, module.exports, (p) => deps[p], (a, b) => new RegExp(a, b), (...a) => new Date(...a),
  )
  return module.exports
}

/** 读取一个 wxml 及其 import/include，返回 { nodes, templates, wxs }。 */
export async function loadWxml(file, fetchText, seen = []) {
  if (seen.includes(file)) throw new Error(`[wxml] 循环引用：${[...seen, file].join(' → ')}`)
  const raw = parse(await fetchText(file), file)
  const out = { nodes: [], templates: {}, wxs: {} }
  const own = {}

  async function walk(list) {
    const res = []
    for (const n of list) {
      if (n.text !== undefined) { res.push(n); continue }
      if (n.tag === 'import') {
        const f = withExt(resolvePath(file, attrOf(n, 'src') ?? ''))
        Object.assign(out.templates, (await loadWxml(f, fetchText, [...seen, file])).ownTemplates)
      } else if (n.tag === 'include') {
        const f = withExt(resolvePath(file, attrOf(n, 'src') ?? ''))
        const inc = await loadWxml(f, fetchText, [...seen, file])
        res.push({ compiled: inc.nodes })
      } else if (n.tag === 'wxs') {
        const src = attrOf(n, 'src')
        out.wxs[attrOf(n, 'module')] = await loadWxs(src ? resolvePath(file, src) : file, src ? undefined : n.code, fetchText)
      } else if (n.tag === 'template' && attrOf(n, 'name') !== undefined) {
        own[attrOf(n, 'name')] = await walk(n.children)
      } else {
        n.children = await walk(n.children)
        res.push(n)
      }
    }
    return res
  }
  const compile = (list) => list.flatMap((n) => {
    if (n.compiled) return n.compiled
    if (n.text !== undefined) return [compileNode(n, file, false)]
    const kids = n.children
    const node = compileNode({ ...n, children: [] }, file, false)
    node.children = n.tag === 'text' ? compileChildren(kids, file, true) : compile(kids)
    return [node]
  })
  out.nodes = compile(await walk(raw))
  out.ownTemplates = {}
  for (const [name, list] of Object.entries(own)) out.ownTemplates[name] = { nodes: compile(list), file: out }
  out.templates = { ...out.templates, ...out.ownTemplates }
  return out
}

const withExt = (f) => (f.endsWith('.wxml') ? f : `${f}.wxml`)

const badKeys = new Set()

/** 渲染成虚拟节点数组。同一父节点下 key 唯一，diff 时只按 key 对应。 */
export function renderNodes(doc, data) {
  const scope = new Scope(data, null, doc.wxs)
  const out = []
  renderList(doc.nodes, scope, out, '', doc)
  return out
}

function renderList(nodes, scope, out, prefix, doc) {
  let chain = null
  for (const node of nodes) {
    if (node.text) {
      const v = node.text.get(scope)
      out.push({ text: v === undefined ? '' : typeof v === 'object' && v !== null && !Array.isArray(v) ? '[object Object]' : String(v), key: prefix + node.id })
      continue
    }
    if (node.elif || node.else) {
      if (chain === null) {
        console.error(`[wxml] ${node.file}:${node.line} wx:${node.elif ? 'elif' : 'else'} 前面没有相邻的 wx:if`)
        continue
      }
      if (chain) continue
      if (node.elif && !node.elif.get(scope)) continue
      chain = true
      renderFor(node, scope, out, prefix, doc)
      continue
    }
    if (node.if && !node.for) {
      chain = Boolean(node.if.get(scope))
      if (!chain) continue
    } else chain = null
    renderFor(node, scope, out, prefix, doc)
  }
}

function renderFor(node, scope, out, prefix, doc) {
  if (!node.for) { renderNode(node, scope, out, prefix, doc); return }
  let list = node.for.get(scope)
  let entries
  if (typeof list === 'number') entries = Array.from({ length: list }, (_, i) => [i, i])
  else if (typeof list === 'string') entries = [...list].map((c, i) => [i, c])
  else if (Array.isArray(list)) entries = list.map((v, i) => [i, v])
  else entries = Object.entries(list ?? {})
  const seen = new Set()
  entries.forEach(([index, item], n) => {
    const s = new Scope({ [node.forItem ?? 'item']: item, [node.forIndex ?? 'index']: index }, scope)
    if (node.if && !node.if.get(s)) return
    let k = node.key === '*this' ? item : node.key ? item?.[node.key] : undefined
    if (k === undefined || k === null || typeof k === 'object') k = `#${n}`
    if (seen.has(k)) {
      const id = `${node.file}:${node.line}`
      if (!badKeys.has(id)) { badKeys.add(id); console.warn(`[wxml] ${id} wx:key 出现重复值 "${k}"`) }
      k = `#${n}-dup`
    }
    seen.add(k)
    renderNode(node, s, out, `${prefix}${k}/`, doc)
  })
}

function renderNode(node, scope, out, prefix, doc) {
  const key = prefix + node.id
  if (node.tag === 'block') { renderList(node.children, scope, out, `${key}/`, doc); return }
  const attrs = {}
  for (const a of node.attrs) attrs[a.name] = a.val.get(scope)
  if (node.tag === 'template') {
    const tpl = doc.templates[attrs.is]
    if (!tpl) { console.error(`[wxml] ${node.file}:${node.line} 找不到 template "${attrs.is}"`); return }
    // template 有自己的作用域，只能看到 data 传进来的值。
    renderList(tpl.nodes, new Scope(attrs.data ?? {}, null, tpl.file.wxs), out, `${key}@${attrs.is}/`, tpl.file)
    return
  }
  const children = []
  renderList(node.children, scope, children, '', doc)
  out.push({
    tag: node.tag,
    key,
    attrs,
    events: node.events.length ? node.events.map((e) => ({ type: e.type, capture: e.capture, mode: e.mode, handler: e.val.get(scope) })) : null,
    model: node.model,
    children,
    where: node,
  })
}
