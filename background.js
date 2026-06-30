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

async function addSubscription(freshrssUrl, username, apiPassword, feedUrl) {
  const auth = await clientLogin(freshrssUrl, username, apiPassword)

  const exists = await feedExists(freshrssUrl, auth, feedUrl)
  if (exists) return { alreadyExists: true }

  const url = `${freshrssUrl}/greader.php/reader/api/0/subscription/quickadd`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `GoogleLogin auth=${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: `quickadd=${encodeURIComponent(feedUrl)}`
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }
  return { alreadyExists: false }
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
        const result = await addSubscription(freshrssUrl, username, apiPassword, request.feedUrl)
        sendResponse({ success: true, alreadyExists: result.alreadyExists })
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
})
