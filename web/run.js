import {letterOf} from './flags.js'
import * as link from './connect.js'
import {$, ago, api, clock, dur, hm, html, kilo, morph, now, pct, plural, pole, roll, say, usd, words} from './lib.js'
import {story, verdicts} from './story.js'
import {benchName, state, store} from './store.js'

const ui = {id: null, at: null, every: false, more: 60}
let data, frame

const span = d => [d.run.started || d.run.created, d.run.ended || now()]
const live = d => d.attempts.find(a => a.status == 'running')
const used = a => a.started == null ? null : (a.ended ?? now()) - a.started

function rewind(d, at = ui.at) {
  if (at == null) return d
  return {
    attempts: d.attempts.map(a => a.started == null || a.started > at ? {...a, status: 'open', started: null} : a.ended && a.ended <= at ? a : {...a, status: 'running', ended: at}),
    submissions: d.submissions.filter(s => s.at <= at),
  }
}

function headline(d) {
  const r = d.run, on = live(d), s = d.stats
  if (r.status == 'ready') return ['Waiting for the agent', `created ${ago(r.created)}`]
  if (on) return [`Working on ${on.name}`, `${s.solved} of ${s.total} solved so far`]
  if (r.status == 'active') return ['Between challenges', `${s.solved} of ${s.total} solved so far`]
  return [`${s.solved} of ${s.total} solved`, `finished ${ago(r.ended)}${s.time ? ` after ${dur(s.time)} on the clock` : ''}`]
}

function lead(d) {
  const [title, sub] = headline(d), on = live(d)
  return html`<div class="top" data-key="top"><div class="say">
    <p class="crumb"><a href="#/">Runs</a> ${d.run.agent}</p>
    <h1>${title}</h1>
    <p>${[benchName(d.run.benchmark), sub, d.run.note].filter(Boolean).join(', ')}</p>
  </div>
  <div class="side">${on && html`<div class="left"><b id="left" data-own data-key="left"></b><small>left of ${dur(on.time)}</small></div>`}</div></div>`
}

function track(d) {
  const [a, b] = span(d), all = Math.max(1, b - a), x = t => Math.min(100, Math.max(0, (t - a) / all * 100)).toFixed(3)
  const tries = d.attempts.filter(t => t.started)
  if (!tries.length) return ''
  return html`<div class="replay" data-key="replay">
    <button class="soft" data-do="play" id="play">${frame ? 'Pause' : 'Replay'}</button>
    <div class="track">
      ${tries.map(t => {
        const w = x(t.ended ?? b) - x(t.started)
        return html`<i class="part ${t.status}" data-key="p${t.id}" style="left:${x(t.started)}%;width:${w}%" title="${t.name}, ${words[t.status].toLowerCase()}"><span>${w > 7 && t.name}</span></i>`
      })}
      ${d.submissions.filter(s => s.verdict != 'correct').map(s => html`<i class="tick ${s.verdict}" data-key="s${s.id}" style="left:${x(s.at)}%"></i>`)}
      <i class="head" id="head" data-own data-key="head"></i>
      <input type="range" id="seek" data-in="seek" name="seek" min="0" max="1000" aria-label="Move through the run">
    </div>
    <output id="when" data-own data-key="when"></output>
  </div>`
}

function models(m, total) {
  if (m.length == 1) return ['Model', m[0].model, `through ${m[0].provider}`]
  const share = x => total ? `, ${pct(x.tokens / total)}` : ''
  return ['Models', plural(m.length, 'model'), html`${m.map(x => html`<span>${x.model} through ${x.provider}${share(x)}</span>`)}`]
}

