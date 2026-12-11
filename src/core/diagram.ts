const GRAPHVIZ_INFO_TOKENS: Record<string, true> = {
  digraph: true,
  dot: true,
  graphviz: true,
}
const GRAPHVIZ_SOURCE_PREFIX =
  /^(?:strict\s+)?(?:(?:di)?graph\b(?:\s+["\w.-]+)?\s*\{|(?:di)?graph\s*\{)/i

export const GRAPHVIZ_CLASS = 'md-reader__graphviz'
export const GRAPHVIZ_CONTENT_CLASS = `${GRAPHVIZ_CLASS}-content`
export const GRAPHVIZ_ERROR_CLASS = `${GRAPHVIZ_CLASS}-error`
export const GRAPHVIZ_SOURCE_ATTR = 'data-graphviz-source'
export const GRAPHVIZ_STATUS_ATTR = 'data-graphviz-status'

export const MERMAID_CLASS = 'md-reader__mermaid'
export const MERMAID_CONTENT_CLASS = `${MERMAID_CLASS}-content`
export const MERMAID_ERROR_CLASS = `${MERMAID_CLASS}-error`
export const MERMAID_SOURCE_ATTR = 'data-mermaid-source'
export const MERMAID_STATUS_ATTR = 'data-mermaid-status'

export function isGraphvizCodeBlock(
  info: string = '',
  code: string = '',
): boolean {
  const token = info.trim().toLowerCase()
  if (GRAPHVIZ_INFO_TOKENS[token]) {
    return true
  }
  if (token === 'mermaid') {
    return GRAPHVIZ_SOURCE_PREFIX.test(code.trimStart())
  }
  return false
}

export function isMermaidCodeBlock(info: string = ''): boolean {
  return info.trim().toLowerCase() === 'mermaid'
}

export function encodeDiagramSource(code: string): string {
  const utf8 = encodeURIComponent(code).replace(
    /%([0-9A-F]{2})/g,
    (_, hex: string) => String.fromCharCode(parseInt(hex, 16)),
  )
  return btoa(utf8)
}

export function decodeDiagramSource(value: string): string {
  const utf8 = atob(value)
  const encoded = Array.from(
    utf8,
    char => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`,
  ).join('')
  return decodeURIComponent(encoded)
}

export function renderGraphvizPlaceholder(code: string): string {
  const source = encodeDiagramSource(code)
  return `<pre class="${GRAPHVIZ_CLASS}" ${GRAPHVIZ_SOURCE_ATTR}="${source}" ${GRAPHVIZ_STATUS_ATTR}="pending"><code class="${GRAPHVIZ_CONTENT_CLASS}">${escapeHtml(
    code,
  )}</code></pre>`
}

export function renderMermaidPlaceholder(code: string): string {
  const source = encodeDiagramSource(code)
  return `<pre class="${MERMAID_CLASS}" ${MERMAID_SOURCE_ATTR}="${source}" ${MERMAID_STATUS_ATTR}="pending"><code class="${MERMAID_CONTENT_CLASS}">${escapeHtml(
    code,
  )}</code></pre>`
}

function escapeHtml(content: string): string {
  return String(content)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
