const urlInput = document.getElementById('freshrss-url')
const usernameInput = document.getElementById('username')
const apiPasswordInput = document.getElementById('api-password')
const testBtn = document.getElementById('test-btn')
const saveBtn = document.getElementById('save-btn')
const statusEl = document.getElementById('status')

function setStatus(msg, type) {
  statusEl.textContent = msg
  statusEl.className = 'status' + (type ? ' ' + type : '')
}

async function loadSettings() {
  const { freshrssUrl, username, apiPassword } = await chrome.storage.sync.get(['freshrssUrl', 'username', 'apiPassword'])
  urlInput.value = freshrssUrl || 'http://localhost:8080/api'
  if (username) usernameInput.value = username
  if (apiPassword) apiPasswordInput.value = apiPassword
}

async function saveSettings() {
  const freshrssUrl = urlInput.value.trim().replace(/\/+$/, '')
  const username = usernameInput.value.trim()
  const apiPassword = apiPasswordInput.value.trim()

  if (!freshrssUrl) { setStatus('Veuillez entrer l\'URL du serveur FreshRSS', 'error'); return }
  if (!username) { setStatus('Veuillez entrer votre nom d\'utilisateur FreshRSS', 'error'); return }
  if (!apiPassword) { setStatus('Veuillez entrer votre mot de passe API FreshRSS', 'error'); return }

  await chrome.storage.sync.set({ freshrssUrl, username, apiPassword })
  setStatus('Paramètres sauvegardés ✓', 'success')
}

async function testConnection() {
  const freshrssUrl = urlInput.value.trim().replace(/\/+$/, '')
  const username = usernameInput.value.trim()
  const apiPassword = apiPasswordInput.value.trim()

  if (!freshrssUrl) { setStatus('Veuillez entrer l\'URL du serveur FreshRSS', 'error'); return }
  if (!username) { setStatus('Veuillez entrer votre nom d\'utilisateur FreshRSS', 'error'); return }
  if (!apiPassword) { setStatus('Veuillez entrer votre mot de passe API FreshRSS', 'error'); return }

  setStatus('Test en cours...', 'loading')
  testBtn.disabled = true
  saveBtn.disabled = true

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'testConnection',
      freshrssUrl,
      username,
      apiPassword
    })

    if (response.success) {
      setStatus('Connexion réussie ✓', 'success')
    } else {
      setStatus('Échec : ' + (response.error || 'impossible de se connecter'), 'error')
    }
  } catch (e) {
    setStatus('Erreur : ' + e.message, 'error')
  } finally {
    testBtn.disabled = false
    saveBtn.disabled = false
  }
}

urlInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveSettings() })
usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveSettings() })
apiPasswordInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveSettings() })
testBtn.addEventListener('click', testConnection)
saveBtn.addEventListener('click', saveSettings)

loadSettings()
