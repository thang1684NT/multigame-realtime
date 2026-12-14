/* Static mockup interactions: navigation, command palette, tabs, drawer and selection. */
;(function () {
  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const body = document.body
  let toastTimer

  function toast(message) {
    let el = $('.toast')
    if (!el) {
      el = document.createElement('div')
      el.className = 'toast'
      el.setAttribute('role', 'status')
      el.innerHTML = '<span data-icon="sparkles"></span><span class="toast-copy"></span>'
      body.appendChild(el)
      if (window.renderIcons) window.renderIcons(el)
    }
    $('.toast-copy', el).textContent = message
    el.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), 3400)
  }

  /* ------------------------------------------------------------- sidebar --- */
  const sidebar = $('.sidebar')
  const mobileScrim = $('.mobile-scrim')
  function closeSidebar() {
    sidebar?.classList.remove('open')
    mobileScrim?.classList.remove('open')
  }
  $$('[data-menu-open]').forEach((button) =>
    button.addEventListener('click', () => {
      sidebar?.classList.add('open')
      mobileScrim?.classList.add('open')
    })
  )
  $$('[data-menu-close]').forEach((el) => el.addEventListener('click', closeSidebar))
  mobileScrim?.addEventListener('click', closeSidebar)

  /* ------------------------------------------------------- command palette --- */
  const palette = $('.palette')
  const paletteScrim = $('.palette-scrim')
  const paletteInput = $('.palette-search input')
  let lastFocus = null

  function openPalette() {
    if (!palette) return
    lastFocus = document.activeElement
    palette.classList.add('open')
    paletteScrim?.classList.add('open')
    body.classList.add('overlay-open')
    setTimeout(() => paletteInput?.focus(), 40)
  }
  function closePalette() {
    if (!palette?.classList.contains('open')) return
    palette.classList.remove('open')
    paletteScrim?.classList.remove('open')
    body.classList.remove('overlay-open')
    if (paletteInput) paletteInput.value = ''
    filterPalette('')
    lastFocus?.focus?.()
  }
  $$('[data-command-open]').forEach((button) => button.addEventListener('click', openPalette))
  paletteScrim?.addEventListener('click', closePalette)
  $$('[data-command-close]').forEach((el) => el.addEventListener('click', closePalette))

  function paletteItems() {
    return $$('.palette-item', palette).filter((item) => !item.hidden)
  }
  function setActive(item) {
    $$('.palette-item', palette).forEach((el) => el.classList.remove('is-active'))
    if (!item) return
    item.classList.add('is-active')
    item.scrollIntoView({ block: 'nearest' })
  }
  function filterPalette(query) {
    const normalize = (value) =>
      value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
    const needle = normalize(query.trim())
    $$('.palette-item', palette).forEach((item) => {
      item.hidden = Boolean(needle) && !normalize(item.dataset.search).includes(needle)
    })
    $$('.palette-section', palette).forEach((section) => {
      let sibling = section.nextElementSibling
      let hasVisible = false
      while (sibling && !sibling.classList.contains('palette-section')) {
        if (sibling.classList.contains('palette-item') && !sibling.hidden) hasVisible = true
        sibling = sibling.nextElementSibling
      }
      section.hidden = !hasVisible
    })
    const visible = paletteItems()
    setActive(visible[0] || null)
    const empty = $('.palette-empty', palette)
    if (empty) empty.hidden = visible.length > 0
  }
  paletteInput?.addEventListener('input', () => filterPalette(paletteInput.value))
  paletteInput?.addEventListener('keydown', (event) => {
    const items = paletteItems()
    if (!items.length) return
    const current = items.findIndex((item) => item.classList.contains('is-active'))
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(items[(current + 1) % items.length])
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(items[(current - 1 + items.length) % items.length])
    } else if (event.key === 'Enter') {
      event.preventDefault()
      items[Math.max(0, current)].click()
    }
  })
  $$('.palette-item', palette).forEach((item) => {
    item.addEventListener('mouseenter', () => setActive(item))
    item.addEventListener('click', () => {
      if (item.dataset.demo) {
        closePalette()
        toast(item.dataset.demo)
      } else {
        closePalette()
      }
    })
  })

  /* ----------------------------------------------------------------- tabs --- */
  $$('[data-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      const group = button.closest('[data-tabs]')
      if (!group) return
      $$('[data-tab]', group).forEach((tab) => {
        const active = tab === button
        tab.classList.toggle('active', active)
        tab.setAttribute('aria-selected', String(active))
        const panel = document.getElementById(tab.dataset.tab)
        if (panel) panel.hidden = !active
      })
    })
  })

  /* --------------------------------------------------------------- drawer --- */
  const drawer = $('.quick-drawer')
  const drawerScrim = $('.drawer-scrim')
  function openDrawer() {
    drawer?.classList.add('open')
    drawerScrim?.classList.add('open')
    body.classList.add('overlay-open')
  }
  function closeDrawer() {
    if (!drawer?.classList.contains('open')) return
    drawer.classList.remove('open')
    drawerScrim?.classList.remove('open')
    body.classList.remove('overlay-open')
  }
  $$('[data-drawer-open]').forEach((button) => button.addEventListener('click', openDrawer))
  $$('[data-drawer-close]').forEach((el) => el.addEventListener('click', closeDrawer))
  drawerScrim?.addEventListener('click', closeDrawer)

  /* ----------------------------------------------------------- checkboxes --- */
  const boxes = $$('[data-select]')
  const bulkBar = $('[data-bulk-bar]')
  const bulkCount = $('[data-bulk-count]')
  function updateSelection() {
    const selected = boxes.filter((box) => box.checked)
    boxes.forEach((box) => box.closest('tr')?.classList.toggle('is-selected', box.checked))
    if (bulkCount) bulkCount.textContent = String(selected.length)
    if (bulkBar) bulkBar.hidden = selected.length === 0
    const master = $('[data-select-all]')
    if (master) {
      master.checked = boxes.length > 0 && selected.length === boxes.length
      master.indeterminate = selected.length > 0 && selected.length < boxes.length
    }
  }
  boxes.forEach((box) => box.addEventListener('change', updateSelection))
  const master = $('[data-select-all]')
  master?.addEventListener('change', () => {
    boxes.forEach((box) => (box.checked = master.checked))
    updateSelection()
  })
  updateSelection()
  $$('[data-bulk-clear]').forEach((button) =>
    button.addEventListener('click', () => {
      boxes.forEach((box) => (box.checked = false))
      updateSelection()
    })
  )

  /* ---------------------------------------------------------- row actions --- */
  $$('.row-menu').forEach((menu) => {
    menu.addEventListener('toggle', () => {
      if (!menu.open) return
      $$('.row-menu').forEach((other) => {
        if (other !== menu) other.open = false
      })
    })
  })
  document.addEventListener('click', (event) => {
    $$('.row-menu[open]').forEach((menu) => {
      if (!menu.contains(event.target)) menu.open = false
    })
  })

  /* ------------------------------------------------------------- demo bits --- */
  $$('[data-dismiss-alert]').forEach((button) =>
    button.addEventListener('click', () => button.closest('.alert-strip')?.remove())
  )
  $$('[data-demo]').forEach((el) => {
    el.addEventListener('click', (event) => {
      if (el.tagName === 'A' && el.getAttribute('href') === '#') event.preventDefault()
      toast(el.dataset.demo)
    })
  })
  $$('[data-seg]').forEach((button) => {
    button.addEventListener('click', () => {
      const group = button.parentElement
      $$('button', group).forEach((item) => item.classList.toggle('active', item === button))
    })
  })
  $$('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => {
      const value = button.dataset.copy
      navigator.clipboard?.writeText(value).then(
        () => toast('Đã sao chép: ' + value),
        () => toast('Không sao chép được, hãy chọn thủ công.')
      )
    })
  })

  /* ----------------------------------------------------------- keyboard UX --- */
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      if (palette?.classList.contains('open')) closePalette()
      else openPalette()
      return
    }
    if (event.key === 'Escape') {
      closePalette()
      closeDrawer()
      closeSidebar()
    }
  })
})()
