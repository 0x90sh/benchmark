import {api, hm, html, plural} from './lib.js'
import {tell} from './story.js'
import {state, store} from './store.js'

function day(t) {
  const d = new Date(t * 1000), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5)
  return days == 0 ? 'Today' : days == 1 ? 'Yesterday' : d.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})
}

function fold(list) {
  const out = []
  for (const e of list) {
    const last = out.at(-1)
    if (last && last.text == e.text && day(last.at) == day(e.at)) last.n++
    else out.push({...e, n: 1})
  }
  return out
}

export default {
  tab: 'activity',
  title: () => 'Activity',
  async load() {
    const [d] = await Promise.all([api('log'), store.state || state()])
    return d
  },
  view(d) {
    const days = {}
    for (const e of fold(d.events.toReversed().map(tell).filter(e => e.text))) (days[day(e.at)] ||= []).push(e)
    return html`<h1>Activity</h1>
      <p class="soft-text">Sign ins, deleted runs, and signs of tampering that could not be tied to a run.</p>
      ${d.tamper > 0 && html`<section class="notice" data-key="warn"><h2>${plural(d.tamper, 'sign')} of tampering</h2><p>Something touched the challenge containers or the planted files while no agent was playing. If that was not you, look at who can reach this machine.</p></section>`}
      ${Object.entries(days).map(([name, list]) => html`<section class="story" data-key="${name}"><h2>${name}</h2>
        <ol>${list.map(e => html`<li class="${e.kind}" data-key="${e.at}"><time>${hm(e.at)}</time><span>${e.text}${e.n > 1 && html`<small>${e.n} times</small>`}</span></li>`)}</ol>
      </section>`)}
      ${!d.events.length && html`<p class="none">Nothing yet.</p>`}
      <footer class="foot" data-key="foot"><a class="soft" href="/api/export" download="benchmark.json">Download all results</a></footer>`
  },
}
