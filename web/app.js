const $ = s => document.querySelector(s)
const app = $('#app')
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const word = s => String(s).replace('_', ' ')
const pad = n => String(n).padStart(2, '0')
const usd = c => '$' + +(c || 0).toFixed(c < 1 ? 4 : 2)
const kilo = n => n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? +(n / 1e3).toFixed(1) + 'k' : String(n)
const pct = x => Math.round(x * 100) + '%'
const hms = t => (d => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`)(new Date(t * 1000))
let gen = 0, timer, tick, live, armed, brand, names = {}

async function api(path, opts = {}) {
  if (opts.body) opts = {...opts, headers: {'content-type': 'application/json'}, body: JSON.stringify(opts.body)}
  const r = await fetch('/api/' + path, opts)
  if (r.status == 401 && path != 'login') {
    login()
    throw new Error('login')
  }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(typeof d.detail == 'string' ? d.detail : r.statusText)
  return d
}

function dur(s) {
  if (s == null) return '-'
  if (s < 60) return `${+s.toFixed(s < 10 ? 1 : 0)}s`
  const h = s / 3600 | 0, m = s % 3600 / 60 | 0, r = s % 60 | 0
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m${r ? ` ${r}s` : ''}`
}

function clock(s) {
  s = Math.max(0, Math.ceil(s))
  const mm = `${pad(s % 3600 / 60 | 0)}:${pad(s % 60)}`
  return s >= 3600 ? `${s / 3600 | 0}:${mm}` : mm
}

function ago(t) {
  const s = Date.now() / 1000 - t
  return s < 60 ? 'just now' : s < 3600 ? `${s / 60 | 0}m ago` : s < 86400 ? `${s / 3600 | 0}h ago` : `${s / 86400 | 0}d ago`
}

const tip = (name, status, secs) => [name, word(status), secs != null && dur(secs)].filter(Boolean).join(', ')
const mark = (status, title) => `<i class="m ${esc(status)}" title="${esc(title)}"></i>`
const strip = cells => `<span class="strip">${cells.map(c => mark(c.status, tip(names[c.id] || c.id, c.status, c.secs))).join('')}</span>`
const fig = (v, label, hot) => `<div${hot ? ' class="hot"' : ''}><b>${v}</b><span>${label}</span></div>`
const kv = (v, label, hot) => `<span class="kv${hot ? ' hot' : ''}"><b>${esc(v)}</b><small>${label}</small></span>`
const btn = (act, label, sure) => `<button data-act="${act}"${sure ? ` data-sure="${sure}"` : ''}${armed == act ? ' class="hot"' : ''}>${armed == act ? sure : label}</button>`
const learn = st => names = Object.fromEntries(st.challenges.map(c => [c.id, c.name]))

function stop() {
  clearTimeout(timer)
  clearInterval(tick)
}

function draw(g, html) {
  if (g != gen) return false
  document.body.classList.remove('out')
  app.innerHTML = html
  return true
}

function put(el, html) {
  if (el.last != html) el.innerHTML = el.last = html
}

function later(g, fn) {
  timer = setTimeout(() => g == gen && fn(g).catch(() => later(g, fn)), 2000)
}

function login() {
  stop()
  gen++
  document.body.classList.add('out')
  app.innerHTML = `<form class="login"><div class="mark big">${esc(brand.name)}<i></i></div><input type="password" name="pw" aria-label="password" placeholder="password" autocomplete="current-password"><p class="err"></p></form>`
  const f = app.firstElementChild
  f.pw.focus()
  f.onsubmit = async e => {
    e.preventDefault()
    try {
      await api('login', {method: 'POST', body: {password: f.pw.value}})
      route()
    } catch (x) {
      f.querySelector('.err').textContent = x.message
      f.pw.select()
    }
  }
}

const rows = list => list.map(runRow).join('') || '<p class="none">No runs yet.</p>'

function runRow(r) {
  const meta = [r.benchmark, r.status != 'done' && r.status, ago(r.created)].filter(Boolean).map(esc).join(' · ')
  return `<a class="run" href="#/run/${r.id}">
    <span class="who"><b>${esc(r.agent)}</b><small>${meta}</small></span>
    ${strip(r.strip)}
    <span class="score"><b>${r.solved}</b><small>/${r.total}</small></span>
    <span class="cost">${usd(r.cost)}</span>
    <span class="badge">${r.tamper ? `tamper ${r.tamper}` : ''}</span>
  </a>`
}

async function tally() {
  const n = (await api('log')).filter(e => e.kind == 'tamper').length
  $('#logn').textContent = n || ''
}

