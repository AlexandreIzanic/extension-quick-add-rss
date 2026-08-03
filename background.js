async function clientLogin(freshrssUrl, username, apiPassword) {
  const url = `${freshrssUrl}/greader.php/accounts/ClientLogin`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `Email=${encodeURIComponent(username)}&Passwd=${encodeURIComponent(apiPassword)}`
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }
  const text = await response.text()
  const authLine = text.split('\n').find(line => line.startsWith('Auth='))
  if (!authLine) throw new Error('Réponse ClientLogin invalide : ' + text)
  return authLine.substring('Auth='.length).trim()
}

async function listSubscriptions(freshrssUrl, auth) {
  const url = `${freshrssUrl}/greader.php/reader/api/0/subscription/list?output=json`
  const response = await fetch(url, {
    headers: { 'Authorization': `GoogleLogin auth=${auth}` }
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return await response.json()
}

async function feedExists(freshrssUrl, auth, feedUrl) {
  const data = await listSubscriptions(freshrssUrl, auth)
  const subs = data.subscriptions || []
  return subs.some(s => s.url === feedUrl)
}

async function listCategories(freshrssUrl, auth) {
  const url = `${freshrssUrl}/greader.php/reader/api/0/tag/list?output=json`
  const response = await fetch(url, {
    headers: { 'Authorization': `GoogleLogin auth=${auth}` }
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  const tags = data.tags || []
  return tags
    .filter(t => t.type === 'folder')
    .map(t => ({ id: t.id, name: t.id.replace(/^user\/-\/label\//, '') }))
}

async function addSubscription(freshrssUrl, username, apiPassword, feedUrl, category) {
  const auth = await clientLogin(freshrssUrl, username, apiPassword)

  const exists = await feedExists(freshrssUrl, auth, feedUrl)
  if (exists) return { alreadyExists: true }

  let response
  if (category) {
    // subscription/edit permet de placer le flux dans une catégorie
    // (FreshRSS crée la catégorie si elle n'existe pas)
    const url = `${freshrssUrl}/greader.php/reader/api/0/subscription/edit`
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `GoogleLogin auth=${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: `ac=subscribe&s=${encodeURIComponent('feed/' + feedUrl)}&a=${encodeURIComponent('user/-/label/' + category)}`
    })
  } else {
    const url = `${freshrssUrl}/greader.php/reader/api/0/subscription/quickadd`
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `GoogleLogin auth=${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: `quickadd=${encodeURIComponent(feedUrl)}`
    })
  }

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }
  return { alreadyExists: false }
}

async function findVideoEntry(freshrssUrl, auth, videoUrl, feedUrl) {
  const streamId = `feed/${encodeURIComponent(feedUrl)}`
  const streamUrl = `${freshrssUrl}/greader.php/reader/api/0/stream/contents/${streamId}?n=50&output=json`
  const response = await fetch(streamUrl, {
    headers: { 'Authorization': `GoogleLogin auth=${auth}` }
  })
  if (!response.ok) throw new Error(`Erreur articles: HTTP ${response.status}`)
  const data = await response.json()
  const items = data.items || []

  for (const item of items) {
    const altLinks = item.alternate || []
    const canonical = item.canonical || []
    const allLinks = [...altLinks, ...canonical]
    for (const link of allLinks) {
      if (link.href === videoUrl) {
        const isRead = (item.categories || []).includes('user/-/state/com.google/read')
        return { entryId: item.id, isRead }
      }
    }
  }

  return null
}

async function findEntryIdByVideoUrl(freshrssUrl, auth, videoUrl, feedUrl) {
  const result = await findVideoEntry(freshrssUrl, auth, videoUrl, feedUrl)
  if (!result) throw new Error('Vidéo introuvable dans les articles de cette chaîne')
  return result.entryId
}

async function markAsRead(freshrssUrl, auth, entryId) {
  const url = `${freshrssUrl}/greader.php/reader/api/0/edit-tag`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `GoogleLogin auth=${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: `i=${encodeURIComponent(entryId)}&a=user/-/state/com.google/read`
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }
  return true
}

async function testApiConnection(freshrssUrl, username, apiPassword) {
  const auth = await clientLogin(freshrssUrl, username, apiPassword)
  const url = `${freshrssUrl}/greader.php/reader/api/0/user-info`
  const response = await fetch(url, {
    headers: { 'Authorization': `GoogleLogin auth=${auth}` }
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }
  return await response.json()
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'addSubscription') {
    chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'], async ({ freshrssUrl, username, apiPassword }) => {
      if (!freshrssUrl || !username || !apiPassword) {
        sendResponse({ success: false, error: 'FreshRSS non configuré. Ouvrez les options de l\'extension.' })
        return
      }
      try {
        const result = await addSubscription(freshrssUrl, username, apiPassword, request.feedUrl, request.category)
        sendResponse({ success: true, alreadyExists: result.alreadyExists })
      } catch (e) {
        sendResponse({ success: false, error: e.message })
      }
    })
    return true
  }

  if (request.action === 'listCategories') {
    chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'], async ({ freshrssUrl, username, apiPassword }) => {
      if (!freshrssUrl || !username || !apiPassword) {
        sendResponse({ success: false, error: 'FreshRSS non configuré. Ouvrez les options de l\'extension.' })
        return
      }
      try {
        const auth = await clientLogin(freshrssUrl, username, apiPassword)
        const categories = await listCategories(freshrssUrl, auth)
        sendResponse({ success: true, categories })
      } catch (e) {
        sendResponse({ success: false, error: e.message })
      }
    })
    return true
  }

  if (request.action === 'testConnection') {
    testApiConnection(request.freshrssUrl, request.username, request.apiPassword)
      .then(() => sendResponse({ success: true }))
      .catch(e => sendResponse({ success: false, error: e.message }))
    return true
  }

  if (request.action === 'markAsRead') {
    chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'], async ({ freshrssUrl, username, apiPassword }) => {
      if (!freshrssUrl || !username || !apiPassword) {
        sendResponse({ success: false, error: 'FreshRSS non configuré.' })
        return
      }
      try {
        const auth = await clientLogin(freshrssUrl, username, apiPassword)
        const entryId = await findEntryIdByVideoUrl(freshrssUrl, auth, request.videoUrl, request.feedUrl)
        await markAsRead(freshrssUrl, auth, entryId)
        sendResponse({ success: true })
      } catch (e) {
        sendResponse({ success: false, error: e.message })
      }
    })
    return true
  }

  if (request.action === 'checkReadState') {
    chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'], async ({ freshrssUrl, username, apiPassword }) => {
      if (!freshrssUrl || !username || !apiPassword) {
        sendResponse({ found: false, isRead: false })
        return
      }
      try {
        const auth = await clientLogin(freshrssUrl, username, apiPassword)
        const result = await findVideoEntry(freshrssUrl, auth, request.videoUrl, request.feedUrl)
        if (result) {
          sendResponse({ found: true, isRead: result.isRead, entryId: result.entryId })
        } else {
          sendResponse({ found: false, isRead: false })
        }
      } catch (e) {
        sendResponse({ found: false, isRead: false })
      }
    })
    return true
  }

  if (request.action === 'checkSubscription') {
    chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'], async ({ freshrssUrl, username, apiPassword }) => {
      if (!freshrssUrl || !username || !apiPassword) {
        sendResponse({ subscribed: false })
        return
      }
      try {
        const auth = await clientLogin(freshrssUrl, username, apiPassword)
        const exists = await feedExists(freshrssUrl, auth, request.feedUrl)
        sendResponse({ subscribed: exists })
      } catch (e) {
        sendResponse({ subscribed: false })
      }
    })
    return true
  }
})