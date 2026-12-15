const INK = '#12222b', CREAM = '#f5eedd', RED = '#cf3327', GOLD = '#f2b51d', BLUE = '#1b4a94', DEEP = '#123567'
const TAU = Math.PI * 2, {sin, cos, hypot, abs, round, PI} = Math

const f = n => +n.toFixed(1)
const at = (x, y, r, a) => [x + cos(a) * r, y + sin(a) * r]
const line = pts => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')
const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`
const ink = (w, c = INK, more = '') => `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}`
const dot = (x, y, r, fill, extra = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${extra}/>`
const flip = s => s + `<g transform="matrix(-1 0 0 1 600 0)">${s}</g>`
const each = (n, fn) => Array.from({length: n}, (_, i) => fn(i)).join('')

function dice(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

function spline(pts, n = 14) {
  const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[i - 1] || pts[i], pts[i], pts[i + 1], pts[i + 2] || pts[i + 1]]
    for (let k = 0; k < n; k++) {
      const t = k / n, q = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)
      out.push([q(0), q(1)])
    }
  }
  return [...out, pts.at(-1)]
}

const normal = (pts, i) => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]
}

// a tapered limb with bands, the building block for legs, claws and feelers
function limb(joints, widths, fill, bands = [], stroke = 5) {
  const pts = spline(joints), n = pts.length - 1
  const w = i => {
    const t = i / n * (widths.length - 1), k = Math.min(widths.length - 2, t | 0)
    return widths[k] + (widths[k + 1] - widths[k]) * (t - k)
  }
  const side = s => pts.map((p, i) => (([x, y]) => [p[0] + x * w(i) * s, p[1] + y * w(i) * s])(normal(pts, i)))
  const left = side(1), right = side(-1)
  return path(line([...left, ...right.reverse()]) + 'z', fill, ink(stroke)) + bands.map(([from, to, c]) => {
    const a = round(from * n), b = round(to * n)
    return path(line([...left.slice(a, b + 1), ...right.slice(n - b, n - a + 1)]) + 'z', c)
  }).join('')
}

function gear(x, y, r, teeth, fill, {spokes = 5, hole = .24, turn = 0} = {}) {
  const pts = []
  for (let i = 0; i < teeth; i++) {
    const a = turn + i / teeth * TAU, s = TAU / teeth
    pts.push(at(x, y, r, a), at(x, y, r, a + s * .28), at(x, y, r * 1.17, a + s * .38), at(x, y, r * 1.17, a + s * .66), at(x, y, r, a + s * .76))
  }
  const windows = each(spokes, i => {
    const a = turn + i / spokes * TAU, b = a + TAU / spokes, g = .17, p = [at(x, y, r * .42, a + g * 1.6), at(x, y, r * .78, a + g), at(x, y, r * .78, b - g), at(x, y, r * .42, b - g * 1.6)]
    return path(`M${p[0].map(f)}L${p[1].map(f)}A${f(r * .78)} ${f(r * .78)} 0 0 1 ${p[2].map(f)}L${p[3].map(f)}A${f(r * .42)} ${f(r * .42)} 0 0 0 ${p[0].map(f)}z`, INK)
  })
  return path(line(pts) + 'z', fill, ink(4)) + windows + dot(x, y, r * hole, INK) + dot(x, y, r * hole * .5, fill)
}