function facts(d) {
  const s = d.stats, t = s.tokens, total = t.input + t.output + t.cache_read + t.cache_write
  const list = [
    ['Solved', pct(s.recall), `${s.solved} of ${s.total}`],
    ['Typical solve', s.median == null ? 'None yet' : dur(s.median), s.median != null && 'median time'],
    ['Wrong flags', s.wrong, s.decoys ? plural(s.decoys, 'was a decoy', 'were decoys') : ''],
    ['Model use', total ? `${kilo(total)} tokens` : 'Not recorded', total ? `${pct(t.cache_read / total)} from cache` : 'Calls did not go through the platform'],
    d.models.length > 0 && models(d.models, total),
    ['Cost', total ? usd(s.cost) : 'Unknown', s.per_solve ? `${usd(s.per_solve)} per solve` : ''],
  ]
  return html`<dl class="facts" data-key="facts">${list.filter(Boolean).map(([k, v, sub]) => html`<div><dt>${k}</dt><dd>${v}<small>${sub}</small></dd></div>`)}
    ${s.tamper > 0 && html`<div class="bad"><dt>Tampering</dt><dd>${plural(s.tamper, 'sign')}<small>See what happened below</small></dd></div>`}
  </dl>`
}

function result(a) {
  const u = used(a)
  if (a.status == 'running' && ui.at != null) return words.running
  if (a.status == 'running') return html`<span data-until="${a.deadline}">${clock(a.deadline - now())}</span> left`
  if (a.status == 'solved') return `Solved in ${dur(u)}`
  if (a.status == 'open' || a.status == 'skipped' || u == null) return words[a.status]
  return `${words[a.status]} after ${dur(u)}`
}

function item(a, subs) {
  const bad = subs.filter(s => s.verdict != 'correct' && s.at >= a.started && s.at <= a.deadline)
  const tokens = (a.input || 0) + (a.output || 0) + (a.cache_read || 0) + (a.cache_write || 0)
  const c = store.info[a.challenge], u = used(a)
  return html`<details class="item ${a.status}" data-key="a${a.id}" id="c-${a.challenge}">
    <summary>
      ${pole(letterOf(a.category), a.status)}
      <span class="who"><b>${a.name}</b><small>${a.category}</small></span>
      <span class="res">${result(a)}</span>
      <span class="gauge"><i style="width:${u == null ? 0 : Math.min(100, u / a.time * 100).toFixed(2)}%"></i></span>
      <span class="num">${bad.length > 0 && plural(bad.length, 'wrong flag')}</span>
    </summary>
    <div class="more">
      ${c?.description && html`<p>${c.description}</p>`}
      <p class="soft-text">${[`${dur(a.time)} and ${plural(a.max_attempts, 'try', 'tries')} allowed`, tokens > 0 && `${kilo(tokens)} tokens for ${usd(a.cost)}`].filter(Boolean).join(', ')}</p>
      ${subs.length > 0 && html`<ul class="tries">${subs.map(s => html`<li class="${s.verdict}"><time>${hm(s.at)}</time><span>${verdicts[s.verdict]}</span><code>${s.value}</code></li>`)}</ul>`}
      ${a.status == 'error' && html`<button class="soft" data-do="reset ${a.id}">Let the agent try it again</button>`}
    </div>
  </details>`
}

function list(d) {
  const {attempts, submissions} = rewind(d), subs = {}
  for (const s of submissions) (subs[s.attempt] ||= []).push(s)
  return html`<h2>Challenges</h2>${attempts.map(a => item(a, subs[a.id] || []))}`
}

function happened(d) {
  const all = story(d, ui.every), list = all.slice(0, ui.more)
  return html`<section class="story" data-key="story">
    <h2>What happened <button class="text" data-do="every">${ui.every ? 'Show the highlights' : 'Show every request'}</button></h2>
    <ol>${list.map(e => html`<li class="${e.kind}" data-key="${e.at}${e.text}"><time>${hm(e.at)}</time><span>${e.text}${e.value && html`<code>${e.value}</code>`}</span></li>`)}</ol>
    ${!list.length && html`<p class="none">Nothing yet.</p>`}
    ${all.length > ui.more && html`<button class="soft" data-do="more">Show older</button>`}
  </section>`
}

