import {letterOf} from './flags.js'
import {$, api, dur, html, mini, pct, plural, usd} from './lib.js'
import {benchName, nameOf, state, store} from './store.js'

const ui = {agent: null}

function curve(d, agent, end) {
  const runs = d.matrix.filter(r => r.agent == agent), n = d.challenges.length * runs.length
  const secs = runs.flatMap(r => Object.values(r.cells)).filter(c => c.status == 'solved').map(c => c.secs).sort((a, b) => a - b)
  const pts = [[0, 0]]
  secs.forEach((s, i) => pts.push([s, i / n], [s, (i + 1) / n]))
  pts.push([end, secs.length / n])
  return {agent, secs, n, path: 'M' + pts.map(([x, y]) => `${(x / end * 1000).toFixed(1)} ${(400 - y * 400).toFixed(1)}`).join('L'), share: secs.length / n}
}

function chart(d, focus) {
  const all = d.matrix.flatMap(r => Object.values(r.cells)).filter(c => c.status == 'solved').map(c => c.secs)
  if (!all.length) return ''
  const end = Math.max(...all) * 1.06, lines = d.agents.map(a => curve(d, a.agent, end))
  const step = [1, 2, 5, 10, 30, 60, 300, 600, 900, 1800, 3600, 7200].find(s => end / s <= 6) || 14400
  const marks = Array.from({length: Math.floor(end / step) + 1}, (_, i) => i * step)
  d.end = end
  d.lines = lines
  return html`<section data-key="chart">
    <h2>How fast the solves come</h2>
    <p class="soft-text">Share of all challenges solved within a given time. Higher and further left is better.</p>
    <div class="chart" id="chart">
      <svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
        ${[0, 100, 200, 300, 400].map(y => html`<path class="grid" d="M0 ${y}H1000"/>`)}
        ${lines.map(l => html`<path data-key="${l.agent}" class="${l.agent == focus ? 'curve on' : 'curve'}" pathLength="1" d="${l.path}"/>`)}
      </svg>
      <b class="tag" data-key="tag" style="top:${(100 - lines.find(l => l.agent == focus).share * 100).toFixed(1)}%">${focus}</b>
      ${[0, .25, .5, .75, 1].map(y => html`<span class="y" style="bottom:${y * 100}%">${pct(y)}</span>`)}
      ${marks.map(x => html`<span class="x" style="left:${x / end * 100}%">${x ? dur(x) : 'Start'}</span>`)}
      <i class="rule" id="rule" data-own data-key="rule"></i>
      <div class="read" id="read" data-own data-key="read"></div>
    </div>
  </section>`
}

function share(d, agent) {
  const runs = d.matrix.filter(r => r.agent == agent)
  return html`<span class="mini wide">${d.challenges.map((id, i) => {
    const won = runs.filter(r => r.cells[id]?.status == 'solved').length / runs.length
    const gap = i && store.info[d.challenges[i - 1]]?.category != store.info[id]?.category
    return html`<i class="flag solved${gap ? ' gap' : ''}" style="opacity:${(.12 + won * .88).toFixed(2)}" title="${nameOf(id)}, solved in ${pct(won)} of runs"><svg aria-hidden="true"><use href="#flag-${letterOf(store.info[id]?.category)}"/></svg></i>`
  })}</span>`
}

const row = (d, a, i, focus) => html`<button class="row rank" data-do="focus ${i}" aria-pressed="${a.agent == focus}" data-key="${a.agent}">
  <span class="place">${i + 1}</span>
  <span class="who"><b>${a.agent}</b><small>${plural(a.runs, 'run')}${a.tamper ? html`, <em class="warn">${plural(a.tamper, 'tamper sign')}</em>` : ''}</small></span>
  ${share(d, a.agent)}
  <span class="num big"><b>${+a.solved.toFixed(1)}</b> of ${d.challenges.length}</span>
  <span class="num">${a.median == null ? '' : dur(a.median)}</span>
  <span class="num">${+a.wrong.toFixed(1)}</span>
  <span class="num">${a.cost ? usd(a.cost) : ''}</span>
</button>`