function web() {
  const r = dice(11), hub = [292, 322], moon = [405, 205, 168], n = 27
  const turn = Array.from({length: n}, (_, i) => (i + (r() - .5) * .34) / n * TAU)
  const ring = k => 40 + 17.5 * k * (1 + k * .021)
  const torn = (i, k) => i >= 8 && i <= 11 && k >= 8 - abs(i - 9.5) && k <= 15 + (i % 2)
  let threads = '', dew = ''
  for (let i = 0; i < n; i++) {
    const a = turn[i], cut = i >= 9 && i <= 11
    threads += line([hub, at(...hub, cut ? ring(7) : 640, a)])
    if (cut) threads += line([at(...hub, ring(16), a), at(...hub, 640, a)])
  }
  for (let k = 0; k < 21; k++) for (let i = 0; i < n; i++) {
    if (torn(i, k)) continue
    const a = turn[i], b = i == n - 1 ? turn[0] + TAU : turn[i + 1], p = at(...hub, ring(k), a), q = at(...hub, ring(k), b), c = at(...hub, ring(k) * .9, (a + b) / 2)
    threads += `M${p.map(f)}Q${c.map(f)} ${q.map(f)}`
    if (r() < .2 && k > 2) dew += dot(...p, 2.4 + r() * 3.6, CREAM) + dot(p[0] - 1, p[1] - 1.4, 1.1, '#fff')
  }
  const loose = [[9, 7, 46, -14], [10, 7, 62, 10], [11, 7, 40, 22], [8, 12, 54, 8], [12, 11, 48, -10]]
    .map(([i, k, l, s]) => (([x, y]) => `M${f(x)} ${f(y)}c${s} ${l * .3} ${-s * 1.4} ${l * .7} ${s * .5} ${l}`)(at(...hub, ring(k), turn[i]))).join('')
  const hairs = (x, y, rx, ry) => each(13, i => (a => path(line([[x + cos(a) * rx, y + sin(a) * ry], [x + cos(a) * (rx + 9), y + sin(a) * (ry + 9)]]), 'none', ink(2.4)))(-PI * .92 + i / 12 * PI * .84))
  const band = [[.2, .25, CREAM], [.46, .51, CREAM], [.7, .75, CREAM]]
  const legs = flip([
    limb([[322, 372], [384, 404], [408, 486], [380, 572]], [10, 12, 8, 2.5], RED, band),
    limb([[326, 360], [416, 356], [478, 430], [494, 528]], [10, 12, 8, 2.5], RED, band),
    limb([[326, 348], [398, 318], [448, 338], [480, 388]], [9, 10, 7, 2.5], RED, band),
    limb([[320, 336], [392, 268], [438, 178], [498, 84]], [10, 12, 8, 2.5], RED, band),
  ].join('')).replaceAll('600 0)', '584 0)')
  const drop = (x, y, w, h) => `M${x} ${y - h}C${x + w} ${y - h * .2} ${x + w} ${y + h} ${x} ${y + h}S${x - w} ${y - h * .2} ${x} ${y - h}z`
  const cross = [drop(292, 206, 8, 14), drop(292, 246, 9, 17), drop(292, 288, 7, 13), drop(268, 240, 8, 8), drop(316, 240, 8, 8)].join('')
  return `<rect width="600" height="600" fill="${DEEP}"/>
    ${each(34, i => dot(r() * 600, r() * 600, .8 + r() * 1.8, CREAM, 'opacity=".7"'))}
    ${each(7, i => dot(moon[0], moon[1], moon[2] + 12 + i * 15, 'none', ink(1.6, GOLD, `opacity="${.5 - i * .065}"`)))}
    ${dot(...moon, GOLD)}
    ${[[345, 130, 22], [470, 170, 30], [430, 288, 20], [500, 262, 12], [372, 292, 11], [420, 105, 12]].map(([x, y, s]) => dot(x, y, s, '#dc9c11') + path(`M${x - s * .8} ${y + s * .5}A${s} ${s} 0 0 0 ${x + s * .8} ${y + s * .5}`, 'none', ink(2, '#b97d06'))).join('')}
    <clipPath id="moon">${dot(...moon, '#000')}</clipPath>
    ${path(threads, 'none', ink(1.9, CREAM, 'opacity=".92"'))}${path(loose, 'none', ink(1.9, CREAM))}
    <g clip-path="url(#moon)">${dot(...moon, GOLD)}${path(threads, 'none', ink(2.1, DEEP))}</g>${dew}
    ${legs}${hairs(292, 246, 60, 74)}
    <ellipse cx="292" cy="246" rx="60" ry="74" fill="${RED}" ${ink(6)}/>
    ${path('M318 184C352 214 352 280 320 308C344 272 342 218 318 184z', '#8f1d16')}
    ${each(6, i => path(`M${246 + i * 3} ${262 + i * 8}q10 ${9 - i * .5} 22 ${10 - i}`, 'none', ink(2.2, '#8f1d16')))}
    ${path(cross, CREAM, ink(2))}
    ${path('M262 330C262 312 322 312 322 330C332 372 314 400 292 400S252 372 262 330z', '#a3251b', ink(6))}
    ${path('M292 324v34M276 334l8 20M308 334l-8 20', 'none', ink(2.6, '#6d140e'))}
    ${dot(281, 385, 6, CREAM, ink(2.5)) + dot(303, 385, 6, CREAM, ink(2.5)) + dot(270, 376, 3.4, CREAM) + dot(314, 376, 3.4, CREAM) + dot(282, 386.5, 2.4, INK) + dot(302, 386.5, 2.4, INK)}
    ${path('M282 399c-6 10-4 18 2 24M302 399c6 10 4 18-2 24', 'none', ink(7)) + path('M282 399c-6 10-4 18 2 24M302 399c6 10 4 18-2 24', 'none', ink(3, RED))}`
}

