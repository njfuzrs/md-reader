/**
 * 本地文件夹目录树的数据层。
 *
 * 背景与约束（实测结论，改动前请先读）：
 * 1. content script 运行在 file:// 页面上时，页面 origin 是 opaque，fetch/XHR
 *    连同一个 .md 文件都读不到，必须由 background 代取再传回来。
 * 2. Chrome 的 file:// 目录索引页不是静态 HTML 列表：静态 HTML 里只有
 *    addRow() 的函数定义，条目由后续脚本以
 *    `addRow("name","url",isdir,size,size_string,date,date_string)` 生成，
 *    且 isdir 是数字 0/1（Chrome 158 / macOS 实测）。
 * 3. background fetch 目录返回的 status 是 0 而不是 200，因此判断成功只能看
 *    能不能拿到文本内容，不能用 res.ok。
 */

export interface DirEntry {
  name: string
  /** 绝对 file:// URL */
  url: string
  isDir: boolean
}

const MD_EXT_RE = /\.(md|mdx|mkd|markdown)$/i

/** 是否为可在本扩展内预览的 markdown 文件（按 URL 判断） */
export function isMarkdownUrl(url: string): boolean {
  return MD_EXT_RE.test(getPathname(url))
}

export function isLocalFileUrl(url: string): boolean {
  return /^file:\/\//i.test(url)
}

/** 当前页面是否是可浏览文件夹的本地 markdown 页面 */
export function canBrowseFolder(url: string = location.href): boolean {
  return isLocalFileUrl(url) && isMarkdownUrl(url)
}

function getPathname(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname)
  } catch {
    return url
  }
}

/** 由文件 URL 得到所在目录 URL（保留结尾斜杠） */
export function getDirUrl(fileUrl: string): string {
  try {
    const u = new URL(fileUrl)
    const idx = u.pathname.lastIndexOf('/')
    if (idx < 0) return ''
    return `${u.protocol}//${u.host}${u.pathname.slice(0, idx + 1)}`
  } catch {
    return ''
  }
}

/** 由目录 URL 得到上一级目录 URL；已到根则返回空串 */
export function getParentDirUrl(dirUrl: string): string {
  try {
    const u = new URL(dirUrl)
    const path = u.pathname.replace(/\/$/, '')
    const idx = path.lastIndexOf('/')
    if (idx < 0) return ''
    return `${u.protocol}//${u.host}${path.slice(0, idx + 1)}`
  } catch {
    return ''
  }
}

/** 把目录 URL 和条目名拼成绝对 URL */
export function joinUrl(dirUrl: string, name: string): string {
  const base = dirUrl.replace(/\/?$/, '/')
  return base + encodeURIComponent(name).replace(/%2F/gi, '/')
}

/** 取 URL 的最后一段作为显示名 */
export function getDisplayName(url: string): string {
  const pathname = getPathname(url).replace(/\/$/, '')
  const segs = pathname.split('/').filter(Boolean)
  return segs[segs.length - 1] || pathname || '/'
}

/** 取目录 URL 的目录名，用于面板标题 */
export function getDirName(dirUrl: string): string {
  const pathname = getPathname(dirUrl)
  if (pathname === '/' || /^[a-zA-Z]:\/$/.test(pathname)) return '/'
  return getDisplayName(dirUrl)
}

/** 归一化 URL 用于比较（去掉 hash、统一解码） */
export function normalizeUrl(url: string): string {
  try {
    return decodeURIComponent(new URL(url).href.split('#')[0])
  } catch {
    return url.split('#')[0]
  }
}

/**
 * 解析 Chrome 的 file:// 目录索引页。
 * 优先解析 addRow 脚本调用，失败时退回静态 <a href> 列表。
 */
export function parseDirIndex(html: string, dirUrl: string): DirEntry[] {
  const seen = new Set<string>()
  const entries: DirEntry[] = []
  let m: RegExpExecArray | null

  // 策略 A：Chrome 目录页的 addRow("name","url",isdir,...) 调用
  const rowRe =
    /addRow\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")\s*,\s*(0|1|true|false)\s*,/g
  while ((m = rowRe.exec(html))) {
    const rawName = safeJsonString(m[1])
    const name = rawName.replace(/\/$/, '')
    if (!name || name === '.' || name === '..') continue
    if (seen.has(name)) continue
    seen.add(name)
    entries.push({
      name,
      isDir: m[3] === '1' || m[3] === 'true',
      url: joinUrl(dirUrl, name),
    })
  }

  // 策略 B：静态 HTML 目录列表
  if (!entries.length) {
    const anchorRe = /<a\s+[^>]*href="([^"]+)"/gi
    while ((m = anchorRe.exec(html))) {
      const href = m[1]
      if (!href || href === '../' || href === './' || href === '/') continue
      if (/^[/?#]/.test(href)) continue
      if (/^[a-z]+:/i.test(href)) continue
      const name = safeDecode(href.replace(/\/$/, ''))
      if (!name || seen.has(name)) continue
      seen.add(name)
      entries.push({
        name,
        isDir: href.endsWith('/'),
        url: joinUrl(dirUrl, name),
      })
    }
  }

  return sortEntries(entries)
}

/** 目录在前、文件在后，同级按名称自然排序 */
export function sortEntries(entries: DirEntry[]): DirEntry[] {
  return entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  })
}

/** 目录树只展示子目录和 markdown 文件 */
export function pickTreeEntries(entries: DirEntry[]): DirEntry[] {
  return entries.filter(entry => entry.isDir || isMarkdownUrl(entry.url))
}

/** addRow 的参数是 JS 字符串字面量，用 JSON.parse 还原转义 */
function safeJsonString(literal: string): string {
  try {
    return JSON.parse(literal)
  } catch {
    return literal.slice(1, -1)
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
