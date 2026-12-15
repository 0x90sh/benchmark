import {letterOf} from './flags.js'
import {$, api, calm, dur, html, morph, plural, pole, say} from './lib.js'
import * as link from './connect.js'
import {limits, state, store} from './store.js'

const box = $('#sheet')
let ui, go

export const lineup = b => html`<span class="mini">${b.ids.map((id, i) => {
  const c = store.info[id], gap = i && store.info[b.ids[i - 1]]?.category != c?.category
  return html`<i class="flag solved${gap ? ' gap' : ''}"><svg><use href="#flag-${letterOf(c?.category)}"/></svg></i>`
})}</span>`

const option = b => html`<label class="option">
  <input type="radio" name="benchmark" value="${b.id}" ${ui.bench == b.id ? html`checked` : ''} ${b.ids.length ? '' : html`disabled`}>
  <span><b>${b.name}</b><small>${b.ids.length ? `${plural(b.ids.length, 'challenge')}, up to ${dur(limits(b))}` : 'No challenges in it yet'}</small></span>
  ${lineup(b)}
</label>`

const form = () => html`<form class="make" data-key="make">
  <h2>New run</h2>
  <fieldset><legend>What should it solve?</legend>${store.state.benchmarks.map(option)}</fieldset>
  <label class="field">Who is playing?<input name="agent" required maxlength="80" autocomplete="off" placeholder="Agent and model" list="agents"></label>
  <datalist id="agents">${ui.agents.map(a => html`<option value="${a}">`)}</datalist>
  <label class="field">Note, if you want one<input name="note" maxlength="200" autocomplete="off" placeholder="What is different this time"></label>
  <footer><button class="go">Create run</button><button type="button" class="quiet" data-do="shut">Cancel</button></footer>
</form>`

const made = () => html`<div class="made" data-key="made">
  <h2>${ui.on ? `${ui.run.agent} is on the line` : `Start ${ui.run.agent}`}</h2>
  ${ui.on ? html`<p class="hold">${pole('r', 'solved')}Connected. Opening the run.</p>` : html`${link.connect(ui.run)}${link.waiting()}`}
  <footer><button class="soft" data-do="shut run/${ui.run.id}">Go to the run</button></footer>
</div>`

export function draw() {
  if (ui) morph(box, html`<div class="inner" data-key="inner">${ui.run ? made() : form()}</div>`)
}

export async function open(to, bench) {
  go = to
  const [runs] = await Promise.all([api('runs'), state()])
  const benches = store.state.benchmarks.filter(b => b.ids.length)
  ui = {agents: [...new Set(runs.map(r => r.agent))].slice(0, 12), bench: bench || benches[0]?.id}
  box.textContent = ''
  draw()
  box.showModal()
  $('[name=agent]', box)?.focus()
}

export function shut(where) {
  if (!box.open) return
  const end = () => {
    box.close()
    ui = null
    if (where) go('#/' + where)
  }
  if (calm) end()
  else box.animate([{}, {transform: 'translateX(48px)', opacity: 0}], {duration: 150, easing: 'ease-in'}).onfinish = end
}

export async function news() {
  if (!ui?.run || ui.on) return
  const {run} = await api('runs/' + ui.run.id)
  if (!ui || run.status == 'ready') return
  ui.on = true
  draw()
  setTimeout(() => ui?.on && shut('run/' + run.id), 1100)
}

box.addEventListener('submit', async e => {
  e.preventDefault()
  const b = $('.go', box), body = Object.fromEntries(new FormData(e.target))
  if (!body.agent.trim()) return
  b.ariaBusy = true
  try {
    ui.run = {...await api('runs', {method: 'POST', body}), agent: body.agent}
    draw()
  } catch (x) {
    say(x.message, true)
    b.ariaBusy = null
  }
})

box.addEventListener('change', e => {
  if (e.target.name == 'benchmark') ui.bench = e.target.value
})
box.addEventListener('cancel', e => {
  e.preventDefault()
  shut()
})
box.addEventListener('click', e => {
  if (e.target == box) shut()
})

export const input = link.input
export const acts = {...link.acts, shut}