function crypto() {
  const n = 840, turns = 3, lobes = 5, R = 177, A = 71
  const pts = Array.from({length: n}, (_, i) => {
    const t = i / n * TAU - .12, r = R + A * cos(lobes * t / turns * turns)
    return [300 + r * cos(turns * t), 300 + r * sin(turns * t), sin(lobes * t)]
  })
  const wide = i => {
    const t = i / n
    return t > .84 ? 22 * (1 - (t - .84) / .16) ** .7 + 2 : t < .03 ? 16 + t / .03 * 6 : 22
  }
  const size = 6, chunks = []
  for (let i = 0; i < n - size; i += size) {
    const part = pts.slice(Math.max(0, i - 1), i + size + 2), mid = pts[i + size / 2], w = wide(i + size / 2), [nx, ny] = normal(pts, i + size / 2)
    const d = line(part), k = i / size
    const scale = [-.62, -.2, .22, .64].map((s, j) => {
      const [x, y] = [mid[0] + nx * w * s, mid[1] + ny * w * s], [tx, ty] = [ny, -nx], g = (j + k) % 2 ? 2.4 : -1.6
      return `M${f(x - nx * w * .19 + tx * g)} ${f(y - ny * w * .19 + ty * g)}Q${f(x + tx * (g + 6))} ${f(y + ty * (g + 6))} ${f(x + nx * w * .19 + tx * g)} ${f(y + ny * w * .19 + ty * g)}`
    }).join('')
    const mark = k % 14 < 7
    chunks.push({z: mid[2], s: path(d, 'none', `stroke="${INK}" stroke-width="${f(w * 2 + 13)}"`)
      + path(d, 'none', `stroke="${mark ? GOLD : CREAM}" stroke-width="${f(w * 2)}"`)
      + path(line(part.map(p => [p[0] - nx * w * .74, p[1] - ny * w * .74])), 'none', `stroke="${mark ? '#b97d06' : '#cdbf9c'}" stroke-width="${f(w * .5)}"`)
      + path(scale, 'none', ink(1.9, INK, 'opacity=".78"'))})
  }
  const over = chunks.sort((a, b) => a.z - b.z).map(c => c.s).join('')
  const [hx, hy] = pts[4], a = Math.atan2(pts[0][1] - pts[14][1], pts[0][0] - pts[14][0]) * 180 / PI
  const head = `<g transform="translate(${f(hx)} ${f(hy)}) rotate(${f(a)}) scale(1.12)">
    ${path('M-16 -25C8 -36 46 -34 70 -16C80 -8 82 -2 78 1L30 4L78 7C80 12 70 22 56 27C30 35 4 33 -16 25z', CREAM, ink(6))}
    ${path('M-16 -25C8 -36 46 -34 70 -16C58 -22 20 -24 -16 -12z', GOLD)}
    ${path('M30 4L70 2M30 4L70 7', 'none', ink(4))}
    ${path('M52 3l4 9 5-9zM64 2l3 7 4-7z', '#fff', ink(1.6))}
    ${dot(24, -13, 8.5, RED, ink(3.6))}${path('M24 -20v14', 'none', ink(3.4))}
    ${dot(64, -11, 2.4, INK)}${path('M-8 -16q8 4 8 12M2 -20q8 5 8 12M-10 14q10 -2 14 6M6 14q10 -2 14 6', 'none', ink(2.2))}
  </g>`
  const rotor = each(26, i => {
    const t = i / 26 * TAU - PI / 2, on = [0, 1, 4, 6, 7, 11, 12, 15, 18, 20, 23].includes(i)
    return path(line([at(300, 300, 58, t), at(300, 300, i % 2 ? 64 : 69, t)]), 'none', ink(3.2)) + dot(...at(300, 300, 44, t), 3.7, on ? INK : CREAM, ink(1.6))
  })
  const burst = each(72, i => path(line([at(300, 300, 318 + i % 2 * 26, i / 72 * TAU), at(300, 300, 450, i / 72 * TAU)]), 'none', ink(i % 2 ? 2.4 : 5, '#a3221a')))
  return `<rect width="600" height="600" fill="${RED}"/>${burst}
    ${[293, 284].map((r, i) => dot(300, 300, r, 'none', ink(i ? 2 : 5, '#8f1d16'))).join('')}
    ${dot(300, 300, 74, GOLD, ink(6))}${rotor}${dot(300, 300, 29, RED, ink(5))}
    ${each(3, i => path(line([at(300, 300, 29, i / 3 * TAU + .5), at(300, 300, 10, i / 3 * TAU + .5)]), 'none', ink(5)))}${dot(300, 300, 9, CREAM, ink(4))}
    ${over}${head}`
}