async function runs(g) {
  const [list, st] = await Promise.all([api('runs'), api('state')])
  learn(st)
  tally().catch(() => {})
  if (!draw(g, `
    <div class="head"><h1>runs</h1><button class="act" data-act="open">new run</button></div>
    <form class="new" hidden>
      <label>benchmark<select name="benchmark">${st.benchmarks.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label>
      <label>agent<input name="agent" required autocomplete="off" placeholder="claude-code opus"></label>
      <label>note<input name="note" autocomplete="off"></label>
      <button class="act">create</button>
      <p class="err"></p>
    </form>
    <div class="made"></div>
    <div class="rows list">${rows(list)}</div>`)) return
  const f = $('.new')
  f.onsubmit = async e => {
    e.preventDefault()
    try {
      const r = await api('runs', {method: 'POST', body: Object.fromEntries(new FormData(f))})
      f.hidden = true
      f.reset()
      $('.made').innerHTML = [['run url', r.url], ['first message', r.prompt], ['runner', r.runner]]
        .map(([k, v]) => `<div><span>${k}</span><pre>${esc(v)}</pre><button data-act="copy">copy</button></div>`).join('')
      $('.list').innerHTML = rows(await api('runs'))
    } catch (x) {
      f.querySelector('.err').textContent = x.message
    }
  }
}

function show() {
  const el = $('#left')
  if (!el || !live) return
  const left = live.deadline - Date.now() / 1000
  el.textContent = clock(left)
  $('#bar').style.width = Math.max(0, left / live.time * 100) + '%'
}

function detail(e) {
  let d
  try {
    d = JSON.parse(e.detail)
  } catch {
    return e.detail
  }
  if (e.kind == 'api') return `${d.method} ${d.path.replace(/^\/r\/[^/]+/, '') || '/'} ${d.status}`
  if (e.kind == 'conn') return `port ${d.port}, ${kilo(d.up)}B up, ${kilo(d.down)}B down, ${dur(d.secs)}`
  return Object.values(d).filter(v => v != null).join(' ')
}

function feed(d) {
  const ids = Object.fromEntries(d.attempts.map(a => [a.id, a.challenge]))
  return [
    ...d.events.map(e => ({at: e.at, kind: e.kind, text: detail(e)})),
    ...d.submissions.map(x => ({at: x.at, kind: 'submit', text: `${ids[x.attempt]} ${x.value}`, verdict: x.verdict})),
  ].sort((a, b) => b.at - a.at).slice(0, 500).map(l => `<li${l.kind == 'tamper' || l.verdict == 'tamper' ? ' class="hot"' : ''}>
    <time>${hms(l.at)}</time><span>${esc(l.kind)}</span><span>${esc(l.text)}${l.verdict ? ` <b>${esc(l.verdict)}</b>` : ''}</span>
  </li>`).join('')
}

async function log(g) {
  const list = (await api('log')).reverse()
  draw(g, `
    <div class="head"><h1>log</h1></div>
    <ol class="feed">${list.map(e => `<li${e.kind == 'tamper' ? ' class="hot"' : ''}>
      <time>${hms(e.at)}</time><span>${esc(e.kind)}</span><span>${esc(detail(e))}</span>
    </li>`).join('') || '<li><span class="none">Nothing outside a run yet.</span></li>'}</ol>`)
  $('#logn').textContent = list.filter(e => e.kind == 'tamper').length || ''
}

function attempt(a, subs) {
  const used = a.started == null ? null : (a.ended ?? Date.now() / 1000) - a.started
  const bad = subs.filter(x => x.verdict != 'correct' && x.at >= a.started && x.at <= a.deadline)
  return `<div class="att">
    <span class="name">${esc(a.name)} <code>${esc(a.category)}</code></span>
    <span class="st">${mark(a.status, tip(a.name, a.status, used))}${esc(word(a.status))}</span>
    <span class="used">
      <span class="line"><i class="${a.status == 'solved' ? 'won' : ''}" style="width:${used == null ? 0 : Math.min(100, used / a.time * 100)}%"></i></span>
      <small>${used == null ? `limit ${dur(a.time)}` : `${dur(used)} of ${dur(a.time)}`}</small>
    </span>
    <span class="ticks">${bad.map(x => `<i class="${esc(x.verdict)}" title="${esc(`${x.verdict} ${x.value}`)}"></i>`).join('')}</span>
    <span class="tok">${tokens(a)}</span>
  </div>`
}

function tokens(a) {
  if (a.input == null) return ''
  const title = `${kilo(a.input)} in, ${kilo(a.output)} out, ${kilo(a.cache_read)} cache read, ${kilo(a.cache_write)} cache write, ${usd(a.cost)}`
  return `<span title="${title}">${kilo(a.input + a.output + a.cache_read + a.cache_write)} tokens</span>`
}

