import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'

const loadDiagram = () => import('../src/core/diagram.ts')

test('detects mermaid fences case-insensitively', async () => {
  const { isMermaidCodeBlock } = await loadDiagram()

  assert.equal(isMermaidCodeBlock('mermaid'), true)
  assert.equal(isMermaidCodeBlock(' Mermaid '), true)
  assert.equal(isMermaidCodeBlock('js'), false)
  assert.equal(isMermaidCodeBlock(''), false)
})

test('encodes mermaid placeholders safely', async () => {
  const { decodeDiagramSource, renderMermaidPlaceholder } = await loadDiagram()
  const code = 'flowchart LR\n  A[计划查什么、命令怎么写<br/>换行] --> B[结束]'

  const html = renderMermaidPlaceholder(code)
  const sourceMatch = html.match(/data-mermaid-source="([^"]+)"/)

  assert.ok(sourceMatch, 'expected mermaid source data attribute')
  assert.equal(decodeDiagramSource(sourceMatch[1]), code)
  assert.match(html, /data-mermaid-status="pending"/)
  assert.match(html, /md-reader__mermaid-content/)
  assert.match(html, /&lt;br\/&gt;/, 'source code must be HTML-escaped')
})

test('mermaid leaves non-diagram fences to the default renderer', async () => {
  const { isMermaidCodeBlock, renderMermaidPlaceholder } = await loadDiagram()
  const md = new MarkdownIt()
  const fallbackFence = md.renderer.rules.fence?.bind(md.renderer.rules)

  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const info = token.info.trim()
    const code = token.content.trim()

    if (isMermaidCodeBlock(info)) {
      return renderMermaidPlaceholder(code)
    }

    return fallbackFence
      ? fallbackFence(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options)
  }

  const mermaidHtml = md.render('```mermaid\nflowchart LR\n  A --> B\n```')
  const codeHtml = md.render('```js\nconst a = 1\n```')

  assert.match(mermaidHtml, /md-reader__mermaid/)
  assert.doesNotMatch(codeHtml, /md-reader__mermaid/)
  assert.match(codeHtml, /language-js/)
})
