import {letterOf} from './flags.js'

export const $ = (s, el = document) => el.querySelector(s)
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

class Safe {
  constructor(s) {
    this.s = s
  }
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const put = v => v == null || v === false ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v)
export const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + put(vals[i - 1]) + p))

// keeps existing nodes so focus, hover and css transitions survive a live update
function sync(a, b) {
  const keyed = new Map()
  for (const n of a.children) if (n.dataset.key) keyed.set(n.dataset.key, n)
  let at = a.firstChild
  for (const n of [...b.childNodes]) {
    const key = n.dataset?.key
    const fits = at && !at.dataset?.key && at.nodeType == n.nodeType && at.nodeName == n.nodeName
    const m = key ? keyed.get(key) : fits && at
    if (!m) {
      a.insertBefore(n, at)
      continue
    }
    if (m == at) at = at.nextSibling
    else a.insertBefore(m, at)
    if (m.nodeType == 3) {
      if (m.nodeValue != n.nodeValue) m.nodeValue = n.nodeValue
    } else if (!m.dataset || !('own' in m.dataset)) {
      for (const {name, value} of n.attributes) if (m.getAttribute(name) != value) m.setAttribute(name, value)
      for (const {name} of [...m.attributes]) if (!n.hasAttribute(name) && name != 'open') m.removeAttribute(name)
      if (!/^(INPUT|SELECT|TEXTAREA)$/.test(m.nodeName)) sync(m, n)
    }
  }
  while (at) {
    const next = at.nextSibling
    at.remove()
    at = next
  }
}

export function morph(el, view) {
  const t = document.createElement('template')
  t.innerHTML = view.s
  sync(el, t.content)
}

export class Away extends Error {}

export async function api(path, {method = 'GET', body} = {}) {
  let r
  try {
    r = await fetch('/api/' + path, {method, ...body && {headers: {'content-type': 'application/json'}, body: JSON.stringify(body)}})
  } catch {
    throw new Error('The platform is not answering. Check that it is running.')
  }
  if (r.status == 401 && path != 'login') throw new Away()
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(typeof d.detail == 'string' ? sentence(d.detail) : 'That did not work. Try again.')
  return d
}

export const sentence = s => s ? s[0].toUpperCase() + s.slice(1) : ''
export const plural = (n, one, many = one + 's') => `${n} ${n == 1 ? one : many}`
export const now = () => Date.now() / 1000
export const usd = c => !c ? '$0' : c < .01 ? 'under 1 cent' : '$' + c.toFixed(2)
export const kilo = n => n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n)
export const pct = x => Math.round(x * 100) + '%'
const pad = n => String(n).padStart(2, '0')

export function dur(s) {
  if (s == null) return ''
  if (s > 0 && s < 10) return `${s.toFixed(1)} s`
  s = Math.round(s)
  const h = s / 3600 | 0, m = s % 3600 / 60 | 0
  if (h) return `${h} h${m ? ` ${m} min` : ''}`
  if (m) return s % 60 && m < 10 ? `${m} min ${s % 60} s` : `${m} min`
  return `${s} s`
}

export function clock(s) {
  s = Math.max(0, Math.ceil(s))
  const mm = `${pad(s % 3600 / 60 | 0)}:${pad(s % 60)}`
  return s >= 3600 ? `${s / 3600 | 0}:${mm}` : mm
}

export function ago(t) {
  const s = now() - t
  if (s < 60) return 'just now'
  if (s < 3600) return `${s / 60 | 0} min ago`
  if (s < 86400) return `${s / 3600 | 0} h ago`
  if (s < 86400 * 14) return plural(s / 86400 | 0, 'day') + ' ago'
  return new Date(t * 1000).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'})
}

export const hm = t => new Date(t * 1000).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'})

export const words = {
  open: 'Not tried yet',
  running: 'Working on it',
  solved: 'Solved',
  timeout: 'Ran out of time',
  exhausted: 'Out of tries',
  gave_up: 'Gave up',
  skipped: 'Never started',
  error: 'Failed to start',
}

export const pole = (letter, state, title) => html`<i class="flag ${state}" title="${title ?? ''}"><svg aria-hidden="true"><use href="#flag-${letter}"/></svg></i>`

export const mini = (strip, info) => html`<span class="mini" aria-hidden="true">${strip.map((c, i) => {
  const x = info[c.id]
  const gap = i && info[strip[i - 1].id]?.category != x?.category
  return html`<i class="flag ${c.status}${gap ? ' gap' : ''}"><svg><use href="#flag-${letterOf(x?.category)}"/></svg></i>`
})}</span>`

export function say(text, bad) {
  const el = $('#toast')
  el.textContent = text
  el.className = bad ? 'on bad' : 'on'
  clearTimeout(say.t)
  say.t = setTimeout(() => el.className = '', bad ? 6000 : 2600)
}

export async function copy(text, b) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const t = Object.assign(document.createElement('textarea'), {value: text})
    const home = b.closest('dialog') || document.body
    home.append(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
  const was = b.dataset.label ||= b.textContent
  b.textContent = 'Copied'
  b.classList.add('yes')
  clearTimeout(b.t)
  b.t = setTimeout(() => {
    b.textContent = was
    b.classList.remove('yes')
  }, 1400)
}

export function roll(el, text) {
  if (el.shown == text) return
  const old = el.shown ?? ''
  el.shown = text
  el.setAttribute('aria-label', text)
  if (calm || old.length != text.length) {
    el.innerHTML = [...text].map(c => `<span>${c}</span>`).join('')
    return
  }
  for (const [i, c] of [...text].entries()) {
    if (old[i] == c) continue
    const s = el.children[i]
    const gone = s.cloneNode(true)
    gone.className = 'gone'
    s.textContent = c
    s.append(gone)
    const opts = {duration: 240, easing: 'cubic-bezier(.3,.7,.2,1)'}
    gone.animate([{transform: 'none', opacity: 1}, {transform: 'translateY(38%)', opacity: 0}], opts).onfinish = () => gone.remove()
    s.animate([{translate: '0 -22%'}, {translate: '0 0'}], opts)
  }
}
