import throttle from 'lodash.throttle'
import className from '@/config/class-name'

// The theme makes tables block-level so they can scroll by themselves, but a
// block table can never be made to fill its container: a short table stays
// narrower than the text column. Wrapping every table restores table layout,
// so all tables share the column's edges, and gives overflow its own scroll box.
function wrapTables(content: HTMLElement) {
  content.querySelectorAll('table').forEach(table => {
    const parent = table.parentElement
    if (!parent || parent.classList.contains(className.TABLE_WRAP)) return
    const wrap = document.createElement('div')
    wrap.className = className.TABLE_WRAP
    parent.insertBefore(wrap, table)
    wrap.appendChild(table)
  })
}

// Shrinks the columns of a table that overflows its box: each cell's minimum
// width becomes the smaller of the theme's 10rem and the column's one-line
// width, so short columns stop padding out to 10rem. Tables that fit keep
// the theme's layout.
function fitTables(content: HTMLElement) {
  content.querySelectorAll('table').forEach(table => {
    const cells = Array.from(table.querySelectorAll('td, th')) as HTMLElement[]
    cells.forEach(cell => (cell.style.minWidth = ''))
    // A table wider than its wrapper is what "overflows" now: the table spans
    // the wrapper and only grows past it when its columns cannot shrink more.
    const box = table.parentElement
    if (!box || table.offsetWidth <= box.clientWidth) return
    const rows = Array.from(table.rows)
    cells.forEach(cell => (cell.style.minWidth = '0'))
    table.style.whiteSpace = 'nowrap'
    const widths = rows.map(row =>
      Array.from(row.cells).map(cell => cell.getBoundingClientRect().width),
    )
    table.style.whiteSpace = ''
    rows.forEach(row =>
      Array.from(row.cells).forEach((cell, i) => {
        const natural = Math.max(...widths.map(w => w[i] ?? 0))
        cell.style.minWidth = `min(10rem, ${Math.ceil(natural)}px)`
      }),
    )
  })
}

export default function TableColumnsPlugin({ event }) {
  let content: HTMLElement
  event.on('contentRendered', (rendered: HTMLElement) => {
    content = rendered
    wrapTables(content)
    // The content is attached to the document and laid out after this event.
    requestAnimationFrame(() => fitTables(content))
  })
  window.addEventListener(
    'resize',
    throttle(() => content && fitTables(content), 100),
  )
}
