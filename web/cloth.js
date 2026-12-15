import {cloth} from './flags.js'

const N = 10, M = 11, ROW = N + 1, P = ROW * (M + 1), STEP = 1 / 60
const FINE = 3, FN = N * FINE, FM = M * FINE, FROW = FN + 1

// spline weights, so a coarse simulation still draws as a soft surface
const curve = n => Array.from({length: n * FINE + 1}, (_, a) => {
  const c = Math.min(a / FINE | 0, n - 1), t = a / FINE - c, t2 = t * t, t3 = t2 * t
  const w = [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2]
  if (!c) w[1] += 2 * w[0], w[2] -= w[0], w[0] = 0
  if (c == n - 1) w[2] += 2 * w[3], w[1] -= w[3], w[3] = 0
  return [Math.max(c - 1, 0), c, c + 1, Math.min(c + 2, n), ...w]
})
const across = curve(N), down = curve(M)
const half = new Float32Array(FROW * (M + 1) * 8), full = new Float32Array(FROW * (FM + 1) * 8)

function soften(v) {
  for (let i = 0, o = 0; i <= M; i++) for (const [a, b, c, d, wa, wb, wc, wd] of across) {
    const r = i * ROW
    for (let k = 0; k < 8; k++) half[o++] = v[(r + a) * 8 + k] * wa + v[(r + b) * 8 + k] * wb + v[(r + c) * 8 + k] * wc + v[(r + d) * 8 + k] * wd
  }
  const W = FROW * 8
  let o = 0
  for (const [a, b, c, d, wa, wb, wc, wd] of down) for (let k = 0; k < W; k++) full[o++] = half[a * W + k] * wa + half[b * W + k] * wb + half[c * W + k] * wc + half[d * W + k] * wd
  return full
}

const struck = {len: 1, wide: .3, grey: 1, air: .22, hold: 1}
const poses = {
  solved: {len: 1, wide: .94, grey: 0, air: 1, hold: 1},
  running: {len: .56, wide: .94, grey: 0, air: 1.5, hold: 1},
  open: {len: .15, wide: .94, grey: 0, air: .25, hold: 1},
  skipped: {len: .15, wide: .94, grey: 1, air: .25, hold: 1},
  timeout: struck,
  exhausted: struck,
  gave_up: struck,
  error: {len: 1, wide: .94, grey: 1, air: .4, hold: .12},
}

const vertex = `
attribute vec3 p;
attribute vec3 n;
attribute vec2 t;
uniform vec2 size;
varying vec3 vn;
varying vec2 vt;
void main() {
  vec2 c = size * vec2(.5, .4);
  vec2 q = c + (p.xy - c) / (1. - p.z / 1600.);
  gl_Position = vec4(q.x / size.x * 2. - 1., 1. - q.y / size.y * 2., -p.z / 2000., 1.);
  vn = n;
  vt = t;
}`

const fragment = `
precision mediump float;
uniform sampler2D tex;
uniform vec4 look;
uniform float rope;
varying vec3 vn;
varying vec2 vt;
void main() {
  vec3 n = normalize(vn);
  if (rope > .5) {
    float twist = fract(vt.x - vt.y * .9);
    float round = 1. - pow(abs(vt.y * 2. - 1.), 2.);
    vec3 c = mix(vec3(.50, .43, .33), vec3(.86, .80, .68), smoothstep(.1, .55, twist) * round) * look.w;
    gl_FragColor = vec4(c, 1.);
    return;
  }
  if (n.z < 0.) n = -n;
  vec4 s = texture2D(tex, vt);
  if (s.a < .4) discard;
  vec3 c = s.rgb * s.rgb;
  float sun = max(dot(n, normalize(vec3(-.5, -.45, .72))), 0.);
  float through = max(dot(n, normalize(vec3(.75, -.2, .6))), 0.);
  float fold = smoothstep(.12, .95, n.z);
  float roll = look.y;
  float edge = smoothstep(look.x - .13, look.x, vt.y) * roll;
  float tube = sin((1. - clamp((look.x - vt.y) / .13, 0., 1.)) * 3.1416);
  vec3 lit = c * (.34 + .78 * sun) * mix(.5, 1., fold) + c * through * .2;
  lit = mix(lit, c * (.25 + .85 * tube), edge);
  lit += pow(sun, 18.) * .035;
  float g = dot(lit, vec3(.3, .59, .11));
  lit = mix(lit, vec3(g) * vec3(.74, .79, .80) + .035, look.z);
  gl_FragColor = vec4(sqrt(lit) * look.w, 1.);
}`