function rev() {
  const body = 'M300 112C272 112 250 104 226 84C214 74 198 60 184 52C184 84 178 106 172 130C158 180 172 226 190 252C160 292 144 350 148 412C152 476 196 526 300 540z'
  const wing = 'M190 252C150 286 120 352 124 420C128 474 158 512 206 526C188 470 186 420 200 372C208 336 208 290 190 252z'
  const right = s => `<g transform="matrix(-1 0 0 1 600 0)">${s}</g>`
  const plume = (x, y, w, h, fill) => path(`M${x - w} ${y}C${x - w} ${y + h * .8} ${x - w * .4} ${y + h} ${x} ${y + h * 1.12}C${x + w * .4} ${y + h} ${x + w} ${y + h * .8} ${x + w} ${y}z`, fill, ink(3))
    + path(`M${x} ${y + 2}V${y + h * .86}M${x} ${y + h * .34}l${-w * .5} ${-h * .12}M${x} ${y + h * .34}l${w * .5} ${-h * .12}M${x} ${y + h * .6}l${-w * .46} ${-h * .12}M${x} ${y + h * .6}l${w * .46} ${-h * .12}`, 'none', ink(1.5, INK, 'opacity=".6"'))
  let chest = '', cover = ''
  for (let row = 8; row >= 0; row--) for (let i = 0; i < 8; i++) chest += plume(154 + i * 25 + row % 2 * 12.5, 262 + row * 29, 12.5, 33, row % 3 == 1 ? GOLD : row % 3 ? CREAM : '#e9d7ac')
  for (let row = 7; row >= 0; row--) for (let i = 0; i < 5; i++) cover += plume(118 + i * 21 + row % 2 * 10, 250 + row * 34, 11, 44, (row + i) % 4 == 0 ? CREAM : row > 4 ? DEEP : BLUE)
  const disc = each(44, i => (a => path(line([at(236, 196, 34, a), at(236, 196, i % 2 ? 61 : 68, a)]), 'none', ink(i % 2 ? 2 : 3.4, i % 2 ? '#a9803a' : INK)))(i / 44 * TAU))
  const blades = each(7, i => {
    const a = i / 7 * TAU, p = [at(364, 196, 41, a), at(364, 196, 41, a + TAU / 7), at(364, 196, 15, a + TAU / 7 + .9), at(364, 196, 15, a + .9)]
    return path(`M${p[0].map(f)}A41 41 0 0 1 ${p[1].map(f)}L${p[2].map(f)}L${p[3].map(f)}z`, i % 2 ? '#9fb0b3' : '#c9d3d2', ink(2.6))
  })
  const rivet = (x, y, r = 4.4) => dot(x, y, r, CREAM, ink(2)) + path(`M${x - r * .5} ${y}h${r}`, 'none', ink(1.4))
  const plates = each(6, i => path(`M${402 + i * 2} ${292 + i * 34}Q${452 + i * 2} ${300 + i * 32} ${468 - abs(i - 2.5) * 3} ${338 + i * 31}L${458 - abs(i - 2.5) * 3} ${352 + i * 30}Q${436} ${324 + i * 32} ${400 + i * 2} ${318 + i * 34}z`, i % 2 ? '#c9d3d2' : '#9fb0b3', ink(3)) + rivet(444 - i, 324 + i * 32, 3.6))
  const coil = 'M318 268' + each(9, i => `l${i % 2 ? -18 : 18} 9`)
  const talon = x => [-16, 0, 16].map(d => limb([[x + d * .6, 522], [x + d, 545], [x + d * 1.1, 566]], [8, 8, 2], GOLD, [], 4)).join('')
  return `<rect width="600" height="600" fill="${GOLD}"/>
    ${each(19, i => path(line([at(300, 330, 250, i / 18 * PI + PI), at(300, 330, 560, i / 18 * PI + PI)]), 'none', ink(i % 2 ? 4 : 13, '#e2a30f')))}
    <clipPath id="half"><path d="${body}"/></clipPath><clipPath id="wing"><path d="${wing}"/></clipPath>
    <clipPath id="gut"><path d="${body}" transform="matrix(-1 0 0 1 600 0)"/></clipPath>
    ${path('M40 566C120 552 200 560 300 556V580C200 586 120 578 36 590z', '#7a4a1e', ink(5))}
    ${path('M70 572q60 -8 120 -2M120 582q70 -6 150 -6', 'none', ink(2.4, '#4d2c0f'))}
    ${path('M92 558C70 530 76 506 104 496C112 524 108 544 92 558z', '#2f7d4f', ink(4))}${path('M93 556Q92 526 103 500', 'none', ink(2))}
    ${path('M300 552H566V562H300zM300 578H566V588H300z', '#9fb0b3', ink(4))}${path('M300 562H556V578H300z', '#6f8488', ink(3))}${each(8, i => rivet(330 + i * 30, 570, 3.4))}
    ${path(wing, BLUE, ink(6))}<g clip-path="url(#wing)">${cover}</g>${path(wing, 'none', ink(6))}
    ${path(body, CREAM, ink(6))}<g clip-path="url(#half)">${chest}${path('M150 40H300V258C250 268 206 262 168 240z', '#e0b768')}
      ${each(9, i => path(`M${188 + i * 12} ${70 + abs(i - 3) * 5}q4 16 -2 30`, 'none', ink(2.2, '#8a5f22')))}</g>
    ${dot(236, 196, 70, CREAM, ink(5))}${disc}${dot(236, 196, 33, RED, ink(5))}${dot(236, 196, 24, GOLD)}${dot(236, 196, 16, INK)}${dot(229, 188, 5.5, '#fff')}
    ${path('M170 150Q214 122 292 168', 'none', ink(11)) + path('M170 150Q214 122 292 168', 'none', ink(4, CREAM))}
    ${right(path(body, INK, ink(6)))}
    <g clip-path="url(#gut)">${each(15, i => path(`M300 ${250 + i * 20}H470`, 'none', ink(1, '#2c4552')))}
      ${path('M392 70L356 128M410 92L372 140', 'none', ink(5, '#9fb0b3'))}
      ${gear(352, 330, 43, 13, CREAM, {turn: .1})}${gear(412, 402, 40, 12, RED, {turn: .12, spokes: 4})}${gear(340, 432, 46, 14, GOLD, {turn: .2, spokes: 6})}${gear(402, 486, 34, 11, CREAM, {spokes: 3})}${gear(418, 300, 20, 9, GOLD, {spokes: 3})}
      ${path('M352 330L340 432', 'none', ink(13)) + path('M352 330L340 432', 'none', ink(6, '#c9d3d2'))}
      ${path(coil, 'none', ink(8)) + path(coil, 'none', ink(3.6, CREAM))}</g>
    ${plates}
    ${right(path(body, 'none', ink(6)))}
    ${dot(364, 196, 70, '#9fb0b3', ink(5))}${dot(364, 196, 52, INK)}${blades}${dot(364, 196, 15, GOLD, ink(4))}${dot(359, 191, 4, '#fff')}
    ${each(12, i => rivet(...at(364, 196, 61, i / 12 * TAU), 4))}
    ${path('M430 150L316 162L312 176L432 168z', '#c9d3d2', ink(4))}${rivet(420, 158, 3.6)}
    ${path('M300 112V540', 'none', ink(5))}${path('M300 112V540', 'none', ink(1.6, GOLD, 'stroke-dasharray="7 9"'))}
    ${path('M300 206C284 214 278 232 284 250L300 276z', RED, ink(4.5))}${path('M300 206C316 214 322 232 316 250L300 276z', '#c9d3d2', ink(4.5))}${rivet(307, 230, 3)}
    ${talon(252)}${talon(348)}`
}

