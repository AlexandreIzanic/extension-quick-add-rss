function getVideoId() {
  return new URLSearchParams(window.location.search).get('v')
}

function extractChannelIdFromUrl(url) {
  const m = url.match(/\/channel\/(UC[a-zA-Z0-9_-]+)/)
  return m ? m[1] : null
}

async function fetchChannelIdViaOembed(videoId) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`)
    if (!r.ok) return null
    const data = await r.json()
    return extractChannelIdFromUrl(data.author_url)
  } catch {
    return null
  }
}

function findChannelIdInPage() {
  const meta = document.querySelector('meta[itemprop="channelId"]')
  if (meta) return meta.getAttribute('content')

  try {
    const script = Array.from(document.querySelectorAll('script'))
      .find(s => s.textContent.includes('ytInitialPlayerResponse'))
    if (script) {
      const m = script.textContent.match(/ytInitialPlayerResponse\s*=\s*({.+?});/)
      if (m) {
        const data = JSON.parse(m[1])
        if (data?.videoDetails?.channelId) return data.videoDetails.channelId
      }
    }
  } catch {}

  const link = document.querySelector('a[href*="/channel/"]')
  if (link) {
    const id = extractChannelIdFromUrl(link.href)
    if (id) return id
  }

  return null
}

function createToast(text, isError) {
  const existing = document.querySelector('#qrss-toast')
  if (existing) existing.remove()

  const toast = document.createElement('div')
  toast.id = 'qrss-toast'
  toast.textContent = text
  Object.assign(toast.style, {
    position: 'fixed',
    bottom: '24px',
    left: '50%',
    transform: 'translateX(-50%)',
    background: isError ? '#d93025' : '#0a8043',
    color: '#fff',
    padding: '10px 20px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '600',
    zIndex: '9999',
    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
    transition: 'opacity 0.3s'
  })
  document.body.appendChild(toast)

  setTimeout(() => { toast.style.opacity = '0' }, 2500)
  setTimeout(() => toast.remove(), 2800)
}

async function addChannel(feedUrl, category, btn) {
  btn.disabled = true
  btn.textContent = 'Ajout...'

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'addSubscription',
      feedUrl,
      category
    })

    if (response.success) {
      if (response.alreadyExists) {
        createToast('⏺ Déjà dans FreshRSS', false)
      } else {
        createToast('✓ Chaîne ajoutée à FreshRSS', false)
      }
    } else {
      createToast('✗ ' + response.error, true)
    }
  } catch (e) {
    createToast('✗ Erreur : ' + e.message, true)
  } finally {
    btn.disabled = false
    btn.textContent = 'Ajouter à FreshRSS'
  }
}

async function handleClick(btn) {
  let channelId = findChannelIdInPage()

  if (!channelId) {
    const videoId = getVideoId()
    if (videoId) {
      createToast('Recherche de la chaîne...', false)
      channelId = await fetchChannelIdViaOembed(videoId)
    }
  }

  if (!channelId) {
    createToast('Impossible de trouver l\'ID de la chaîne', true)
    return
  }

  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
  openCategorySelector(btn, feedUrl)
}

let qrssDropdownCleanup = null

function closeCategorySelector() {
  if (qrssDropdownCleanup) {
    qrssDropdownCleanup()
    qrssDropdownCleanup = null
  }
}

async function openCategorySelector(btn, feedUrl) {
  if (btn.dataset.qrssOpen === 'true') {
    closeCategorySelector()
    return
  }

  btn.disabled = true
  btn.textContent = 'Chargement...'
  let categories
  try {
    const response = await chrome.runtime.sendMessage({ action: 'listCategories' })
    if (!response.success) {
      createToast('✗ ' + response.error, true)
      return
    }
    categories = response.categories || []
  } catch (e) {
    createToast('✗ Erreur : ' + e.message, true)
    return
  } finally {
    btn.disabled = false
    btn.textContent = 'Ajouter à FreshRSS'
  }

  closeCategorySelector()
  btn.dataset.qrssOpen = 'true'

  const dropdown = document.createElement('div')
  dropdown.id = 'qrss-cat-dropdown'
  Object.assign(dropdown.style, {
    position: 'fixed',
    zIndex: '9999',
    minWidth: '240px',
    maxWidth: '320px',
    background: '#FFFFFF',
    border: '1px solid #E5E5E5',
    borderRadius: '12px',
    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
    fontFamily: 'Roboto, Arial, sans-serif',
    fontSize: '14px',
    color: '#292929',
    padding: '6px 0',
    overflow: 'hidden'
  })
  document.body.appendChild(dropdown)

  const rect = btn.getBoundingClientRect()
  dropdown.style.top = (rect.bottom + 8) + 'px'
  dropdown.style.right = (window.innerWidth - rect.right) + 'px'

  renderCategoryList(dropdown, categories, feedUrl, btn)

  // Le dropdown est en position:fixed : on le ré-ancré sous le bouton pendant le scroll
  const reposition = () => {
    const r = btn.getBoundingClientRect()
    dropdown.style.top = (r.bottom + 8) + 'px'
    dropdown.style.right = (window.innerWidth - r.right) + 'px'
  }

  const onDocClick = (e) => {
    if (!dropdown.contains(e.target) && e.target !== btn) closeCategorySelector()
  }
  const onKey = (e) => { if (e.key === 'Escape') closeCategorySelector() }
  const onScrollResize = () => reposition()

  document.addEventListener('click', onDocClick, true)
  document.addEventListener('keydown', onKey, true)
  window.addEventListener('scroll', onScrollResize, true)
  window.addEventListener('resize', onScrollResize, true)

  qrssDropdownCleanup = () => {
    dropdown.remove()
    document.removeEventListener('click', onDocClick, true)
    document.removeEventListener('keydown', onKey, true)
    window.removeEventListener('scroll', onScrollResize, true)
    window.removeEventListener('resize', onScrollResize, true)
    delete btn.dataset.qrssOpen
  }
}

function makeCatItem(text) {
  const item = document.createElement('div')
  item.textContent = text
  Object.assign(item.style, {
    padding: '10px 16px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  })
  item.addEventListener('mouseenter', () => { item.style.background = '#F2F2F2' })
  item.addEventListener('mouseleave', () => { item.style.background = 'transparent' })
  return item
}

function renderCategoryList(dropdown, categories, feedUrl, btn) {
  dropdown.textContent = ''

  const header = document.createElement('div')
  header.textContent = 'Choisir une catégorie'
  Object.assign(header.style, {
    padding: '8px 16px 6px',
    fontSize: '12px',
    fontWeight: '600',
    color: '#606060',
    textTransform: 'uppercase',
    letterSpacing: '0.4px'
  })
  dropdown.appendChild(header)

  const list = document.createElement('div')
  Object.assign(list.style, { maxHeight: '240px', overflowY: 'auto' })

  if (categories.length === 0) {
    const empty = document.createElement('div')
    empty.textContent = 'Aucune catégorie'
    Object.assign(empty.style, { padding: '10px 16px', color: '#909090' })
    list.appendChild(empty)
  }

  for (const cat of categories) {
    const item = makeCatItem(cat.name)
    item.addEventListener('click', () => {
      closeCategorySelector()
      addChannel(feedUrl, cat.name, btn)
    })
    list.appendChild(item)
  }
  dropdown.appendChild(list)

  const divider = document.createElement('div')
  Object.assign(divider.style, { height: '1px', background: '#E5E5E5', margin: '6px 0' })
  dropdown.appendChild(divider)

  const newBtn = makeCatItem('＋ Nouvelle catégorie…')
  newBtn.style.color = '#0a8043'
  newBtn.style.fontWeight = '500'
  newBtn.addEventListener('click', () => renderNewCategory(dropdown, feedUrl, btn))
  dropdown.appendChild(newBtn)
}

function renderNewCategory(dropdown, feedUrl, btn) {
  dropdown.textContent = ''

  const header = document.createElement('div')
  header.textContent = 'Nouvelle catégorie'
  Object.assign(header.style, {
    padding: '8px 16px 6px',
    fontSize: '12px',
    fontWeight: '600',
    color: '#606060',
    textTransform: 'uppercase',
    letterSpacing: '0.4px'
  })
  dropdown.appendChild(header)

  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = 'Nom de la catégorie'
  input.autocomplete = 'off'
  Object.assign(input.style, {
    margin: '8px 12px',
    padding: '8px 10px',
    border: '1px solid #CCCCCC',
    borderRadius: '8px',
    fontSize: '14px',
    width: 'calc(100% - 24px)',
    boxSizing: 'border-box',
    outline: 'none'
  })
  dropdown.appendChild(input)

  const actions = document.createElement('div')
  Object.assign(actions.style, {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '8px',
    padding: '0 12px 12px'
  })

  const cancelBtn = document.createElement('button')
  cancelBtn.type = 'button'
  cancelBtn.textContent = 'Annuler'
  Object.assign(cancelBtn.style, {
    padding: '6px 14px',
    borderRadius: '18px',
    border: '1px solid #E5E5E5',
    background: '#F2F2F2',
    color: '#292929',
    cursor: 'pointer',
    fontSize: '14px',
    fontFamily: 'Roboto, Arial, sans-serif'
  })
  cancelBtn.addEventListener('click', () => closeCategorySelector())
  actions.appendChild(cancelBtn)

  const okBtn = document.createElement('button')
  okBtn.type = 'button'
  okBtn.textContent = 'Ajouter'
  Object.assign(okBtn.style, {
    padding: '6px 14px',
    borderRadius: '18px',
    border: '1px solid #0a8043',
    background: '#0a8043',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '14px',
    fontFamily: 'Roboto, Arial, sans-serif'
  })
  okBtn.addEventListener('click', submitNewCategory)
  actions.appendChild(okBtn)
  dropdown.appendChild(actions)

  function submitNewCategory() {
    const name = input.value.trim()
    if (!name) { input.focus(); return }
    closeCategorySelector()
    addChannel(feedUrl, name, btn)
  }

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') submitNewCategory()
    if (e.key === 'Escape') closeCategorySelector()
  })
  input.focus()
}

async function injectButton() {
  const container = document.querySelector('#top-level-buttons-computed')
  if (!container || container.querySelector('#qrss-btn') || container.dataset.qrssInjecting === 'true') return
  container.dataset.qrssInjecting = 'true'

  try {
    let channelId = findChannelIdInPage()
    if (!channelId) {
      const videoId = getVideoId()
      if (videoId) {
        channelId = await fetchChannelIdViaOembed(videoId)
      }
    }

    if (channelId) {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
      try {
        const subResponse = await chrome.runtime.sendMessage({ action: 'checkSubscription', feedUrl })
        if (subResponse.subscribed) {
          const btn = document.createElement('button')
          btn.id = 'qrss-btn'
          btn.textContent = '✓\u00A0Dans FreshRSS'
          btn.disabled = true
          Object.assign(btn.style, {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            marginLeft: '8px',
            padding: '0 16px',
            height: '36px',
            border: '1px solid #E5E5E5',
            borderRadius: '18px',
            background: '#F2F2F2',
            color: '#292929',
            fontFamily: 'Roboto, Arial, sans-serif',
            fontSize: '14px',
            fontWeight: '500',
            whiteSpace: 'nowrap',
            opacity: '0.5',
            cursor: 'default'
          })
          container.appendChild(btn)
          return
        }
      } catch {}
    }

    const btn = document.createElement('button')
    btn.id = 'qrss-btn'
    btn.textContent = 'Ajouter à FreshRSS'
    Object.assign(btn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      marginLeft: '8px',
      padding: '0 16px',
      height: '36px',
      border: '1px solid #E5E5E5',
      borderRadius: '18px',
      background: '#F2F2F2',
      color: '#292929',
      fontFamily: 'Roboto, Arial, sans-serif',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
      whiteSpace: 'nowrap'
    })

    btn.addEventListener('mouseenter', () => {
      btn.style.background = '#E5E5E5'
      btn.style.borderColor = '#D9D9D9'
    })
    btn.addEventListener('mouseleave', () => {
      btn.style.background = '#F2F2F2'
      btn.style.borderColor = '#E5E5E5'
    })

    btn.addEventListener('click', () => handleClick(btn))
    container.appendChild(btn)
  } finally {
    delete container.dataset.qrssInjecting
  }
}

async function handleMarkAsRead(btn) {
  const videoId = getVideoId()
  if (!videoId) {
    createToast('Impossible de trouver l\'ID de la vidéo', true)
    return
  }

  let channelId = findChannelIdInPage()
  if (!channelId) {
    createToast('Recherche de la chaîne...', false)
    channelId = await fetchChannelIdViaOembed(videoId)
  }
  if (!channelId) {
    createToast('Impossible de trouver l\'ID de la chaîne', true)
    return
  }

  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`
  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
  btn.disabled = true
  btn.textContent = 'Recherche...'

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'markAsRead',
      videoUrl,
      feedUrl
    })

    if (response.success) {
      btn.disabled = true
      btn.style.opacity = '0.5'
      btn.style.cursor = 'default'
      btn.textContent = '✓ Déjà lu'
      createToast('✓ Marquée comme lue dans FreshRSS', false)
      return
    }
    createToast('✗ ' + response.error, true)
  } catch (e) {
    createToast('✗ Erreur : ' + e.message, true)
  }
  btn.disabled = false
  btn.textContent = 'Marquer comme lu'
}

