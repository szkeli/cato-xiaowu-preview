// 内存文件系统：下载、录音、用户目录都放这里；刷新页面后清空。
export function createFs({ Fail, asyncApi, readPackage }) {
  const USER = 'wxfile://usr'
  const files = new Map()
  const dirs = new Set([USER])
  const urls = new Map()
  let seq = 0
  const MIME = { mp4: 'video/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', m4a: 'audio/mp4', wav: 'audio/wav', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', json: 'application/json' }
  const norm = (p) => String(p).replace(/\/+$/, '')
  const bytes = (d, enc) => {
    if (typeof d !== 'string') return new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0))
    if (enc === 'base64') return Uint8Array.from(atob(d), (c) => c.charCodeAt(0))
    return new TextEncoder().encode(d)
  }
  const drop = (p) => { if (urls.has(p)) { URL.revokeObjectURL(urls.get(p)); urls.delete(p) } }
  const put = (p, d, enc) => { drop(norm(p)); files.set(norm(p), { data: bytes(d, enc), time: Date.now() }) }
  const temp = (d, ext = 'bin') => { const p = `wxfile://tmp_${Date.now().toString(36)}${++seq}.${ext}`; put(p, d); return p }
  const read = (p) => {
    const f = files.get(norm(p))
    if (f) return f.data
    if (!/^\w+:\/\//.test(p)) { const d = readPackage(p); if (d) return d }
    throw new Fail(`no such file or directory, open '${p}'`)
  }
  const parent = (p) => p.slice(0, p.lastIndexOf('/'))
  const needDir = (p) => { const d = parent(norm(p)); if (norm(p).startsWith(USER) && !dirs.has(d)) throw new Fail(`no such file or directory, open '${p}'`) }

  const ops = {
    access: ({ path }) => { if (!files.has(norm(path)) && !dirs.has(norm(path))) read(path) },
    readFile: ({ filePath, encoding, position = 0, length }) => {
      const d = read(filePath).slice(position, length === undefined ? undefined : position + length)
      if (!encoding) return { data: d.buffer }
      if (encoding === 'base64') return { data: btoa(Array.from(d, (c) => String.fromCharCode(c)).join('')) }
      if (encoding === 'hex') return { data: Array.from(d, (c) => c.toString(16).padStart(2, '0')).join('') }
      return { data: new TextDecoder().decode(d) }
    },
    writeFile: ({ filePath, data, encoding }) => { needDir(filePath); put(filePath, data, encoding) },
    appendFile: ({ filePath, data, encoding }) => { const a = read(filePath); const b = bytes(data, encoding); const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); put(filePath, c) },
    copyFile: ({ srcPath, destPath }) => { needDir(destPath); put(destPath, read(srcPath)) },
    rename: ({ oldPath, newPath }) => {
      if (dirs.has(norm(oldPath))) {
        for (const p of [...files.keys()]) if (p.startsWith(`${norm(oldPath)}/`)) { put(norm(newPath) + p.slice(norm(oldPath).length), files.get(p).data); drop(p); files.delete(p) }
        for (const d of [...dirs]) if (d === norm(oldPath) || d.startsWith(`${norm(oldPath)}/`)) { dirs.delete(d); dirs.add(norm(newPath) + d.slice(norm(oldPath).length)) }
        return
      }
      needDir(newPath)
      put(newPath, read(oldPath))
      ops.unlink({ filePath: oldPath })
    },
    unlink: ({ filePath }) => { const p = norm(filePath); if (!files.has(p)) throw new Fail(`no such file or directory ${filePath}`); drop(p); files.delete(p) },
    mkdir: ({ dirPath, recursive }) => {
      const p = norm(dirPath)
      if (dirs.has(p)) { if (recursive) return; throw new Fail(`file already exists ${dirPath}`) }
      if (!dirs.has(parent(p))) { if (!recursive) throw new Fail(`no such file or directory ${dirPath}`); ops.mkdir({ dirPath: parent(p), recursive }) }
      dirs.add(p)
    },
    rmdir: ({ dirPath, recursive }) => {
      const p = norm(dirPath)
      if (!dirs.has(p)) throw new Fail(`no such file or directory ${dirPath}`)
      const inside = [...files.keys(), ...dirs].filter((x) => x.startsWith(`${p}/`))
      if (inside.length && !recursive) throw new Fail('directory not empty')
      for (const x of inside) { drop(x); files.delete(x); dirs.delete(x) }
      dirs.delete(p)
    },
    readdir: ({ dirPath }) => {
      const p = norm(dirPath)
      if (!dirs.has(p)) throw new Fail(`no such file or directory ${dirPath}`)
      return { files: [...new Set([...files.keys(), ...dirs].filter((x) => x.startsWith(`${p}/`)).map((x) => x.slice(p.length + 1).split('/')[0]))] }
    },
    stat: ({ path }) => {
      const dir = dirs.has(norm(path))
      const size = dir ? 0 : read(path).length
      const t = Math.floor((files.get(norm(path))?.time ?? Date.now()) / 1000)
      return { stats: { mode: dir ? 16877 : 33188, size, lastAccessedTime: t, lastModifiedTime: t, isDirectory: () => dir, isFile: () => !dir } }
    },
    saveFile: ({ tempFilePath, filePath }) => { const p = filePath ?? `wxfile://store_${++seq}.${tempFilePath.split('.').pop()}`; put(p, read(tempFilePath)); ops.unlink({ filePath: tempFilePath }); return { savedFilePath: p } },
    getFileInfo: ({ filePath }) => ({ size: read(filePath).length }),
    getSavedFileList: () => ({ fileList: [...files].filter(([p]) => p.startsWith('wxfile://store_')).map(([filePath, f]) => ({ filePath, size: f.data.length, createTime: Math.floor(f.time / 1000) })) }),
    removeSavedFile: ({ filePath }) => ops.unlink({ filePath }),
    truncate: ({ filePath, length = 0 }) => put(filePath, read(filePath).slice(0, length)),
  }
  const manager = {}
  for (const [k, f] of Object.entries(ops)) manager[k] = asyncApi(k, f)
  const sync = (name, keys, out) => {
    manager[`${name}Sync`] = (...a) => {
      try { const r = ops[name](Object.fromEntries(keys.map((k, i) => [k, a[i]]))); return out ? r[out] : undefined } catch (e) { throw new Error(`${name}Sync:fail ${e.message}`) }
    }
  }
  sync('access', ['path'])
  sync('readFile', ['filePath', 'encoding', 'position', 'length'], 'data')
  sync('writeFile', ['filePath', 'data', 'encoding'])
  sync('appendFile', ['filePath', 'data', 'encoding'])
  sync('copyFile', ['srcPath', 'destPath'])
  sync('rename', ['oldPath', 'newPath'])
  sync('unlink', ['filePath'])
  sync('mkdir', ['dirPath', 'recursive'])
  sync('rmdir', ['dirPath', 'recursive'])
  sync('readdir', ['dirPath'], 'files')
  sync('stat', ['path', 'recursive'], 'stats')
  sync('saveFile', ['tempFilePath', 'filePath'], 'savedFilePath')
  sync('truncate', ['filePath', 'length'])

  return {
    USER, put, temp, read,
    has: (p) => files.has(norm(p)),
    url: (p) => {
      const k = norm(p)
      if (!urls.has(k)) urls.set(k, URL.createObjectURL(new Blob([files.get(k).data], { type: MIME[k.split('.').pop()] ?? '' })))
      return urls.get(k)
    },
    api: {
      getFileSystemManager: () => manager,
      saveFile: asyncApi('saveFile', ops.saveFile),
      getSavedFileList: asyncApi('getSavedFileList', ops.getSavedFileList),
      removeSavedFile: asyncApi('removeSavedFile', ops.removeSavedFile),
      getFileInfo: asyncApi('getFileInfo', ops.getFileInfo),
    },
  }
}
