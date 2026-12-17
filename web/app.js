import {beasts} from './beasts.js'
import {bench, logo} from './bench.js'
import {symbols} from './flags.js'
import {$, api, Away, calm, copy, dark, html, morph, now, clock, pole, say, sky} from './lib.js'
import * as sheet from './sheet.js'
import {store} from './store.js'
import runs from './runs.js'
import run from './run.js'
import compare from './compare.js'
import challenges from './challenges.js'
import activity from './activity.js'

const routes = [[/^#\/run\/(\d+)$/, run], [/^#\/compare(?:\/(.+))?$/, compare], [/^#\/challenges$/, challenges], [/^#\/activity$/, activity], [/^/, runs]]
const cache = new Map()
let here = {}, turn = 0, fresh = 0, feed, due, line

const out = () => document.body.classList.contains('out')

const match = hash => {
  const [re, page] = routes.find(([re]) => re.test(hash))
  const arg = hash.match(re)[1]
  return {page, arg: arg && decodeURIComponent(arg), key: `${page.tab}/${arg ?? ''}/${page == run}`}
}

const load = async to => {
  const d = await to.page.load(to.arg)
  cache.set(to.key, d)
  return d
}

function paint() {
  const {page, data} = here
  document.title = `${page.title(data)} on ${store.brand.name}`
  morph($('#page'), page.view(data))
  page.after?.(data)
}

function nav(tab) {
  const on = $(`#nav [data-tab=${tab}]`), slide = $('#nav .slide')
  for (const a of document.querySelectorAll('#nav a')) a.ariaCurrent = a == on ? 'page' : null
  slide.style.width = on.offsetWidth + 'px'
  slide.style.transform = `translateX(${on.offsetLeft}px)`
}

async function go(hash) {
  if (hash != null && location.hash != hash) return location.hash = hash
  const to = match(location.hash), n = ++turn
  const known = cache.get(to.key)
  document.body.classList.toggle('busy', !known)
  try {
    const data = known || await load(to)
    if (n != turn) return
    here.page?.leave?.()
    here = {...to, data}
    to.page.enter?.(to.arg)
    document.body.classList.remove('busy')
    inside()
    let done
    const swap = () => {
      if (done) return
      done = true
      nav(to.page.tab)
      $('#page').textContent = ''
      paint()
      scrollTo(0, 0)
    }
    if (document.startViewTransition && !calm) {
      document.startViewTransition(swap).ready.catch(() => {})
      setTimeout(swap, 200)
    } else swap()
    listen()
    if (known) refresh()
  } catch (e) {
    if (n == turn) fail(e)
  }
}

function fail(e) {
  document.body.classList.remove('busy')
  if (e instanceof Away) return login()
  inside()
  if (here.data) say(e.message, true)
  else morph($('#page'), html`<h1>This page did not load</h1><p class="none">${e.message}</p><button class="soft" data-do="again">Try again</button>`)
}

async function refresh() {
  const {key} = here
  if (!key || document.hidden) return
  try {
    const data = await load(here)
    if (here.key != key) return
    here.data = data
    paint()
    await sheet.news()
  } catch (e) {
    if (e instanceof Away) login()
  }
}

function soon() {
  if (due) return
  due = setTimeout(() => {
    due = 0
    fresh = performance.now()
    cache.clear()
    refresh()
  }, Math.max(60, 500 - (performance.now() - fresh)))
}

function listen() {
  if (feed) return
  feed = new EventSource('/api/live')
  let first = true
  feed.onopen = () => $('#net').textContent = ''
  feed.onmessage = () => first ? first = false : soon()
  feed.onerror = () => {
    $('#net').textContent = 'Reconnecting'
    if (feed.readyState == 2) {
      feed = null
      setTimeout(() => out() || listen(), 2000)
    }
  }
}

async function hoist() {
  const {Line} = await import('./cloth.js')
  if (line || !out()) return
  line = new Line($('#air'), beasts)
  if (!line.gl) morph($('#air'), html`${beasts.map(k => pole(k, 'solved'))}`)
}

function inside() {
  document.body.classList.remove('out')
  line?.drop()
  line = null
  $('#lead').textContent = ''
}

function login() {
  feed?.close()
  feed = null
  here.page?.leave?.()
  here = {}
  cache.clear()
  turn++
  document.body.classList.remove('busy')
  document.body.classList.add('out')
  document.title = store.brand.name
  $('#page').textContent = ''
  if ($('#sheet').open) $('#sheet').close()
  morph($('#lead'), html`<form id="enter">
    <h1>${store.brand.name}</h1>
    ${bench(store.brand.name)}
    <p class="note" role="alert"></p>
    <div class="ask">
      <input type="password" name="password" aria-label="Password" placeholder="Password" autocomplete="current-password" required>
      <button class="go">Sign in</button>
    </div>
  </form>`)
  hoist()
  $('#enter').oninput = e => hush(e.currentTarget)
  $('#enter input').focus()
}

async function enter(f) {
  const b = $('button', f)
  hush(f)
  b.ariaBusy = true
  try {
    await api('login', {method: 'POST', body: {password: f.password.value}})
    f.dataset.mood = 'glad'
    line?.gust(1.6)
    if (!calm) await new Promise(r => setTimeout(r, 420))
    await go()
  } catch (e) {
    $('.note', f).textContent = e.message
    f.dataset.mood = 'sad'
    f.password.select()
  }
  b.ariaBusy = null
}

function hush(f) {
  delete f.dataset.mood
  $('.note', f).textContent = ''
}

function shade() {
  const to = localStorage.theme || (sky.matches ? 'dark' : 'light')
  document.documentElement.dataset.theme = to
  $('#theme').ariaPressed = to == 'dark'
  if (line?.gl) line.draw()
}

function flip(b) {
  const to = dark() ? 'light' : 'dark', root = document.documentElement
  if (to == (sky.matches ? 'dark' : 'light')) localStorage.removeItem('theme')
  else localStorage.theme = to
  if (!document.startViewTransition || calm) return shade()
  const {x, y, width, height} = b.getBoundingClientRect(), cx = x + width / 2, cy = y + height / 2
  root.style.setProperty('--at', `${cx}px ${cy}px`)
  root.style.setProperty('--r', Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) + 'px')
  root.classList.add('flip')
  document.startViewTransition(shade).finished.finally(() => root.classList.remove('flip'))
}

const acts = {
  new: id => sheet.open(go, id),
  copy: (_, b) => copy(b.previousElementSibling.textContent, b),
  again: () => go(),
  theme: (_, b) => flip(b),
  async leave() {
    await api('logout', {method: 'POST'})
    login()
  },
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-do]')
  if (!b || b.ariaBusy) return
  const [name, arg] = b.dataset.do.split(' ')
  if (b.dataset.sure && b.armed != b.dataset.do) {
    const was = b.textContent
    b.armed = b.dataset.do
    b.textContent = b.dataset.sure
    b.classList.add('sure')
    return setTimeout(() => {
      b.armed = null
      b.classList.remove('sure')
      if (b.textContent == b.dataset.sure) b.textContent = was
    }, 3200)
  }
  b.armed = null
  const inSheet = b.closest('#sheet')
  const act = inSheet && sheet.acts[name] || acts[name] || here.page?.acts?.[name]
  if (!act) return
  const slow = setTimeout(() => b.ariaBusy = true, 120)
  try {
    const r = await act(arg, acts[name] ? b : here.data)
    if (inSheet) sheet.draw()
    else if (!acts[name] && r !== false) {
      paint()
      if (/end|reset|reload/.test(name)) await refresh()
    }
  } catch (x) {
    if (x instanceof Away) login()
    else say(x.message, true)
  }
  clearTimeout(slow)
  b.ariaBusy = null
})