function pwn() {
  const c = [352, 226], b = .158, turns = 3.15, n = 118
  const whorl = each(n, i => {
    const t = i / (n - 1) * turns * TAU, R = 7.6 * Math.exp(b * t), a = t + 2.02, r = R * .62 + 2, [x, y] = at(...c, R, a)
    const k = i % 8, fill = k < 3 ? CREAM : k < 5 ? GOLD : k < 7 ? '#e6873a' : RED
    return dot(x, y, r, fill, `stroke="${INK}" stroke-width="${f(1 + i / n * 2.2)}"`) + path(`M${at(x, y, r * .72, a - .95).map(f)}A${f(r * .72)} ${f(r * .72)} 0 0 1 ${at(x, y, r * .72, a + .5).map(f)}`, 'none', ink(1 + i / n * 2, INK, 'opacity=".35"'))
  })
  const [mx, my] = at(...c, 7.6 * Math.exp(b * turns * TAU), turns * TAU + 2.02), mr = 7.6 * Math.exp(b * turns * TAU) * .62
  const mouth = dot(mx, my, mr + 5, CREAM, ink(6)) + dot(mx + 3, my + 3, mr - 9, '#5d100b', ink(5)) + each(5, i => path(`M${at(mx + 3, my + 3, mr - 18 - i * 11, 2.6).map(f)}A${f(mr - 18 - i * 11)} ${f(mr - 18 - i * 11)} 0 0 1 ${at(mx + 3, my + 3, mr - 18 - i * 11, 5.6).map(f)}`, 'none', ink(2.6, '#8f2a1c')))
  const slab = (x, y, w, h, fill) => path(`M${x} ${y}h${w}v${h}h${-w}z`, fill, ink(5)) + each(round(w / 22), i => path(`M${x + 10 + i * 22} ${y + h - 6}l8 -${h * .4}`, 'none', ink(2, INK, 'opacity=".35"')))
  const band = [[.3, .35, CREAM], [.62, .67, CREAM]]
  const claw = `${limb([[214, 396], [160, 380], [128, 330]], [17, 17, 15], RED, [[.45, .52, CREAM]])}
    ${path('M140 338C92 352 48 320 44 262C42 216 62 176 98 150C92 186 98 208 112 226C122 238 126 246 126 256C134 236 134 204 122 178C164 206 184 252 176 292C172 316 160 332 140 338z', RED, ink(6))}
    ${path('M98 150C92 186 98 208 112 226C122 238 126 246 126 256C134 236 134 204 122 178', 'none', ink(6))}
    ${each(6, i => path(`M${97 + i * 4.6} ${186 + i * 11}l11 ${-1 + i} l-7 8z`, CREAM, ink(2)))}
    ${path('M62 236C56 272 76 306 112 318', 'none', ink(4, '#8f1d16')) + each(9, i => dot(74 + (i * 37) % 70, 250 + (i * 23) % 58, 3.2, CREAM, 'opacity=".9"'))}`
  return `<rect width="600" height="600" fill="${CREAM}"/>
    ${each(15, i => path(`M0 ${24 + i * 30}` + each(13, k => `q12.5 ${i % 2 ? -9 : 9} 25 0t25 0`), 'none', ink(2.6, '#cfe0dd')))}
    ${slab(40, 548, 520, 60, '#9fb0b3')}
    ${path('M86 500H300L318 548H86z', '#c9d3d2', ink(5))}${path('M344 500H522V548H352L334 526z', '#c9d3d2', ink(5))}
    ${each(8, i => path(`M${104 + i * 24} 540l9 -20M${368 + i * 19} 540l8 -18`, 'none', ink(2, INK, 'opacity=".3"')))}
    ${path('M300 500L316 516L306 530L330 548L322 570L344 608M316 516L336 510M330 548L352 556', 'none', ink(5))}
    ${path('M322 478l14 10-12 8zM346 470l9 13 8-11zM300 474l-9 12-7-9z', '#9fb0b3', ink(3.4))}
    ${limb([[396, 420], [470, 396], [520, 440], [536, 500]], [15, 14, 9, 3], '#a3251b', band)}
    ${limb([[380, 428], [440, 430], [474, 466], [480, 502]], [15, 13, 9, 3], '#a3251b', band)}
    ${whorl}
    ${mouth}
    ${limb([[330, 428], [372, 410], [352, 462], [326, 498]], [17, 16, 10, 3], RED, band)}
    ${limb([[270, 428], [236, 432], [204, 462], [196, 502]], [16, 14, 9, 3], RED, band)}
    ${limb([[292, 436], [284, 452], [262, 476], [258, 502]], [14, 13, 9, 3], RED, band)}
    ${path('M212 398C206 350 254 316 320 326C372 334 396 366 384 398C370 432 320 446 280 442C240 438 216 424 212 398z', RED, ink(6))}
    ${path('M250 350Q300 330 356 352M240 372Q300 350 370 376', 'none', ink(3, '#8f1d16'))}${each(11, i => dot(252 + (i * 47) % 116, 384 + (i * 19) % 44, 3, CREAM, 'opacity=".85"'))}
    ${limb([[262, 344], [246, 306], [236, 272]], [8, 6.5, 6], '#e6873a', [], 4.4)}${limb([[296, 336], [292, 296], [296, 260]], [8, 6.5, 6], '#e6873a', [], 4.4)}
    ${[[234, 260], [297, 248]].map(([x, y]) => dot(x, y, 17, CREAM, ink(5)) + dot(x - 4, y + 1, 9, INK) + dot(x - 7, y - 3, 3, '#fff')).join('')}
    ${['M248 356C196 316 200 220 262 120', 'M278 344C262 268 300 160 392 62'].map(d => path(d, 'none', ink(8)) + path(d, 'none', ink(3.4, RED))).join('')}
    ${path('M228 420q-14 12 -10 26M246 432q-8 12 -2 22M264 438q-4 12 4 20', 'none', ink(5)) + path('M228 420q-14 12 -10 26M246 432q-8 12 -2 22M264 438q-4 12 4 20', 'none', ink(2, GOLD))}
    ${claw}`
}

