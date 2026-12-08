import throttle from 'lodash.throttle'
import Event from '@/core/event'
import storage from '@/core/storage'
import Ele, { svg } from '@/core/ele'
import { initPlugins } from '@/plugins'
import lifecycle from '@/core/lifecycle'
import className from '@/config/class-name'
import type { Theme } from '@/config/page-themes'
import { getDefaultData, type Data } from '@/core/data'
import { mdRender, type MdOptions } from '@/core/markdown'
import {
  getHeads,
  getRawContainer,
  setTheme,
  CONTENT_TYPES,
  darkMediaQuery,
  getMediaQueryTheme,
  toTheme,
  BODY,
} from '@/shared'
import codeIcon from '@/images/icon_code.svg'
import sideIcon from '@/images/icon_side.svg'
import goTopIcon from '@/images/icon_go_top.svg'
import i18n from '@/config/i18n'
import {
  canBrowseFolder,
  getDirName,
  getDirUrl,
  getParentDirUrl,
  normalizeUrl,
  parseDirIndex,
  pickTreeEntries,
  type DirEntry,
} from '@/core/folder-tree'
import '@/style/index.less'

function main(data: Data) {
  const configData = getDefaultData(data)
  const localize = i18n(configData.language)
  const actions = {
    reload() {
      window.location.reload()
    },
    updateMdPlugins() {
      reloading = true
      if (mdRaw) {
        contentRender(mdRaw)
        renderSide()
      } else {
        window.location.reload()
      }
      reloading = false
    },
    updatePageTheme(theme: Theme, prevTheme: Theme) {
      setTheme(theme)
      renderContentByTheme(theme, prevTheme)
    },
    toggleRefresh(value) {
      clearTimeout(pollingTimer)
      value && polling()
    },
    toggleCentered(value) {
      mdContent.classList.toggle('centered', value)
    },
    toggleSide() {
      onToggleSide()
    },
    updateFolderTree() {
      // 目录树是否挂载取决于首次渲染时的配置，直接重载最可靠
      window.location.reload()
    },
  }
  chrome.runtime.onMessage.addListener(({ action, data: { key, value } }) => {
    const oldValue = configData[key]
    configData[key] = value
    actions[action]?.(value, oldValue)
  })

  if (!configData.enable || !CONTENT_TYPES.includes(document.contentType)) {
    return
  }

  let pollingTimer: number = null
  let reloading: boolean = false
  let mdRaw: string = null
  let isSideHover: boolean = false
  let globalEvent: Event = new Event()

  initPlugins({ event: globalEvent })

  /* init md page */
  setTheme(configData.pageTheme)
  document.body.classList.toggle(
    className.SIDE_COLLAPSED,
    configData.hiddenSide,
  )

  const rawContainer = getRawContainer()
  lifecycle.init(rawContainer)
  mdRaw = rawContainer?.textContent

  /* render content */
  const mdContent = new Ele<HTMLElement>('article', {
    className: `${className.MD_CONTENT} ${
      configData.centered ? 'centered' : ''
    }`,
  })

  const mdRenderer =
    (target: HTMLElement | Ele) =>
    (code: string = '', options?: MdOptions) => {
      target.innerHTML = mdRender(code, {
        theme: toTheme(configData.pageTheme),
        plugins: configData.mdPlugins,
        ...options,
      })
      const ele = target instanceof Ele ? target.ele : target
      document.title = ele.querySelector('h1')?.textContent.trim() ?? ''
      globalEvent.emit(
        'contentRendered',
        target instanceof Ele ? target.ele : target,
      )
    }
  const contentRender = mdRenderer(mdContent)
  contentRender(mdRaw)

  mdContent.on(
    'click',
    async e => {
      globalEvent.emit('click', e.target)
    },
    true,
  )

  const mdBody = new Ele<HTMLElement>(
    'main',
    { className: className.MD_BODY },
    mdContent,
  )

  /* render side */
  const mdSide = new Ele<HTMLElement>('ul', { className: className.MD_SIDE })
  let idCache: { [content: string]: number } = Object.create(null)
  let headElements: HTMLElement[] = []
  let sideLiElements: HTMLElement[] = []
  let df: Ele<DocumentFragment> = null
  let targetIndex: number = null
  mdSide.on('mouseenter', () => {
    isSideHover = true
  })
  mdSide.on('mouseleave', () => {
    isSideHover = false
  })

  renderSide()
  document.addEventListener('scroll', throttle(onScroll, 100))

  /* render side panel: folder tree (left) + outline (right) on local pages */
  const browserable = canBrowseFolder()
  let folderPanel: Ele<HTMLElement> = null
  let folderRootDir = ''
  const sideWrap = new Ele<HTMLElement>('div', {
    className: className.SIDE_WRAP,
  })

  if (browserable && configData.folderTree) {
    // 两栏并排：文件夹树在左，文档大纲在右，侧边栏整体加宽
    BODY.classList.add(className.TWO_COL)
    folderRootDir = getDirUrl(location.href)
    folderPanel = new Ele<HTMLElement>('div', { className: className.FOLDER })
    sideWrap.append(folderPanel)
    renderFolderPanel()
  }
  /* 大纲栏：标题固定，列表独立滚动，与左侧文件夹栏对齐 */
  const outlinePanel = new Ele<HTMLElement>('div', {
    className: className.OUTLINE,
  })
  const outlineHead = new Ele<HTMLElement>('div', {
    className: className.OUTLINE_HEAD,
  })
  const outlineTitle = new Ele<HTMLElement>('span', {
    className: className.OUTLINE_TITLE,
  })
  outlineTitle.textContent = localize('label_outline')
  outlineHead.append(outlineTitle)
  outlinePanel.append([outlineHead, mdSide])
  sideWrap.append(outlinePanel)

  /* render raw toggle button */
  const rawToggleBtn = new Ele<HTMLElement>(
    'button',
    {
      className: [className.MD_BUTTON, className.CODE_TOGGLE_BTN],
      title: 'Toggle raw',
    },
    svg(codeIcon),
  )
  rawToggleBtn.on('click', () => {
    lifecycle.toggleRaw([mdBody, sideWrap])
  })

  /* render side expand button */
  const sideExpandBtn = new Ele<HTMLElement>(
    'button',
    {
      className: [className.MD_BUTTON, className.SIDE_EXPAND_BTN],
      title: 'Expand side',
    },
    svg(sideIcon),
  )
  sideExpandBtn.on('click', () => {
    chrome.runtime.sendMessage({
      action: 'storage',
      data: {
        key: 'hiddenSide',
        value: !configData.hiddenSide,
      },
    })
  })
  function onToggleSide() {
    if (window.innerWidth <= 960) {
      const value = document.body.classList.toggle(className.SIDE_EXPANDED)
      mdBody.off('click', foldSide, true)
      window.removeEventListener('resize', foldSide)
      document.removeEventListener('keydown', foldSide)
      if (value) {
        setTimeout(() => {
          mdBody.on('click', foldSide, { capture: true, once: true })
          window.addEventListener('resize', foldSide, { once: true })
          document.addEventListener('keydown', foldSide, { once: true })
        }, 0)
      }
    } else {
      configData.hiddenSide = document.body.classList.toggle(
        className.SIDE_COLLAPSED,
      )
    }
  }
  function foldSide(e: UIEvent) {
    if (e.type === 'keydown' && (e as KeyboardEvent).code !== 'Escape') {
      return
    }
    document.body.classList.remove(className.SIDE_EXPANDED)
    mdBody.off('click', foldSide, true)
    window.removeEventListener('resize', foldSide)
    document.removeEventListener('keydown', foldSide)
    e.stopPropagation()
    e.preventDefault()
    return false
  }
  /* render go top button */
  const goTopBtn = new Ele<HTMLElement>(
    'button',
    {
      className: [className.MD_BUTTON, className.GO_TOP_BTN],
      title: 'Go top',
    },
    svg(goTopIcon),
  )
  goTopBtn.hide()
  goTopBtn.on('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }))

  const buttonWrap = new Ele<HTMLElement>(
    'div',
    { className: className.BUTTON_WRAP_ELE },
    [sideExpandBtn, rawToggleBtn, goTopBtn],
  )

  /* mount elements */
  const mountNodes = [buttonWrap, mdBody, sideWrap]
  lifecycle.mount(mountNodes)
  updateAnchorPosition()

  darkMediaQuery.addEventListener('change', (e: MediaQueryListEvent) => {
    if (configData.pageTheme === 'auto') {
      renderContentByTheme(
        e.matches ? 'light' : 'dark',
        e.matches ? 'dark' : 'light',
      )
    }
  })

  /* auto refresh */
  if (configData.refresh) {
    polling()
  }

  function polling() {
    void (function watch() {
      clearTimeout(pollingTimer)
      chrome.runtime.sendMessage({ action: 'fetch' }, res => {
        if (res !== undefined) {
          if (mdRaw === undefined || mdRaw === null) {
            if (res) {
              window.location.reload()
              return
            }
          } else if (mdRaw !== res) {
            mdRaw = res
            contentRender(res)
            renderSide()
            /* update raw content */
            setTimeout(() => {
              rawContainer.textContent = res
            }, 0)
          }
        }
        pollingTimer = setTimeout(watch, 500)
      })
    })()
  }

  function renderSide() {
    idCache = Object.create(null)
    headElements = getHeads(mdContent)
    df = new Ele<DocumentFragment>('#document-fragment')
    sideLiElements = headElements.reduce(handleHeadItem, [])
    mdSide.innerHTML = null
    mdSide.append(df)
    setTimeout(onScroll, 0)
  }

  function handleHeadItem(
    eleList: HTMLElement[],
    head: HTMLElement,
  ): HTMLElement[] {
    const content = String(head.textContent).trim()
    const encodeContent = getDecodeContent(content)

    head.setAttribute('id', encodeContent)

    const headAnchor = new Ele<HTMLElement>('a', {
      className: className.HEAD_ANCHOR,
      href: `#${encodeContent}`,
    })
    headAnchor.textContent = '#'
    head.insertBefore(headAnchor.ele, head.firstChild)

    const link = new Ele<HTMLElement>('a', {
      title: content,
      href: `#${encodeContent}`,
    })
    link.textContent = content
    const li = new Ele<HTMLElement>('li', {
      className: `${className.MD_SIDE}-${head.tagName.toLowerCase()}`,
    })
    eleList.push(li.ele)
    li.append(link)
    df.append(li.ele)

    return eleList
  }

  function getDecodeContent(content: string): string {
    return (function unique(key: string): string {
      if (key in idCache) {
        return unique(`${key}-${idCache[key]++}`)
      } else {
        idCache[key] = 1
        return key
      }
    })(encodeURIComponent(content.toLowerCase().replace(/\s+/g, '-')))
  }

  function onScroll() {
    const documentScrollTop = document.documentElement.scrollTop
    goTopBtn.toggle(documentScrollTop >= 640)

    headElements.some((_, index) => {
      let sectionHeight = -20
      const item = headElements[index + 1]
      if (item) {
        sectionHeight += item.offsetTop
      }

      const hit = sectionHeight <= 0 || sectionHeight > documentScrollTop

      if (hit && (targetIndex !== index || reloading)) {
        let target = sideLiElements[targetIndex]
        target && target.classList.remove(className.MD_SIDE_ACTIVE)

        target = sideLiElements[(targetIndex = index)]
        if (target) {
          target.classList.add(className.MD_SIDE_ACTIVE)
          if (!isSideHover && target.scrollIntoView) {
            target.scrollIntoView({ block: 'nearest' })
          }
        }
      }
      return hit
    })
  }

  function renderContentByTheme(theme: Theme, prevTheme: Theme) {
    if (configData.mdPlugins.includes('Mermaid')) {
      if (theme === 'auto' || prevTheme === 'auto') {
        const themeScheme = getMediaQueryTheme()
        if (theme !== themeScheme && prevTheme !== themeScheme) {
          contentRender(mdRaw)
          renderSide()
        }
      } else {
        contentRender(mdRaw)
        renderSide()
      }
    }
  }

  function updateAnchorPosition() {
    if (window.location.hash) {
      setTimeout(() => {
        const hash = window.location.hash.slice(1)
        const target = headElements.find(head => {
          return head.getAttribute('id') === hash
        })
        if (target) {
          const top = target.offsetTop
          top && window.scrollTo(0, top)
        }
      })
    }
  }

  /* ---------- folder tree ---------- */

  function renderFolderPanel() {
    if (!folderPanel) return
    folderPanel.innerHTML = ''

    const head = new Ele<HTMLElement>('div', {
      className: className.FOLDER_HEAD,
    })
    const upBtn = new Ele<HTMLElement>('button', {
      className: className.FOLDER_UP,
      title: localize('folder_up'),
    })
    upBtn.textContent = '↑'
    upBtn.on('click', () => {
      const parent = getParentDirUrl(folderRootDir)
      if (parent) {
        folderRootDir = parent
        renderFolderPanel()
      }
    })
    const rootName = new Ele<HTMLElement>('span', {
      className: className.FOLDER_ROOT,
    })
    rootName.textContent = getDirName(folderRootDir)
    rootName.ele.title = folderRootDir
    head.append([upBtn, rootName])

    const listWrap = new Ele<HTMLElement>('div', {
      className: className.FOLDER_LIST,
    })
    const loading = new Ele<HTMLElement>('div', {
      className: className.FOLDER_LOADING,
    })
    loading.textContent = localize('folder_loading')

    folderPanel.append([head, listWrap])
    listWrap.append(loading)

    loadDir(folderRootDir).then(entries => {
      loading.remove()
      const treeEntries = pickTreeEntries(entries)
      if (!treeEntries.length) {
        const empty = new Ele<HTMLElement>('div', {
          className: className.FOLDER_EMPTY,
        })
        empty.textContent = localize('folder_empty')
        listWrap.append(empty)
        return
      }
      const list = new Ele<HTMLElement>('ul')
      renderDirEntries(treeEntries, list)
      listWrap.append(list)
    })
  }

  function renderDirEntries(entries: DirEntry[], list: Ele<HTMLElement>) {
    const currentUrl = normalizeUrl(location.href)
    entries.forEach(entry => {
      const li = new Ele<HTMLElement>('li', {
        className: entry.isDir
          ? [className.FOLDER_LI, className.FOLDER_LI_DIR]
          : className.FOLDER_LI,
      })
      const label = new Ele<HTMLElement>(entry.isDir ? 'button' : 'a', {
        className: className.FOLDER_LABEL,
      })
      label.textContent = entry.name
      label.ele.title = entry.name

      if (entry.isDir) {
        const childList = new Ele<HTMLElement>('ul')
        li.append([label, childList])
        label.on('click', () => {
          const expanded = li.classList.toggle(className.FOLDER_LI_EXPANDED)
          if (!expanded || li.ele.dataset.loaded) return
          li.ele.dataset.loaded = '1'
          loadDir(entry.url).then(children => {
            renderDirEntries(pickTreeEntries(children), childList)
          })
        })
      } else {
        ;(label.ele as HTMLAnchorElement).href = entry.url
        if (normalizeUrl(entry.url) === currentUrl) {
          li.classList.add(className.FOLDER_LI_ACTIVE)
        }
        li.append(label)
      }

      list.append(li)
    })
  }

  function loadDir(dirUrl: string): Promise<DirEntry[]> {
    return new Promise(resolve => {
      chrome.runtime.sendMessage(
        { action: 'listDir', data: { url: dirUrl } },
        (res?: { ok?: boolean; html?: string }) => {
          // 读不到（权限未开 / 无目录索引）时按空目录处理，不打扰阅读
          void chrome.runtime.lastError
          if (!res?.ok || !res.html) {
            resolve([])
            return
          }
          resolve(parseDirIndex(res.html, dirUrl))
        },
      )
    })
  }
}

storage.get().then(main)