function program(gl) {
  const pr = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    gl.attachShader(pr, s)
  }
  for (const [i, a] of ['p', 'n', 't'].entries()) gl.bindAttribLocation(pr, i, a)
  gl.linkProgram(pr)
  return pr
}

class Flag {
  constructor(d) {
    Object.assign(this, d)
    this.p = new Float32Array(P * 3)
    this.q = new Float32Array(P * 3)
    this.v = new Float32Array(P * 8)
    this.now = {...poses.open, len: .02}
    this.wait = 0
    this.kick = 0
    this.fresh = true
  }

  place(rope) {
    const {now: {len, wide}, w, h} = this
    for (let k = 0; k < P; k++) {
      const j = k % ROW, i = k / ROW | 0, x = this.x + (j / N - .5) * w * wide
      const i3 = k * 3
      this.p[i3] = this.q[i3] = x
      this.p[i3 + 1] = this.q[i3 + 1] = rope(x) + h * len * i / M
      this.p[i3 + 2] = this.q[i3 + 2] = (j % 2 ? 1 : -1) * (1 - wide) * 6
    }
    this.fresh = false
  }

  step(t, rope, hand) {
    const {now, p, q, v, w, h} = this, goal = poses[this.state] || poses.open
    if (this.wait > 0) this.wait -= STEP
    else for (const k of ['len', 'wide', 'grey', 'air']) now[k] += (goal[k] - now[k]) * (k == 'len' ? .075 : .05)
    this.pins = Math.floor(goal.hold * N) + 1
    this.kick *= .965
    const fall = h * 9 * STEP * STEP
    const gust = .55 + .28 * Math.sin(this.x * .006 - t * 1.4) + .2 * Math.sin(this.x * .015 - t * 2.6 + 1) + .14 * Math.sin(t * .53 + this.row)
    const power = h * 13 * STEP * STEP * (now.air * gust + this.kick * 3)
    for (let k = 0; k < P; k++) {
      const i = k / ROW | 0, j = k % ROW, a = k * 3
      if (k < this.pins) {
        const x = this.x + (j / N - .5) * w * now.wide
        p[a] = q[a] = x
        p[a + 1] = q[a + 1] = rope(x)
        p[a + 2] = q[a + 2] = (j % 2 ? 1 : -1) * (1 - now.wide) * w * .09
        continue
      }
      const nx = v[k * 8 + 3], ny = v[k * 8 + 4], nz = v[k * 8 + 5]
      const wave = t * 3.1 - i * .42 + this.x * .011
      const wx = .55 + .5 * Math.sin(wave * .7 + j * .25), wz = .95 * Math.sin(wave + j * .33) + .35 * Math.sin(wave * 2.3)
      const push = (nx * wx + nz * wz) * power
      let fx = nx * push, fy = ny * push + fall, fz = nz * push
      if (hand.force > .01) {
        const dx = p[a] - hand.x, dy = p[a + 1] - hand.y, near = Math.exp(-(dx * dx + dy * dy) / (w * w * .9))
        fx += hand.vx * near * .035
        fy += hand.vy * near * .02
        fz -= hand.force * near * .03
      }
      for (let c = 0; c < 3; c++) {
        const old = p[a + c]
        p[a + c] += (old - q[a + c]) * .978 + (c ? c == 1 ? fy : fz : fx)
        q[a + c] = old
      }
    }
    const rw = w / N, rh = h * now.len / M
    for (let n = 0; n < 5; n++) {
      for (let k = 0; k < P; k++) {
        const j = k % ROW, i = k / ROW | 0
        if (j < N) this.tie(k, k + 1, rw)
        if (i < M) this.tie(k, k + ROW, rh)
        if (i < M && j < N) this.tie(k, k + ROW + 1, Math.hypot(rw, rh), .35)
        if (j < N - 1) this.tie(k, k + 2, rw * 2, .04)
      }
    }
  }