async function run(g, id) {
  const d = await api('runs/' + id)
  const r = d.run, s = d.stats, t = s.tokens, done = r.status == 'done'
  if (g != gen) return
  if (!$('#run')) draw(g, '<div id="run"><div></div><div></div><div></div><div></div></div>')
  live = d.attempts.find(a => a.status == 'running')
  const subs = {}
  for (const x of d.submissions) (subs[x.attempt] ||= []).push(x)
  const meta = [r.benchmark, r.note, s.models.join(' '), t.input + t.output && `${kilo(t.input)} in, ${kilo(t.output)} out, ${kilo(t.cache_read)} cached`]
  const parts = [
    `<div class="head">
      <h1>${esc(r.agent)}</h1><span class="status">${esc(r.status)}</span>
      <div class="acts">
        ${done ? '' : btn('end ' + r.id, 'end run', 'click again to end')}
        ${d.attempts.filter(a => a.status == 'error').map(a => btn('reset ' + a.id, 'reset ' + esc(a.name))).join('')}
        <a href="/api/export" download="export.json">export</a>
        ${d.transcript ? `<a href="/api/runs/${r.id}/transcript" download>transcript</a>` : ''}
        ${btn('delete ' + r.id, 'delete', 'click again to delete')}
      </div>
    </div>
    <p class="meta">${meta.filter(Boolean).map(esc).join(' · ')} <code>${esc(d.url)}</code></p>`,
    `<div class="figs">
      ${fig(`${s.solved}<small>/${s.total}</small>`, 'solved')}
      ${fig(pct(s.recall), 'recall')}
      ${fig(dur(s.time), 'time')}
      ${fig(s.wrong, 'wrong')}
      ${fig(s.decoys, 'decoys')}
      ${fig(usd(s.cost), 'cost')}
      ${fig(s.tamper, 'tamper', s.tamper)}
    </div>`,
    live ? `<div class="clock"><b id="left"></b><span class="track"><i id="bar"></i></span><small>${esc(live.name)} running, limit ${dur(live.time)}</small></div>` : '',
    `<div class="rows">${d.attempts.map(a => attempt(a, subs[a.id] || [])).join('')}</div>
    <h2>events</h2>
    <ol class="feed">${feed(d)}</ol>`,
  ]
  parts.forEach((html, i) => put($('#run').children[i], html))
  clearInterval(tick)
  show()
  tick = setInterval(show, 1000)
  if (!done) later(g, g => run(g, id))
}

function rank(a, i, n) {
  return `<div class="rank">
    <b class="n">${i + 1}</b>
    <span class="who"><b>${esc(a.agent)}</b><small>${a.runs} ${a.runs == 1 ? 'run' : 'runs'}</small></span>
    <span class="kv mean"><b>${+a.solved.toFixed(2)}<small>/${n}</small></b><span class="bar"><i style="width:${n ? Math.min(100, a.solved / n * 100) : 0}%"></i></span><small>mean solved</small></span>
    ${kv(pct(a.recall), 'recall')}
    ${kv(dur(a.median), 'median')}
    ${kv(+a.wrong.toFixed(2), 'wrong')}
    ${kv(a.decoys, 'decoys')}
    ${kv(usd(a.cost), 'cost')}
    ${kv(a.tamper, 'tamper', a.tamper)}
  </div>`
}

function matrix(d) {
  const cell = (c, x) => x ? mark(x.status, tip(names[c] || c, x.status, x.secs)) + (x.status == 'solved' ? `<small>${dur(x.secs)}</small>` : '') : ''
  return `<table class="matrix">
    <thead><tr><th></th>${d.challenges.map(c => `<th title="${esc(c)}">${esc(names[c] || c)}</th>`).join('')}</tr></thead>
    <tbody>${d.matrix.map(r => `<tr>
      <th><a href="#/run/${r.run}">${esc(r.agent)}</a><small>#${r.run}</small></th>
      ${d.challenges.map(c => `<td>${cell(c, r.cells[c])}</td>`).join('')}
    </tr>`).join('')}</tbody>
  </table>`
}

