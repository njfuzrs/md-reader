import type MarkdownIt from 'markdown-it'
import {
  isGraphvizCodeBlock,
  isMermaidCodeBlock,
  renderGraphvizPlaceholder,
  renderMermaidPlaceholder,
} from '@/core/diagram'

export default function DiagramBlockPlugin(md: MarkdownIt) {
  const fallbackFence = md.renderer.rules.fence?.bind(md.renderer.rules)

  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const info = token.info.trim()
    const code = token.content.trim()

    if (isGraphvizCodeBlock(info, code)) {
      return renderGraphvizPlaceholder(code)
    }

    if (isMermaidCodeBlock(info)) {
      return renderMermaidPlaceholder(code)
    }

    if (fallbackFence) {
      return fallbackFence(tokens, idx, options, env, self)
    }

    return self.renderToken(tokens, idx, options)
  }
}