const run = r => html`<a class="row each" href="#/run/${r.run}" data-key="m${r.run}" data-warm="run/${r.run}">
  <span class="who"><b>${r.agent}</b></span>
  ${mini(Object.values(r.cells))}
  <span class="num big"><b>${Object.values(r.cells).filter(c => c.status == 'solved').length}</b> solved</span>
</a>`

export default {
  tab: 'compare',
  title: () => 'Compare',
  async load(b) {
    await state()
    const list = store.state.benchmarks
    const id = b || store.last || list[0]?.id
    if (!id) return {none: true}
    store.last = id
    return {...await api('board/' + encodeURIComponent(id)), id}
  },
  view(d) {
    if (d.none) return html`<h1>Compare</h1><p class="none">There are no benchmarks yet. Add one to the benchmarks folder, then reload it from the Challenges page.</p>`
    const tabs = html`<div class="choice" role="group" aria-label="Benchmark">${store.state.benchmarks.map(b => html`<a href="#/compare/${encodeURIComponent(b.id)}" data-warm="compare/${b.id}" ${b.id == d.id ? html`aria-current="page"` : ''}>${b.name}</a>`)}</div>`
    const top = html`<h1>Compare agents</h1>${tabs}`
    const other = d.other > 0 && html`<p class="soft-text">${plural(d.other, 'older run')} played a different set of challenges and ${d.other == 1 ? 'is' : 'are'} left out, so the comparison stays fair.</p>`
    if (!d.agents.length) return html`${top}${other}<p class="none">Nobody has played ${benchName(d.id)} yet. <button class="text" data-do="new ${d.id}">Start a run</button></p>`
    const focus = d.agents.some(a => a.agent == ui.agent) ? ui.agent : d.agents[0].agent
    return html`${top}
      <section data-key="board">
        <p class="soft-text">Ranked by challenges solved, then by typical solve time, then by fewest wrong flags. Brighter flags were solved more often.</p>
        ${other}
        <div class="list" data-plate><i class="plate" data-key="plate" data-own></i>
          <div class="rank cols" data-key="cols"><span></span><span>Agent</span><span>Challenges</span><span class="num">Solved per run</span><span class="num">Typical solve</span><span class="num">Wrong flags</span><span class="num">Cost per run</span></div>
          ${d.agents.map((a, i) => row(d, a, i, focus))}
        </div>
      </section>
      ${chart(d, focus)}
      <section data-key="runs"><h2>Every run <small>${d.matrix.length}</small></h2>
        <div class="list" data-plate><i class="plate" data-key="plate2" data-own></i>${d.matrix.toReversed().slice(0, 60).map(run)}</div>
      </section>`
  },
  after(d) {
    const el = $('#chart')
    store.board = d
    if (!el || el.ready) return
    el.ready = true
    const read = $('#read'), rule = $('#rule')
    el.addEventListener('pointerleave', () => el.classList.remove('on'))
    el.addEventListener('pointermove', e => {
      const now = store.board, b = el.getBoundingClientRect(), x = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), t = x * now.end
      const list = now.lines.map(l => [l.agent, l.secs.filter(s => s <= t).length / l.n]).sort((a, b) => b[1] - a[1]).slice(0, 8)
      rule.style.left = x * 100 + '%'
      read.replaceChildren(...[['Within ' + (dur(t) || '0 s'), ''], ...list.map(([a, v]) => [a, pct(v)])].map(([k, v]) => {
        const p = document.createElement('p'), s = document.createElement('b')
        s.textContent = v
        p.append(k, s)
        return p
      }))
      read.style.left = x * 100 + '%'
      read.style.translate = x > .6 ? 'calc(-100% - 14px)' : '14px'
      el.classList.add('on')
    })
  },
  acts: {
    focus: (i, d) => ui.agent = d.agents[i].agent,
  },
}