async function injectReadButton() {
  const container = document.querySelector('#top-level-buttons-computed')
  if (!container || container.querySelector('#qrss-read-btn') || container.dataset.qrssChecking === 'true') return

  const videoId = getVideoId()
  if (!videoId) return

  let channelId = findChannelIdInPage()
  if (!channelId) {
    channelId = await fetchChannelIdViaOembed(videoId)
  }
  if (!channelId) return

  const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`

  container.dataset.qrssChecking = 'true'
  let subscribed = false
  try {
    const subResponse = await chrome.runtime.sendMessage({ action: 'checkSubscription', feedUrl })
    subscribed = subResponse.subscribed
  } catch {}
  if (!subscribed) {
    delete container.dataset.qrssChecking
    return
  }

  const btn = document.createElement('button')
  btn.id = 'qrss-read-btn'
  btn.textContent = 'Marquer comme lu'
  Object.assign(btn.style, {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    marginLeft: '8px',
    padding: '0 16px',
    height: '36px',
    border: '1px solid #E5E5E5',
    borderRadius: '18px',
    background: '#F2F2F2',
    color: '#292929',
    fontFamily: 'Roboto, Arial, sans-serif',
    fontSize: '14px',
    fontWeight: '500',
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  })

  btn.addEventListener('mouseenter', () => {
    btn.style.background = '#E5E5E5'
    btn.style.borderColor = '#D9D9D9'
  })
  btn.addEventListener('mouseleave', () => {
    btn.style.background = '#F2F2F2'
    btn.style.borderColor = '#E5E5E5'
  })

  btn.addEventListener('click', () => handleMarkAsRead(btn))
  container.appendChild(btn)
  delete container.dataset.qrssChecking

  try {
    const readResponse = await chrome.runtime.sendMessage({ action: 'checkReadState', videoUrl, feedUrl })
    if (readResponse.found && readResponse.isRead) {
      btn.disabled = true
      btn.style.opacity = '0.5'
      btn.style.cursor = 'default'
      btn.textContent = '✓ Déjà lu'
    }
  } catch {}
}

const observer = new MutationObserver(() => {
  injectButton()
  injectReadButton()
})
observer.observe(document.body, { childList: true, subtree: true })

injectButton()
injectReadButton()