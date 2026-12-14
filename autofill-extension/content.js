// Publisher Autofill: fills sign-up fields. It never clicks a button or submits a form.
;(() => {
  if (window.__publisherAutofill) return
  window.__publisherAutofill = true

  const SIGNUP_PAGES = [
    [/instagram\.com$/, /^\/accounts\/(emailsignup|signup)/],
    [/tiktok\.com$/, /^\/signup/],
    [/accounts\.google\.com$/, /(signup|lifecycle\/steps|createaccount)/i],
    [/youtube\.com$/, /^\/(create_channel|channel_switcher|account)/]
  ]
  const onSignupPage = () => SIGNUP_PAGES.some(([h, p]) => h.test(location.hostname) && p.test(location.pathname + location.search))

  // ---------- floating button (in its own shadow root so the page's styles can't touch it) ----------

  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .wrap { font: 13px/1.4 -apple-system, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; display:flex; flex-direction:column; align-items:flex-end; gap:10px; }
      button { all: unset; cursor: pointer; background: #007aff; color: #fff; font-weight: 600; padding: 11px 18px; border-radius: 999px;
               box-shadow: 0 8px 24px rgba(0,0,0,.25); display:flex; align-items:center; gap:8px; }
      button:hover { background: #0a84ff; }
      button:focus-visible { outline: 3px solid rgba(0,122,255,.45); outline-offset: 2px; }
      .toast { display:none; max-width: 320px; background: rgba(28,28,30,.94); color: #f5f5f7; border-radius: 16px; padding: 12px 14px;
               box-shadow: 0 12px 32px rgba(0,0,0,.3); backdrop-filter: blur(20px); }
      .toast.show { display:block; }
      .toast b { display:block; margin-bottom: 4px; }
      .toast ul { margin: 6px 0 0; padding-left: 18px; }
      .toast .x { float:right; cursor:pointer; opacity:.6; margin-left:8px; }
      .bad b { color: #ff6961; }
      .ok b { color: #30d158; }
    </style>
    <div class="wrap">
      <div class="toast" role="status" aria-live="polite"></div>
      <button type="button" title="Fill this form with the details from Publisher. You still click Sign up yourself.">⚡ Fill from Publisher</button>
    </div>`
  const btn = root.querySelector('button')
  const toast = root.querySelector('.toast')

  let hideTimer
  function show(kind, title, lines = []) {
    clearTimeout(hideTimer)
    toast.className = `toast show ${kind}`
    toast.innerHTML = ''
    const x = document.createElement('span')
    x.className = 'x'
    x.textContent = '✕'
    x.onclick = () => (toast.className = 'toast')
    const b = document.createElement('b')
    b.textContent = title
    toast.append(x, b)
    if (lines.length) {
      const ul = document.createElement('ul')
      for (const l of lines) {
        const li = document.createElement('li')
        li.textContent = l
        ul.append(li)
      }
      toast.append(ul)
    }
    hideTimer = setTimeout(() => (toast.className = 'toast'), 14000)
  }

  // ---------- finding fields ----------

  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.disabled && !el.readOnly
  }

  function describe(el) {
    const bits = [el.name, el.id, el.getAttribute('autocomplete'), el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')]
    if (el.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
      if (lab) bits.push(lab.textContent)
    }
    const wrapLabel = el.closest('label')
    if (wrapLabel) bits.push(wrapLabel.textContent)
    const by = el.getAttribute('aria-labelledby')
    if (by) by.split(/\s+/).forEach((id) => bits.push(document.getElementById(id)?.textContent))
    return bits.filter(Boolean).join(' ').toLowerCase()
  }

  // React and similar frameworks ignore a plain `el.value = x`; this goes through the real setter.
  function setValue(el, value) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
    el.focus()
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.blur()
    el.style.outline = '2px solid #30d158'
    el.style.outlineOffset = '1px'
  }

  function setSelect(sel, wanted) {
    const opts = [...sel.options]
    const w = String(wanted).toLowerCase()
    const hit = opts.find((o) => o.value === String(wanted)) || opts.find((o) => o.textContent.trim().toLowerCase() === w)
    if (!hit) return false
    setValue(sel, hit.value)
    return true
  }

  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

  function fill(d) {
    const filled = []
    const fields = [...document.querySelectorAll('input, select, textarea')].filter(visible)
    const youtube = /youtube\.com$/.test(location.hostname)
    for (const el of fields) {
      const type = (el.getAttribute('type') || '').toLowerCase()
      if (['hidden', 'checkbox', 'radio', 'submit', 'button', 'file', 'search'].includes(type)) continue
      const k = describe(el)
      if (/code|otp|verif|captcha|phone number$/.test(k)) continue // codes are always typed by hand

      if (el instanceof HTMLSelectElement) {
        if (!d.birthday) continue
        if (/month/.test(k) && setSelect(el, d.birthday.month)) filled.push('Birthday month')
        else if (/month/.test(k) && setSelect(el, MONTHS[d.birthday.month - 1])) filled.push('Birthday month')
        else if (/\bday\b/.test(k) && setSelect(el, d.birthday.day)) filled.push('Birthday day')
        else if (/year/.test(k) && setSelect(el, d.birthday.year)) filled.push('Birthday year')
        continue
      }

      let value = null
      let label = ''
      if (type === 'password' || /passw/.test(k)) [value, label] = [d.password, 'Password']
      else if (type === 'email' || /e-?mail/.test(k)) [value, label] = [d.email, 'Email']
      else if (youtube && /handle/.test(k)) [value, label] = [d.username, 'Handle']
      else if (/user ?name|username/.test(k)) [value, label] = [d.username, 'Username']
      else if (/first|given/.test(k)) [value, label] = [d.firstName, 'First name']
      else if (/last|family|surname/.test(k)) [value, label] = [d.lastName, 'Last name']
      else if (/full ?name/.test(k)) [value, label] = [d.fullName, 'Full name']
      else if (/\bbio\b|about/.test(k) && el instanceof HTMLTextAreaElement) [value, label] = [d.bio, 'Bio']
      else if (d.birthday && /\bday\b/.test(k)) [value, label] = [String(d.birthday.day), 'Birthday day']
      else if (d.birthday && /year/.test(k)) [value, label] = [String(d.birthday.year), 'Birthday year']
      else if (/\bname\b/.test(k)) [value, label] = [youtube ? d.displayName : d.fullName, 'Name']
      if (value) {
        setValue(el, value)
        filled.push(label)
      }
    }
    return filled
  }

  btn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'details', host: location.hostname }, (d) => {
      if (!d || d.error) return show('bad', 'Nothing filled', [d?.error || 'Publisher did not answer.'])
      const filled = fill(d)
      const notes = []
      if (d.birthday && !filled.some((f) => f.startsWith('Birthday'))) {
        notes.push(`Birthday, if asked: ${MONTHS[d.birthday.month - 1][0].toUpperCase() + MONTHS[d.birthday.month - 1].slice(1)} ${d.birthday.day}, ${d.birthday.year}`)
      }
      notes.push('Check every field, do any code or check yourself, then click the sign-up button.')
      if (!filled.length) return show('bad', `Found no fields to fill for ${d.who}`, ['This step may need typing, or the page changed.', ...notes])
      show('ok', `Filled for ${d.who}: ${[...new Set(filled)].join(', ')}`, notes)
    })
  })

  // Sign-up pages are single-page apps, so check the address now and then.
  let shown = false
  setInterval(() => {
    const want = onSignupPage()
    if (want && !shown) document.documentElement.append(host)
    if (!want && shown) host.remove()
    shown = want
  }, 800)
})()
