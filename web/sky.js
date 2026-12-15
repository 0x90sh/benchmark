import {Line} from './cloth.js'
import {$, html, morph, pole, words} from './lib.js'
import {nameOf} from './store.js'

const canvas = $('#line'), tip = $('#tip'), dark = matchMedia('(prefers-color-scheme: dark)')
export const line = new Line(canvas)
let scene = {flags: []}

const night = () => {
  line.night = dark.matches
  line.wake()
}
dark.addEventListener('change', night)
night()

line.onlayout = () => {
  const tags = line.flags.filter((f, i, all) => f.group && f.group != all[i - 1]?.group)
  morph($('#tags'), html`${tags.map(f => html`<span data-key="${f.group}" style="transform:translate(${Math.round(f.x - f.w / 2)}px,${Math.round(line.rows[f.row].rope(f.x) - 27)}px)">${f.group}</span>`)}`)
}

export function show(next, {size, max, rows} = {}) {
  if (next?.flags.length != scene.flags.length) tip.className = ''
  scene = next || {flags: []}
  document.body.dataset.sky = next ? size : 'none'
  morph($('#lead'), next?.lead || html``)
  if (next) fly(next.flags, {max, rows})
  if (!line.gl) morph($('#tags'), html`<div class="flat">${scene.flags.map(f => pole(f.letter, f.state))}</div>`)
}

export function fly(flags, opts) {
  line.set(flags, opts)
  const n = s => flags.filter(f => f.state == s).length
  canvas.setAttribute('aria-label', scene.label || `${n('solved')} of ${flags.length} flags flying`)
}

function over(e) {
  const b = canvas.getBoundingClientRect(), f = line.at(e.clientX - b.left, e.clientY - b.top)
  const id = f && scene.pick ? f.id : null
  if (id != line.hot) line.hot = id
  canvas.style.cursor = id && scene.pick ? 'pointer' : ''
  if (!f || scene.mute) return tip.className = ''
  const text = scene.tell ? scene.tell(f) : `${nameOf(f.id)}\n${words[f.state]}`
  const [name, sub] = text.split('\n')
  morph(tip, html`<b>${name}</b>${sub && html`<span>${sub}</span>`}`)
  const x = Math.min(Math.max(f.x, 90), b.width - 90)
  tip.style.transform = `translate(${x}px,${f.p[1] + Math.max(f.h * f.now.len, 20) + 14}px) translateX(-50%)`
  tip.className = 'on'
}

canvas.addEventListener('pointermove', over)
canvas.addEventListener('pointerleave', () => {
  line.hot = null
  tip.className = ''
})
canvas.addEventListener('click', e => {
  const b = canvas.getBoundingClientRect(), f = line.at(e.clientX - b.left, e.clientY - b.top)
  if (!f) return line.gust(.7)
  line.gust(.9, f.id)
  scene.pick?.(f.id)
})