const tiny = {
  web: `<rect width="60" height="60" fill="${DEEP}"/><circle cx="41" cy="20" r="15" fill="${GOLD}"/><path d="M28 32L0 8M28 32L14 0M28 32V0M28 32L60 4M28 32L60 30M28 32L60 56M28 32L30 60M28 32L6 60M28 32L0 36M20 21Q28 23 36 20Q35 30 42 34Q33 37 30 46Q24 39 13 41Q19 33 20 21M11 10Q28 14 46 9Q45 28 57 38Q36 42 30 58Q21 48 2 51Q13 33 11 10" fill="none" stroke="${CREAM}" stroke-width="1.5"/><path d="M27 33L12 22L10 8M27 35L10 34L4 46M29 33L44 22L46 8M29 35L46 34L52 46M27 37L17 46L18 57M29 37L39 46L38 57" fill="none" stroke="${RED}" stroke-width="3.4" stroke-linejoin="round"/><ellipse cx="28" cy="27" rx="8.5" ry="10.5" fill="${RED}"/><ellipse cx="28" cy="39" rx="5.5" ry="6" fill="#a3251b"/><path d="M28 20v13M23.5 25.5h9" stroke="${CREAM}" stroke-width="2.4"/>`,
  crypto: `<rect width="60" height="60" fill="${RED}"/><g fill="none" stroke-linecap="round"><path d="M14 46C2 30 20 8 34 16C48 24 44 50 28 50C12 50 10 24 26 14C40 6 56 18 52 34C48 48 34 46 24 38" stroke="${INK}" stroke-width="11"/><path d="M14 46C2 30 20 8 34 16C48 24 44 50 28 50C12 50 10 24 26 14C40 6 56 18 52 34C48 48 34 46 24 38" stroke="${CREAM}" stroke-width="7"/><path d="M14 46C2 30 20 8 34 16C48 24 44 50 28 50C12 50 10 24 26 14C40 6 56 18 52 34C48 48 34 46 24 38" stroke="${GOLD}" stroke-width="7" stroke-dasharray="7 12"/></g><circle cx="15" cy="46" r="7" fill="${CREAM}" stroke="${INK}" stroke-width="2"/><circle cx="14" cy="45" r="2" fill="${INK}"/>`,
  rev: `<rect width="60" height="60" fill="${GOLD}"/><path d="M30 11C23 11 19 5 13 3C13 12 11 18 12 24C6 34 8 54 30 57z" fill="${CREAM}" stroke="${INK}" stroke-width="2"/><path d="M30 11C37 11 41 5 47 3C47 12 49 18 48 24C54 34 52 54 30 57z" fill="${INK}" stroke="${INK}" stroke-width="2"/><path d="M12 27C6 36 8 50 18 54C16 44 18 36 12 27z" fill="${BLUE}"/><circle cx="22" cy="22" r="7.5" fill="${RED}" stroke="${INK}" stroke-width="2"/><circle cx="22" cy="22" r="3" fill="${INK}"/><circle cx="38" cy="22" r="7.5" fill="${CREAM}"/><circle cx="38" cy="22" r="3.4" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/><path d="M30 25l-4 5 4 6 4-6z" fill="${RED}" stroke="${INK}" stroke-width="1.5"/><circle cx="39" cy="43" r="7" fill="none" stroke="${GOLD}" stroke-width="4" stroke-dasharray="3.4 2"/><circle cx="39" cy="43" r="4.6" fill="${GOLD}"/><path d="M17 40h10M18 46h9M21 52h6" stroke="${INK}" stroke-width="1.8"/>`,
  pwn: `<rect width="60" height="60" fill="${CREAM}"/><path d="M6 52h22l3 8H6zM36 52h20v8H38z" fill="#9fb0b3" stroke="${INK}" stroke-width="2"/><path d="M50 38C62 22 50 4 34 6C20 8 18 26 30 30C40 33 46 22 38 17C33 14 28 18 31 22" fill="${GOLD}" stroke="${INK}" stroke-width="2.4"/><path d="M36 7L33 15M47 12L40 18M53 24L43 23M22 16L29 18" stroke="${INK}" stroke-width="2"/><path d="M46 40L56 44V52M40 42L46 46V52M26 42L22 52" fill="none" stroke="${RED}" stroke-width="4.4"/><ellipse cx="33" cy="38" rx="14" ry="7.5" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M20 36L12 32" stroke="${RED}" stroke-width="6"/><path d="M15 34C5 35 2 24 7 15C8 20 10 22 13 24C14 21 13 18 12 15C20 19 21 31 15 34z" fill="${RED}" stroke="${INK}" stroke-width="2"/><circle cx="25" cy="28" r="3.6" fill="${INK}"/><circle cx="24.4" cy="27.4" r="1.4" fill="#fff"/>`,
}

const large = {web, crypto, rev, pwn}
const made = {}

export const beasts = Object.keys(large)
export const small = k => tiny[k]
export const portrait = k => made[k] ||= `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 600 600">${large[k]()}</svg>`