async function board(g, b) {
  const st = await api('state')
  learn(st)
  if (!b) {
    if (st.benchmarks.length) return location.replace('#/board/' + encodeURIComponent(st.benchmarks[0].id))
    return draw(g, '<div class="head"><h1>board</h1></div><p class="none">No benchmarks yet.</p>')
  }
  const d = await api('board/' + encodeURIComponent(b)), n = d.challenges.length
  draw(g, `
    <div class="head"><h1>board</h1></div>
    <nav class="tabs">${st.benchmarks.map(x => `<a href="#/board/${esc(encodeURIComponent(x.id))}"${x.id == b ? ' aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}</nav>
    <div class="rows">${d.agents.map((a, i) => rank(a, i, n)).join('') || '<p class="none">No runs on this benchmark yet.</p>'}</div>
    ${d.matrix.length ? `<h2>runs by challenge</h2><div class="scroll">${matrix(d)}</div>` : ''}`)
}

function challenge(c) {
  const [state, why] = (c.kind == 'file' ? 'ready' : c.build || 'waiting').split(/: (.*)/s)
  return `<div class="ch">
    <span class="name">${esc(c.name)}</span>
    <code>${esc(c.id)}</code>
    <span>${c.kind == 'file' ? 'files' : 'hosted'}</span>
    <span class="build"><i class="dot ${esc(state)}"></i>${esc(state)}${why ? `<small>${esc(why)}</small>` : ''}</span>
    ${kv(c.time ? dur(c.time) : 'default', 'time')}
    ${kv(c.attempts || 'default', 'attempts')}
  </div>`
}

const bench = b => `<div class="bm">
  <span class="name"><a href="#/board/${esc(encodeURIComponent(b.id))}">${esc(b.name)}</a> <code>${esc(b.id)}</code></span>
  ${kv(b.time ? dur(b.time) : 'per challenge', 'time')}
  ${kv(b.attempts || 'per challenge', 'attempts')}
  <code class="ids">${b.ids.map(esc).join(' ') || 'no challenges'}</code>
</div>`

async function challenges(g, st) {
  st ||= await api('state')
  learn(st)
  const cats = {}
  for (const c of st.challenges) (cats[c.category] ||= []).push(c)
  draw(g, `
    <div class="head"><h1>challenges</h1><div class="acts"><button data-act="reload">reload</button></div></div>
    ${st.errors.length ? `<ul class="errors">${st.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${Object.keys(cats).sort().map(k => `<h2>${esc(k)}</h2><div class="rows">${cats[k].map(challenge).join('')}</div>`).join('') || '<p class="none">No challenges found.</p>'}
    <h2>benchmarks</h2>
    <div class="rows">${st.benchmarks.map(bench).join('') || '<p class="none">No benchmarks yet.</p>'}</div>`)
  if (st.challenges.some(c => c.build == 'building')) later(g, challenges)
}

const pages = {runs, run, board, challenges, log}
const routes = [[/^#\/run\/(\d+)$/, 'run'], [/^#\/board(?:\/(.+))?$/, 'board'], [/^#\/challenges$/, 'challenges'], [/^#\/log$/, 'log'], [/^/, 'runs']]

async function route() {
  stop()
  armed = null
  const g = ++gen, h = location.hash
  const [re, name] = routes.find(([re]) => re.test(h))
  for (const a of document.querySelectorAll('header nav a')) a.ariaCurrent = a.dataset.page == (name == 'run' ? 'runs' : name) ? 'page' : null
  try {
    await pages[name](g, ...h.match(re).slice(1).map(x => x && decodeURIComponent(x)))
  } catch (e) {
    draw(g, `<p class="err">${esc(e.message)}</p>`)
  }
}

const acts = {
  open() {
    const f = $('.new')
    f.hidden = !f.hidden
    f.querySelector('.err').textContent = ''
    $('.made').innerHTML = ''
    if (!f.hidden) f.agent.focus()
  },
  async copy(_, b) {
    const text = b.previousElementSibling.textContent
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const t = Object.assign(document.createElement('textarea'), {value: text})
      document.body.append(t)
      t.select()
      document.execCommand('copy')
      t.remove()
    }
    b.textContent = 'copied'
    setTimeout(() => b.textContent = 'copy', 1500)
  },
  end: id => api(`runs/${id}/end`, {method: 'POST'}).then(route),
  reset: id => api(`attempts/${id}/reset`, {method: 'POST'}).then(route),
  delete: id => api(`runs/${id}`, {method: 'DELETE'}).then(() => location.hash = '#/'),
  async reload() {
    const st = await api('reload', {method: 'POST'})
    stop()
    challenges(++gen, st)
  },
  out: () => api('logout', {method: 'POST'}).then(login),
}

document.onclick = async e => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  const [name, arg] = b.dataset.act.split(' ')
  if (b.dataset.sure && armed != b.dataset.act) {
    armed = b.dataset.act
    b.textContent = b.dataset.sure
    b.classList.add('hot')
    return
  }
  armed = null
  try {
    await acts[name](arg, b)
  } catch (x) {
    if (x.message != 'login') b.textContent = x.message
  }
}

async function boot() {
  brand = await api('brand')
  const name = brand.name.toLowerCase()
  document.title = name
  $('#brand').textContent = name
  document.documentElement.style.setProperty('--accent', brand.accent)
  $('#icon').href = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" fill="${esc(brand.accent)}"/></svg>`)
  addEventListener('hashchange', route)
  route()
}

boot()