document.addEventListener('input', e => {
  const name = e.target.dataset.in, inSheet = e.target.closest('#sheet')
  const f = name && (inSheet ? sheet.input : here.page?.input)?.[name]
  if (!f || f(e.target.value) === false) return
  if (inSheet) sheet.draw()
  else paint()
})

document.addEventListener('submit', e => {
  if (e.target.id != 'enter') return
  e.preventDefault()
  enter(e.target)
})

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.nodeName) || $('#sheet').open || out()) return
  if (e.key == 'n') acts.new()
  else if (e.key == '/') $('[type=search]')?.focus()
  else return
  e.preventDefault()
})

document.addEventListener('pointerover', e => {
  const list = e.target.closest?.('[data-plate]'), row = e.target.closest?.('.row')
  for (const p of document.querySelectorAll('.plate.on')) if (p.parentNode != list || !row) p.classList.remove('on')
  if (!list || !row) return
  const p = $('.plate', list), was = p.classList.contains('on')
  if (!was) p.style.transition = 'none'
  p.style.height = row.offsetHeight + 'px'
  p.style.transform = `translateY(${row.offsetTop}px)`
  if (!was) {
    p.offsetWidth
    p.style.transition = ''
  }
  p.classList.add('on')
  const warm = row.dataset.warm
  if (warm) {
    const to = match('#/' + warm)
    if (!cache.has(to.key)) load(to).catch(() => {})
  }
})

setInterval(() => {
  here.page?.tick?.()
  for (const el of document.querySelectorAll('[data-until]')) {
    const t = clock(el.dataset.until - now())
    if (el.textContent != t) el.textContent = t
  }
}, 250)

document.addEventListener('visibilitychange', () => document.hidden || refresh())
addEventListener('hashchange', () => go())
addEventListener('resize', () => here.page && nav(here.page.tab))
sky.addEventListener('change', shade)
shade()

function dress() {
  const {name, accent, logo: own} = store.brand, mark = own || 'data:image/svg+xml,' + encodeURIComponent(logo().s)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16) || 0)
  const root = document.documentElement.style
  root.setProperty('--accent', accent)
  root.setProperty('--on-accent', r * .299 + g * .587 + b * .114 > 140 ? '#13252c' : '#fff')
  $('#defs').innerHTML = symbols()
  $('#mark').src = $('#favicon').href = mark
  $('#name').textContent = name
}

try {
  store.brand = await api('brand')
  dress()
  go()
} catch {
  document.body.classList.remove('out')
  morph($('#page'), html`<h1>The platform is not answering</h1><p class="none">Check that it is running, then reload this page.</p>`)
}
