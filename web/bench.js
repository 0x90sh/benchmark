import {html} from './lib.js'

const LINE = '#3b2213', WOOD = '#d8994f', LIGHT = '#efbd78', DARK = '#b3733a', DEEP = '#8a5127', BLUSH = '#ee7f6b'

const post = x => html`<path d="M${x - 12} 44C${x - 13} 110 ${x - 12} 170 ${x - 14} 226H${x + 14}C${x + 12} 170 ${x + 13} 110 ${x + 12} 44z" fill="${DARK}"/>`
const hind = x => html`<path d="M${x - 15} 262L${x - 12} 300Q${x - 12} 310 ${x - 2} 310H${x + 5}Q${x + 14} 310 ${x + 14} 300L${x + 16} 262z" fill="${DEEP}"/>`
const fore = (x, lean) => html`<path d="M${x - 24} 266C${x - 24} 286 ${x - 20 - lean} 300 ${x - 24 - lean} 314Q${x - 26 - lean} 328 ${x - 12 - lean} 328H${x + 16 - lean}Q${x + 29 - lean} 328 ${x + 26 - lean} 314C${x + 22 - lean} 300 ${x + 24} 286 ${x + 24} 266z" fill="${WOOD}"/>
  <path d="M${x - 13} 282q2 16 -2 30M${x + 5} 282q2 12 0 24" class="grain"/>`
const bolt = (x, y) => html`<circle cx="${x}" cy="${y}" r="5" fill="${LIGHT}" stroke-width="4"/>`

export const bench = name => html`<svg class="bench" viewBox="0 0 480 340" aria-hidden="true">
  <ellipse class="ground" cx="240" cy="327" rx="214" ry="11"/>
  <g class="whole" stroke="${LINE}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    ${hind(134)}${hind(346)}${post(88)}${post(392)}
    <path d="M50 112C150 106 330 106 430 112C446 113 450 120 449 129C448 141 444 146 428 147C330 153 150 153 52 147C36 146 32 141 31 129C30 120 34 113 50 112z" fill="${WOOD}"/>
    <path d="M54 121C150 115 330 115 424 121" class="shine"/>
    <path d="M70 138q40 -5 84 -2M196 137q60 3 108 -1M340 137q34 -3 62 0" class="grain plank"/>
    <path d="M52 22C150 13 330 13 428 22C450 24 457 38 456 57C455 78 448 89 426 91C330 98 150 98 54 91C32 89 25 78 24 57C23 38 30 24 52 22z" fill="${WOOD}"/>
    <path d="M58 33C150 25 330 25 422 33" class="shine"/>
    <path d="M44 74q36 8 74 5M362 80q40 2 72 -8M60 60q14 -9 32 -6M398 48q18 2 30 10" class="grain"/>
    <path d="M70 58c8 -6 20 -4 20 3s-14 9 -18 3" class="grain"/>
    <g class="face">
      <ellipse cx="164" cy="68" rx="15" ry="9" class="blush"/><ellipse cx="316" cy="68" rx="15" ry="9" class="blush"/>
      <g class="open"><g class="look"><circle cx="196" cy="55" r="12"/><circle cx="284" cy="55" r="12"/><circle cx="200.5" cy="50" r="4.2" class="spark"/><circle cx="288.5" cy="50" r="4.2" class="spark"/><circle cx="192" cy="60" r="2" class="spark"/><circle cx="280" cy="60" r="2" class="spark"/></g></g>
      <path class="shut" d="M183 55q13 11 26 0M271 55q13 11 26 0"/>
      <path class="glad" d="M183 59q13 -15 26 0M271 59q13 -15 26 0"/>
      <path class="smile" d="M222 63q18 18 36 0"/>
      <path class="frown" d="M226 75q14 -12 28 0"/>
    </g>
    <path d="M52 206C150 202 330 202 428 206L464 246H16z" fill="${LIGHT}"/>
    <path d="M44 226C150 222 330 222 436 226" class="grain"/>
    <path d="M92 214q40 -3 70 0M250 213q60 -2 100 1M120 236q50 -3 110 0M300 237q50 -3 84 0" class="grain"/>
    ${fore(86, 6)}<g transform="matrix(-1 0 0 1 480 0)">${fore(86, 6)}</g>
    <path d="M30 240C150 235 330 235 450 240C466 241 472 248 471 258C470 270 465 276 450 277C330 283 150 283 30 277C15 276 10 270 9 258C8 248 14 241 30 240z" fill="${WOOD}"/>
    <path d="M34 249C150 244 330 244 446 249" class="shine"/>
    ${bolt(40, 260)}${bolt(440, 260)}
    <text x="240" y="268.5" text-anchor="middle" font-size="${Math.min(25, 560 / name.length)}" class="carved">${name}</text>
  </g>
</svg>`

export const logo = () => html`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 50" aria-hidden="true"><g stroke="${LINE}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
  <path d="M13 14h5.5v18H13zM49.5 14H55v18h-5.5z" fill="${DEEP}"/>
  <path d="M7 2.5Q34 .8 61 2.5Q64 2.7 64 5.5V15.5Q64 18.3 61 18.5Q34 20 7 18.5Q4 18.3 4 15.5V5.5Q4 2.7 7 2.5z" fill="${WOOD}"/>
  <path d="M10.5 34L7.5 48H14L17.5 34zM57.5 34L60.5 48H54L50.5 34z" fill="${DARK}"/>
  <path d="M8 27.5H60L66 33.5V36Q66 37.5 64.5 37.5H3.5Q2 37.5 2 36V33.5z" fill="${LIGHT}"/>
  <path d="M2.5 33.2H65.5" stroke-width="2"/>
  <path d="M30 12.3q4 3.8 8 0" fill="none" stroke-width="2.2"/></g>
  <circle cx="24" cy="9.8" r="2.9" fill="${LINE}"/><circle cx="44" cy="9.8" r="2.9" fill="${LINE}"/><circle cx="25" cy="8.7" r="1.1" fill="#fff"/><circle cx="45" cy="8.7" r="1.1" fill="#fff"/>
  <ellipse cx="17" cy="13.5" rx="3" ry="1.7" fill="${BLUSH}"/><ellipse cx="51" cy="13.5" rx="3" ry="1.7" fill="${BLUSH}"/>
</svg>`

addEventListener('pointermove', e => {
  const el = document.querySelector('svg.bench')
  if (!el) return
  const b = el.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height * .16, d = Math.hypot(x, y) || 1
  const far = Math.min(1, d / 260)
  el.style.setProperty('--x', `${(x / d * 7 * far).toFixed(1)}px`)
  el.style.setProperty('--y', `${(y / d * 5 * far).toFixed(1)}px`)
}, {passive: true})
