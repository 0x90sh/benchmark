import {beasts, small} from './beasts.js'

const R = '#d0342a', B = '#1c4f9f', Y = '#f4bd1b', K = '#1f252b', W = '#f6f4ed'

const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`
const all = box(0, 0, 60, 60)
const cross = box(24, 0, 12, 60) + box(0, 24, 60, 12)
const saltire = 'M0 0H9L30 21L51 0H60V9L39 30L60 51V60H51L30 39L9 60H0V51L21 30L0 9z'
const checks = Array.from({length: 8}, (_, i) => box((i % 2 * 2 + 1 - (i >> 1) % 2) * 15, (i >> 1) * 15, 15, 15)).join('')
const bends = [12, 36, 60, 84, 108].map(c => `M${c} 0h12L0 ${c + 12}v-12z`).join('')

// international code of signals, one drawing per letter on a 60 by 60 field
const signals = {
  a: [[W, box(0, 0, 30, 60)], [B, 'M30 0H60L46 30L60 60H30z']],
  b: [[R, 'M0 0H60L46 30L60 60H0z']],
  c: [[B, all], [W, box(0, 12, 60, 36)], [R, box(0, 24, 60, 12)]],
  d: [[Y, all], [B, box(0, 15, 60, 30)]],
  e: [[B, all], [R, box(0, 30, 60, 30)]],
  f: [[W, all], [R, 'M30 0L60 30L30 60L0 30z']],
  g: [[Y, all], [B, box(10, 0, 10, 60) + box(30, 0, 10, 60) + box(50, 0, 10, 60)]],
  h: [[W, all], [R, box(30, 0, 30, 60)]],
  i: [[Y, all], [K, 'M30 15a15 15 0 1 0 .01 0z']],
  j: [[B, all], [W, box(0, 20, 60, 20)]],
  k: [[Y, all], [B, box(30, 0, 30, 60)]],
  l: [[Y, all], [K, box(30, 0, 30, 30) + box(0, 30, 30, 30)]],
  m: [[B, all], [W, saltire]],
  n: [[B, all], [W, checks]],
  o: [[Y, all], [R, 'M0 0H60V60z']],
  p: [[B, all], [W, box(20, 20, 20, 20)]],
  q: [[Y, all]],
  r: [[R, all], [Y, cross]],
  s: [[W, all], [B, box(20, 20, 20, 20)]],
  t: [[W, all], [R, box(0, 0, 20, 60)], [B, box(40, 0, 20, 60)]],
  u: [[W, all], [R, box(0, 0, 30, 30) + box(30, 30, 30, 30)]],
  v: [[W, all], [R, saltire]],
  w: [[B, all], [W, box(10, 10, 40, 40)], [R, box(20, 20, 20, 20)]],
  x: [[W, all], [B, cross]],
  y: [[Y, all], [R, bends]],
  z: [[K, 'M0 0L30 30L0 60z'], [Y, 'M0 0H60L30 30z'], [B, 'M60 0V60L30 30z'], [R, 'M0 60L30 30L60 60z']],
}

const draw = letter => signals[letter] || [[W, all], [K, box(0, 25, 60, 10)]]
const shapes = letter => draw(letter).map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')

export const symbols = () => `<svg width="0" height="0" aria-hidden="true">${[...Object.keys(signals), '0'].map(k => `<symbol id="flag-${k}" viewBox="0 0 60 60">${shapes(k)}</symbol>`).join('')}${beasts.map(k => `<symbol id="flag-${k}" viewBox="0 0 60 60">${small(k)}</symbol>`).join('')}</svg>`

const letters = {reversing: 'rev', reverse: 'rev', binary: 'pwn', exploitation: 'pwn', cryptography: 'crypto'}

// categories without their own beast fly the next free letter of the signal code
export function letterOf(category) {
  if (!category) return '0'
  const name = category.toLowerCase()
  if (beasts.includes(name)) return name
  return letters[name] ||= [...name, ...Object.keys(signals)].find(k => signals[k] && !Object.values(letters).includes(k)) || '0'
}
