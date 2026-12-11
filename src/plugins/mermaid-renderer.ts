import {
  decodeDiagramSource,
  MERMAID_CLASS,
  MERMAID_CONTENT_CLASS,
  MERMAID_ERROR_CLASS,
  MERMAID_SOURCE_ATTR,
  MERMAID_STATUS_ATTR,
} from '@/core/diagram'
import { rootThemePrefix } from '@/config/page-themes'
import { HTML, getMediaQueryTheme } from '@/shared'

interface MermaidAPI {
  initialize(options: Record<string, unknown>): void
  render(
    id: string,
    text: string,
  ): Promise<string | { svg: string }> | string | { svg: string }
}

declare global {
  // Set by js/vendor/mermaid.min.js, loaded before the content bundle.
  var mermaid: MermaidAPI | undefined
}

let configuredTheme: 'dark' | 'default' | null = null
let diagramId = 0

function currentTheme(): 'dark' | 'default' {
  const stored = HTML.dataset[rootThemePrefix]
  const theme =
    stored === 'dark' || stored === 'light' ? stored : getMediaQueryTheme()
  return theme === 'dark' ? 'dark' : 'default'
}

function ensureMermaid(mermaid: MermaidAPI) {
  const theme = currentTheme()
  if (configuredTheme === theme) {
    return
  }
  mermaid.initialize({
    startOnLoad: false,
    theme,
    securityLevel: 'strict',
  })
  configuredTheme = theme
}

function createErrorElement(message: string) {
  const error = document.createElement('div')
  error.className = MERMAID_ERROR_CLASS
  error.textContent = message
  return error
}

async function renderMermaidElement(element: HTMLElement) {
  const status = element.getAttribute(MERMAID_STATUS_ATTR)
  if (status === 'rendering' || status === 'ready') {
    return
  }

  const source = element.getAttribute(MERMAID_SOURCE_ATTR)
  if (!source) {
    return
  }

  const code = decodeDiagramSource(source)
  const codeElement = element.querySelector(`.${MERMAID_CONTENT_CLASS}`)
  element.querySelector(`.${MERMAID_ERROR_CLASS}`)?.remove()

  element.setAttribute(MERMAID_STATUS_ATTR, 'rendering')

  try {
    const mermaid = globalThis.mermaid
    if (!mermaid) {
      throw new Error('Mermaid runtime is not loaded')
    }
    ensureMermaid(mermaid)
    const result = await mermaid.render(
      `md-reader-mermaid-${++diagramId}`,
      code,
    )
    const svg = typeof result === 'string' ? result : result.svg
    const holder = document.createElement('div')
    holder.innerHTML = svg
    const svgElement = holder.firstElementChild
    if (!svgElement) {
      throw new Error('Mermaid returned no SVG')
    }
    svgElement.classList.add(`${MERMAID_CLASS}-svg`)
    codeElement?.replaceWith(svgElement)
    element.setAttribute(MERMAID_STATUS_ATTR, 'ready')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!element.querySelector(`.${MERMAID_ERROR_CLASS}`)) {
      element.appendChild(createErrorElement(message))
    }
    element.setAttribute(MERMAID_STATUS_ATTR, 'error')
  }
}

export async function renderMermaid(container: ParentNode = document) {
  const elements = Array.from(
    container.querySelectorAll<HTMLElement>(`.${MERMAID_CLASS}`),
  )
  // Mermaid keeps renderer state per module, so render one diagram at a time.
  for (const element of elements) {
    await renderMermaidElement(element)
  }
}

export default function MermaidRendererPlugin({ event }) {
  event.on('contentRendered', (container: HTMLElement) => {
    void renderMermaid(container)
  })
}