  tie(a, b, rest, give = 1) {
    const {p, pins} = this, A = a * 3, B = b * 3, fa = a < pins, fb = b < pins
    if (fa && fb) return
    const x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2]
    const d = Math.sqrt(x * x + y * y + z * z) || 1
    const s = (d - rest) / d * give * (fa || fb ? 1 : .5)
    if (!fa) p[A] += x * s, p[A + 1] += y * s, p[A + 2] += z * s
    if (!fb) p[B] -= x * s, p[B + 1] -= y * s, p[B + 2] -= z * s
  }

  mesh() {
    const {p, v, now} = this
    for (let k = 0; k < P; k++) {
      const j = k % ROW, i = k / ROW | 0
      const l = (j ? k - 1 : k) * 3, r = (j < N ? k + 1 : k) * 3, u = (i ? k - ROW : k) * 3, d = (i < M ? k + ROW : k) * 3
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2]
      const bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = Math.hypot(x, y, z) || 1
      v.set([p[k * 3], p[k * 3 + 1], p[k * 3 + 2], x / s, y / s, z / s, j / N, i / M * now.len], k * 8)
    }
  }
}

export class Line {
  constructor(canvas) {
    this.el = canvas
    this.flags = []
    this.rows = []
    this.hand = {x: -999, y: -999, vx: 0, vy: 0, force: 0}
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.textures = {}
    this.time = 40
    this.onlayout = () => {}
    const gl = this.gl = canvas.getContext('webgl', {alpha: true, antialias: true, premultipliedAlpha: true})
    if (!gl) return
    const pr = program(gl)
    gl.useProgram(pr)
    this.u = Object.fromEntries(['size', 'look', 'rope'].map(k => [k, gl.getUniformLocation(pr, k)]))
    const cells = []
    for (let k = 0; k < FROW * FM; k++) if (k % FROW < FN) cells.push(k, k + 1, k + FROW, k + 1, k + FROW + 1, k + FROW)
    this.count = cells.length
    this.mesh = gl.createBuffer()
    this.index = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh)
    for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, at)
    }
    gl.enable(gl.DEPTH_TEST)
    new ResizeObserver(() => this.layout()).observe(canvas)
    new IntersectionObserver(([e]) => {
      this.seen = e.isIntersecting
      this.wake()
    }).observe(canvas)
    document.addEventListener('visibilitychange', () => this.wake())
    addEventListener('pointermove', e => {
      const b = canvas.getBoundingClientRect(), h = this.hand, x = e.clientX - b.left, y = e.clientY - b.top
      if (h.x > -900) {
        h.vx = h.vx * .5 + (x - h.x) * .5
        h.vy = h.vy * .5 + (y - h.y) * .5
        h.force = Math.min(60, Math.hypot(h.vx, h.vy))
      }
      h.x = x
      h.y = y
    }, {passive: true})
  }

  texture(letter) {
    const gl = this.gl
    if (this.textures[letter]) return this.textures[letter]
    const t = this.textures[letter] = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([233, 228, 214, 255]))
    cloth(letter).then(art => {
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art)
      gl.generateMipmap(gl.TEXTURE_2D)
      if (this.still) this.draw()
    })
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const ext = gl.getExtension('EXT_texture_filter_anisotropic')
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    return t
  }

  set(list, {max = 150, rows = 5} = {}) {
    if (!this.gl) return
    const old = new Map(this.flags.map(f => [f.key, f]))
    let delay = 0
    this.max = max
    this.most = rows
    this.flags = list.map((d, i) => {
      const key = d.key ?? d.id, f = old.get(key)
      if (f) {
        if (f.state != d.state) {
          if (d.state == 'solved') f.kick = 1.1
          f.wait = 0
        }
        return Object.assign(f, d, {key})
      }
      const n = new Flag({...d, key})
      n.wait = .1 + (delay += .045)
      if (d.state == 'solved') n.kick = .25
      return n
    })
    this.layout()
    this.wake()
  }

  clear() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.flags = []
    this.rows = []
    this.el.width = this.el.height = 1
    this.onlayout()
  }

  layout() {
    const {el, gl, flags} = this
    if (!gl) return
    const W = el.clientWidth, H = el.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2)
    if (!W || !H || !flags.length) return
    if (el.width != Math.round(W * ratio) || el.height != Math.round(H * ratio)) {
      el.width = Math.round(W * ratio)
      el.height = Math.round(H * ratio)
    }
    const teams = []
    for (const f of flags) f.group && f.group == teams.at(-1)?.[0].group ? teams.at(-1).push(f) : teams.push([f])
    const whole = teams.length > 1 && teams.length < flags.length
    const chunk = (list, r) => Array.from({length: Math.ceil(list.length / Math.ceil(list.length / r))}, (_, k) => list.slice(k * Math.ceil(list.length / r), (k + 1) * Math.ceil(list.length / r)))
    let best = {s: 0, parts: []}
    for (let r = 1; r <= Math.min(this.most, whole ? teams.length : flags.length); r++) {
      const parts = whole ? chunk(teams, r).map(t => t.flat()) : chunk(flags, r)
      const units = Math.max(...parts.map(p => p.length * 1.14 + p.filter((f, i) => i && f.group != p[i - 1].group).length * .5))
      const s = Math.min((W - Math.min(96, W * .1)) / units, (H / parts.length - (whole ? 22 : 0)) / 1.32, this.max)
      if (s > best.s * 1.02) best = {s, parts}
    }
    const {s, parts} = best, r = parts.length
    this.size = s
    this.rows = parts.map((part, k) => {
      const gap = s * .14, jump = s * .5
      let x = 0
      const spots = part.map((f, i) => {
        if (i) x += s + gap + (f.group != part[i - 1].group ? jump : 0)
        return x
      })
      const left = (W - (spots.at(-1) ?? 0) - s) / 2 + s / 2
      const top = H / r * (k + .5) - s * .62 + (whole ? 11 : 0)
      const sag = Math.min(s * .2, W * .02)
      const rope = (u => x => u + sag * 4 * (x / W) * (1 - x / W) + Math.sin(x * .004 + this.time * .6 + k) * s * .012)(top)
      part.forEach((f, i) => {
        const to = left + spots[i]
        const moved = f.row != k || Math.abs((f.x ?? to) - to) > s
        Object.assign(f, {x: to, w: s, h: s, row: k})
        if (f.fresh || moved) f.place(rope)
      })
      return {rope, part}
    })
    if (this.still) this.settle()
    this.onlayout()
  }

  settle() {
    for (let i = 0; i < 260; i++) this.tick(true)
    this.draw()
  }

  tick(hush) {
    this.time += STEP
    for (const {rope, part} of this.rows) for (const f of part) {
      if (hush) f.wait = 0
      if (f.v[5] == 0) f.mesh()
      f.step(this.time, rope, this.hand)
      f.mesh()
    }
    this.hand.force *= .93
    this.hand.vx *= .93
    this.hand.vy *= .93
  }

  wake() {
    if (this.still || this.frame || !this.seen || document.hidden || !this.gl) return
    let last = performance.now(), left = 0
    const loop = now => {
      this.frame = 0
      if (!this.seen || document.hidden || !this.flags.length) return this.draw()
      left = Math.min(left + (now - last) / 1000, .05)
      last = now
      while (left >= STEP) {
        this.tick()
        left -= STEP
      }
      this.draw()
      this.frame = requestAnimationFrame(loop)
    }
    this.frame = requestAnimationFrame(loop)
  }

  strip(points, thick, turns) {
    const out = []
    let run = 0
    points.forEach(([x, y], i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
      if (i) run += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) / turns
      for (const side of [-1, 1]) out.push(x - dy / d * thick / 2 * side, y + dx / d * thick / 2 * side, 3, 0, 0, 1, run, side / 2 + .5)
    })
    const {gl} = this
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, points.length * 2)
  }

  draw() {
    const {gl, u, el} = this
    const W = el.clientWidth, H = el.clientHeight
    gl.viewport(0, 0, el.width, el.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(u.size, W, H)
    const shade = this.night ? .86 : 1
    for (const {rope, part} of this.rows) {
      gl.uniform1f(u.rope, 1)
      gl.uniform4f(u.look, 1, 0, 0, shade)
      const thick = Math.max(2.4, Math.min(5, this.size * .042))
      this.strip(Array.from({length: 90}, (_, i) => (x => [x, rope(x)])((i / 89 * 1.08 - .04) * W)), thick, thick * 1.9)
      gl.uniform1f(u.rope, 0)
      for (const f of part) {
        gl.bindTexture(gl.TEXTURE_2D, this.texture(f.letter))
        gl.uniform4f(u.look, f.now.len, Math.max(0, 1 - f.now.len), f.now.grey, shade * (f.id == this.hot || !this.hot ? 1 : .72))
        gl.bufferData(gl.ARRAY_BUFFER, soften(f.v), gl.STREAM_DRAW)
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0)
      }
    }
  }

  at(x, y) {
    return this.flags.find(f => Math.abs(f.x - x) < f.w * .55 && y > f.p[1] - 14 && y < f.p[1] + f.h * 1.15)
  }

  gust(power = .8, id) {
    for (const f of this.flags) if (!id || f.id == id) f.kick = Math.max(f.kick, power)
  }
}