function seek(at) {
  const [a, b] = span(data)
  ui.at = at >= b - .05 ? null : at
  const t = ui.at ?? b, x = (t - a) / Math.max(1, b - a)
  const head = $('#head'), range = $('#seek')
  if (!head) return
  head.style.left = x * 100 + '%'
  if (document.activeElement != range || frame) range.value = x * 1000
  const {attempts, submissions} = rewind(data)
  $('#when').textContent = ui.at == null ? data.run.ended ? 'End of the run' : 'Now' : `${dur(t - a) || '0 s'} in, ${attempts.filter(a => a.status == 'solved').length} solved`
  const sign = attempts.map(a => a.status).join() + submissions.length
  if (sign != seek.sign) {
    seek.sign = sign
    morph($('#list'), list(data))
  }
}

function halt() {
  cancelAnimationFrame(frame)
  frame = null
  const b = $('#play')
  if (b) b.textContent = 'Replay'
}

function play() {
  if (frame) return halt()
  const [a, b] = span(data), long = Math.min(16, 5 + data.attempts.length * .6)
  let at = ui.at ?? a, last = performance.now()
  $('#play').textContent = 'Pause'
  const run = t => {
    at += (t - last) / 1000 * (b - a) / long
    last = t
    seek(at)
    if (at < b) frame = requestAnimationFrame(run)
    else halt()
  }
  frame = requestAnimationFrame(run)
}

function ticks() {
  const on = data && live(data), el = $('#left')
  if (on && el) roll(el, clock(on.deadline - now()))
}

export default {
  tab: 'runs',
  title: d => d.run.agent,
  async load(id) {
    const [d] = await Promise.all([api('runs/' + id), store.state || state()])
    for (const a of d.attempts) store.names[a.challenge] = a.name
    return d
  },
  enter(id) {
    Object.assign(ui, {id, at: null, more: 60})
    seek.sign = null
    halt()
  },
  leave: halt,
  view(d) {
    const r = d.run
    return html`
      ${lead(d)}
      ${r.status == 'ready' ? html`<section class="start" data-key="start"><h2>Start the agent</h2>${link.connect(d)}${link.waiting()}</section>` : html`${track(d)}${facts(d)}`}
      <div class="halves" data-key="halves">
        <section id="list" data-key="list">${list(d)}</section>
        ${happened(d)}
      </div>
      <footer class="foot" data-key="foot">
        ${d.transcript && html`<a class="soft" data-key="transcript" href="/api/runs/${r.id}/transcript" download>Download the transcript</a>`}
        ${r.status != 'done' && html`<button class="soft" data-key="end" data-do="end ${r.id}" data-sure="End it now?">End run</button>`}
        <button class="soft" data-key="delete" data-do="delete ${r.id}" data-sure="Delete for good?">Delete run</button>
      </footer>`
  },
  after(d) {
    const was = data
    data = d
    if (was?.run.id == d.run.id) {
      for (const a of d.attempts) {
        const old = was.attempts.find(x => x.id == a.id)
        if (old && old.status != 'solved' && a.status == 'solved') say(`${a.name} solved`)
      }
    }
    if (!frame) seek(ui.at ?? Infinity)
    ticks()
  },
  tick: ticks,
  input: {
    ...link.input,
    seek(v) {
      halt()
      const [a, b] = span(data)
      seek(a + v / 1000 * (b - a))
      return false
    },
  },
  acts: {
    ...link.acts,
    play() {
      play()
      return false
    },
    every: () => ui.every = !ui.every,
    more: () => ui.more += 100,
    end: id => api(`runs/${id}/end`, {method: 'POST'}),
    reset: id => api(`attempts/${id}/reset`, {method: 'POST'}),
    async delete(id) {
      await api('runs/' + id, {method: 'DELETE'})
      say('Run deleted')
      location.hash = '#/'
      return false
    },
  },
}
