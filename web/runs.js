import {letterOf} from './flags.js'
import {ago, api, dur, html, mini, plural, pole, usd} from './lib.js'
import {benchName, nameOf, state, store} from './store.js'

const ui = {q: '', bench: '', more: 40}

export const working = r => r.strip.find(c => c.status == 'running')

export function flagsOf(strip) {
  return strip.map(c => {
    const category = store.info[c.id]?.category
    return {id: c.id, state: c.status, letter: letterOf(category), group: category}
  })
}

export const legend = () => html`<ul class="legend">
  <li>${pole('r', 'open')}Not tried</li>
  <li>${pole('r', 'running')}Working</li>
  <li>${pole('r', 'solved')}Solved</li>
  <li>${pole('r', 'timeout')}Not solved</li>
</ul>`

function pick(list) {
  return list.find(working) || list.find(r => r.status == 'done' && r.solved) || list.find(r => r.status != 'ready') || list[0]
}

function lead(r) {
  const on = working(r)
  const title = on ? `${r.agent} is working on ${nameOf(on.id)}`
    : r.status == 'ready' ? `${r.agent} has not called in yet`
    : r.status == 'active' ? `${r.agent} is between challenges`
    : `${r.agent} solved ${r.solved} of ${r.total}`
  const facts = [
    benchName(r.benchmark),
    on || r.status == 'active' ? `${r.solved} of ${r.total} solved so far` : ago(r.ended || r.created),
    r.time > 0 && `${dur(r.time)} on the clock`,
  ]
  return html`<div class="say">
    <h1>${title}</h1>
    <p>${facts.filter(Boolean).join(', ')}</p>
  </div>
  <div class="side"><a class="go" href="#/run/${r.id}">${on ? 'Watch live' : 'Open run'}</a>${legend()}</div>`
}

const empty = () => html`<div class="say">
  <h1>No runs yet</h1>
  <p>Pick a benchmark, name your agent and start it with one command. Its flags go up here as it solves.</p>
</div>
<div class="side"><button class="go" data-do="new">Start the first run</button></div>`

function row(r) {
  const on = working(r)
  const sub = r.status == 'ready' ? `created ${ago(r.created)}` : r.status == 'done' ? ago(r.ended || r.created) : on ? `working on ${nameOf(on.id)}` : `started ${ago(r.started)}`
  return html`<a class="row run" href="#/run/${r.id}" data-key="r${r.id}" data-warm="run/${r.id}">
    <span class="who"><b>${r.agent}</b><small>${[benchName(r.benchmark), sub, r.note].filter(Boolean).join(', ')}</small></span>
    ${mini(r.strip, store.info)}
    <span class="num big"><b>${r.solved}</b> of ${r.total}</span>
    <span class="num">${r.time ? dur(r.time) : ''}</span>
    <span class="num">${r.cost ? usd(r.cost) : ''}</span>
    <span class="warn">${r.tamper > 0 && plural(r.tamper, 'tamper sign')}</span>
  </a>`
}

const group = (title, list, total = list.length) => list.length > 0 && html`<section data-key="${title}">
  <h2>${title} <small>${total}</small></h2>
  <div class="list" data-plate>
    <i class="plate" data-key="plate" data-own></i>
    <div class="run cols" data-key="cols"><span>Agent</span><span>Challenges</span><span class="num">Solved</span><span class="num">Time used</span><span class="num">Cost</span><span></span></div>
    ${list.map(row)}
  </div>
</section>`

export default {
  tab: 'runs',
  title: () => 'Runs',
  async load() {
    const [runs] = await Promise.all([api('runs'), state()])
    return runs
  },
  scene(runs) {
    const r = runs.length && pick(runs)
    if (r) return {flags: flagsOf(r.strip), lead: lead(r), href: `#/run/${r.id}`}
    const ids = store.state.benchmarks[0]?.ids || []
    return {flags: flagsOf(ids.map(id => ({id, status: 'open'}))), lead: empty()}
  },
  view(runs) {
    if (!runs.length) return html``
    const benches = [...new Set(runs.map(r => r.benchmark))]
    const q = ui.q.toLowerCase()
    const hits = runs.filter(r => (!ui.bench || r.benchmark == ui.bench) && (!q || `${r.agent} ${r.note}`.toLowerCase().includes(q)))
    const by = s => hits.filter(r => r.status == s)
    const done = by('done')
    return html`<div class="tools">
      <input type="search" name="q" data-in="find" aria-label="Find a run" placeholder="Find an agent or a note">
      ${benches.length > 1 && html`<div class="choice" role="group" aria-label="Benchmark">
        ${['', ...benches].map(b => html`<button data-do="bench ${b}" aria-pressed="${ui.bench == b}">${b ? benchName(b) : 'All benchmarks'}</button>`)}
      </div>`}
    </div>
    ${group('Live now', by('active').filter(working))}
    ${group('Between challenges', by('active').filter(r => !working(r)))}
    ${group('Waiting for the agent', by('ready'))}
    ${group('Finished', done.slice(0, ui.more), done.length)}
    ${done.length > ui.more && html`<button class="soft" data-do="more">Show ${Math.min(40, done.length - ui.more)} more</button>`}
    ${!hits.length && html`<p class="none">Nothing matches. <button class="text" data-do="clear">Clear the filter</button></p>`}`
  },
  input: {find: v => ui.q = v},
  acts: {
    bench: (b = '') => ui.bench = b,
    more: () => ui.more += 40,
    clear() {
      ui.q = ui.bench = ''
      const i = document.querySelector('[data-in=find]')
      if (i) i.value = ''
    },
  },
}
