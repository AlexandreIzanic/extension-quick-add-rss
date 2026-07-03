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
  btn.disabled = true
  btn.textContent = 'Ajout...'

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'addSubscription',
      feedUrl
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