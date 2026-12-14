// Fetches the sign-up details from the Publisher app on this PC.
// connection.json is rewritten by Publisher every time it starts (new port and key).

async function connection() {
  const res = await fetch(chrome.runtime.getURL('connection.json') + '?t=' + Date.now(), { cache: 'no-store' })
  if (!res.ok) throw new Error('Publisher has not been started yet on this PC.')
  return res.json()
}

async function details(host) {
  let conn
  try {
    conn = await connection()
  } catch {
    return { error: 'Publisher has not been started yet on this PC.' }
  }
  try {
    const res = await fetch(`http://127.0.0.1:${conn.port}/details?host=${encodeURIComponent(host)}`, {
      headers: { 'x-publisher-key': conn.key },
      cache: 'no-store'
    })
    return await res.json()
  } catch {
    return { error: 'Could not reach Publisher. Is the app open?' }
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'details') {
    details(msg.host).then(reply)
    return true
  }
})
