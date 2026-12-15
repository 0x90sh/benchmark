import {letterOf} from './flags.js'
import {api, calm, dur, html, pct, plural, pole, say, sentence} from './lib.js'
import {lineup} from './sheet.js'
import {learn, limits, state, store} from './store.js'

function group(list) {
  const out = {}
  for (const c of list) (out[c.category] ||= []).push(c)
  return Object.entries(out).sort(([a], [b]) => a < b ? -1 : 1)
}

function stateOf(c) {
  if (c.kind == 'file') return ['ready', 'Ready']
  const b = c.build || 'building'
  if (b == 'ready') return ['ready', 'Ready']
  if (b == 'building') return ['busy', 'Building']
  return ['bad', 'Build failed', b.replace(/^failed: /, '')]
}

function item(c, seen) {
  const [kind, text, why] = stateOf(c), [won, all] = seen[c.id] || [0, 0]
  return html`<details class="item" data-key="${c.id}">
    <summary>
      <span class="who"><b>${c.name}</b><small>${c.kind == 'file' ? 'Files to work on' : 'Live service'}${c.source ? ', source included' : ''}</small></span>
      <span class="num">${dur(c.time || 1800)}</span>
      <span class="num">${plural(c.attempts || 10, 'try', 'tries')}</span>
      <span class="num">${all ? `${pct(won / all)} solve it` : 'Never played'}</span>
      <span class="state ${kind}">${text}</span>
    </summary>
    <div class="more">
      <p>${c.description || 'No description.'}</p>
      ${c.files.length > 0 && html`<p class="soft-text">Hands out ${c.files.join(', ')}</p>`}
      ${all > 0 && html`<p class="soft-text">Solved in ${won} of ${plural(all, 'attempt')}</p>`}
      ${why && html`<p class="bad">${why}</p>`}
      <p class="soft-text">Folder <code>${c.id}</code></p>
    </div>
  </details>`
}

const bench = b => html`<div class="row bench" data-key="b${b.id}">
  <span class="who"><b>${b.name}</b><small>${b.ids.length ? `${plural(b.ids.length, 'challenge')}, up to ${dur(limits(b))}${b.time ? `, ${dur(b.time)} each` : ''}` : 'No challenges match it yet'}</small></span>
  ${lineup(b)}
  <button class="soft" data-do="new ${b.id}" ${b.ids.length ? '' : html`disabled`}>Start a run</button>
</div>`

export default {
  tab: 'challenges',
  title: () => 'Challenges',
  async load() {
    const [st, runs] = await Promise.all([state(), api('runs')])
    const seen = {}
    for (const r of runs) for (const c of r.strip) {
      if (['open', 'running', 'skipped', 'error'].includes(c.status)) continue
      const s = seen[c.id] ||= [0, 0]
      s[0] += c.status == 'solved'
      s[1]++
    }
    return {st, seen}
  },
  scene({st}) {
    const cats = group(st.challenges), busy = st.challenges.filter(c => stateOf(c)[0] == 'busy').length
    return {
      mute: !cats.length,
      flags: cats.map(([name]) => ({id: name, key: 'cat-' + name, state: 'solved', letter: letterOf(name)})),
      label: cats.map(([name]) => name).join(', '),
      tell: f => `${sentence(f.id)}\n${plural(st.challenges.filter(c => c.category == f.id).length, 'challenge')}`,
      pick: id => document.getElementById('cat-' + id)?.scrollIntoView({behavior: calm ? 'auto' : 'smooth'}),
      lead: html`<div class="say">
        <h1>${cats.length ? `${plural(st.challenges.length, 'challenge')} in ${plural(cats.length, 'category', 'categories')}` : 'No challenges yet'}</h1>
        <p>${busy ? `${plural(busy, 'service')} still building. They can be played as soon as they are ready.` : cats.length ? 'Every category flies its own signal flag.' : 'Drop a folder with a challenge.yml into the challenges folder, then reload.'}</p>
      </div>
      <div class="side"><button class="soft" data-do="reload">Reload from disk</button></div>`,
    }
  },
  view({st, seen}) {
    return html`
      ${st.errors.length > 0 && html`<section class="notice" data-key="errors"><h2>${plural(st.errors.length, 'problem')} while loading</h2><ul>${st.errors.map(e => html`<li>${e}</li>`)}</ul></section>`}
      ${group(st.challenges).map(([name, list]) => html`<section id="cat-${name}" data-key="cat-${name}">
        <h2 class="cat">${pole(letterOf(name), 'solved')}${sentence(name)} <small>${list.length}</small></h2>
        ${list.map(c => item(c, seen))}
      </section>`)}
      <section data-key="benches"><h2>Benchmarks</h2>
        <p class="soft-text">A benchmark is a set of challenges an agent plays in one run.</p>
        ${st.benchmarks.map(bench)}
        ${!st.benchmarks.length && html`<p class="none">No benchmarks yet. Add a small file to the benchmarks folder, then reload.</p>`}
      </section>`
  },
  acts: {
    async reload() {
      const st = learn(await api('reload', {method: 'POST'}))
      say(st.errors.length ? `Reloaded with ${plural(st.errors.length, 'problem')}` : `${plural(st.challenges.length, 'challenge')} loaded`)
    },
  },
}
