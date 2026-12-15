import {portrait} from './beasts.js'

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
uniform vec3 look;
uniform float rope;
varying vec3 vn;
varying vec2 vt;
void main() {
  vec3 n = normalize(vn);
  if (rope > .5) {
    float twist = fract(vt.x - vt.y * .9);
    float round = 1. - pow(abs(vt.y * 2. - 1.), 2.);
    vec3 c = mix(vec3(.50, .43, .33), vec3(.86, .80, .68), smoothstep(.1, .55, twist) * round) * look.z;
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
  float edge = smoothstep(look.x - .13, look.x, vt.y) * look.y;
  float tube = sin((1. - clamp((look.x - vt.y) / .13, 0., 1.)) * 3.1416);
  vec3 lit = c * (.34 + .78 * sun) * mix(.5, 1., fold) + c * through * .2;
  lit = mix(lit, c * (.25 + .85 * tube), edge);
  lit += pow(sun, 18.) * .035;
  gl_FragColor = vec4(sqrt(lit) * look.z, 1.);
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

async function weave(name) {
  const s = 1024, c = document.createElement('canvas'), art = new Image()
  c.width = c.height = s
  const g = c.getContext('2d')
  art.src = 'data:image/svg+xml,' + encodeURIComponent(portrait(name))
  await art.decode()
  g.drawImage(art, 0, 0, s, s)
  g.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < s; i += 4) {
    g.fillStyle = 'rgba(0,0,0,.055)'
    g.fillRect(0, i, s, 1)
    g.fillRect(i, 0, 1, s)
    g.fillStyle = 'rgba(255,255,255,.05)'
    g.fillRect(0, i + 2, s, 1)
    g.fillRect(i + 2, 0, 1, s)
  }
  g.strokeStyle = 'rgba(0,0,0,.14)'
  g.lineWidth = 26
  g.strokeRect(0, 0, s, s)
  g.setLineDash([13, 9])
  g.lineWidth = 3
  g.strokeStyle = 'rgba(255,255,255,.35)'
  g.strokeRect(20, 20, s - 40, s - 40)
  g.setLineDash([])
  g.fillStyle = '#e9e4d6'
  g.fillRect(0, 0, s, 46)
  g.fillStyle = 'rgba(0,0,0,.18)'
  g.fillRect(0, 46, s, 4)
  for (const x of [40, s / 2, s - 40]) {
    g.fillStyle = '#a67c33'
    g.beginPath()
    g.arc(x, 23, 16, 0, 7)
    g.fill()
    g.fillStyle = '#3b2c12'
    g.beginPath()
    g.arc(x, 23, 8, 0, 7)
    g.fill()
  }
  return c
}

class Flag {
  constructor(name, i) {
    Object.assign(this, {name, len: .02, air: .25, wait: .1 + i * .045, kick: .25})
    this.p = new Float32Array(P * 3)
    this.q = new Float32Array(P * 3)
    this.v = new Float32Array(P * 8)
  }

  place(rope) {
    const {p, q, len, w} = this
    for (let k = 0; k < P; k++) {
      const x = this.x + (k % ROW / N - .5) * w * .94, a = k * 3
      p[a] = q[a] = x
      p[a + 1] = q[a + 1] = rope(x) + w * len * (k / ROW | 0) / M
      p[a + 2] = q[a + 2] = (k % 2 ? 1 : -1) * .36
    }
    this.mesh()
  }

  step(t, rope, hand) {
    const {p, q, v, w} = this
    if (this.wait > 0) this.wait -= STEP
    else {
      this.len += (1 - this.len) * .075
      this.air += (1 - this.air) * .05
    }
    this.kick *= .965
    const fall = w * 9 * STEP * STEP
    const gust = .55 + .28 * Math.sin(this.x * .006 - t * 1.4) + .2 * Math.sin(this.x * .015 - t * 2.6 + 1) + .14 * Math.sin(t * .53 + this.row)
    const power = w * 13 * STEP * STEP * (this.air * gust + this.kick * 3)
    for (let k = 0; k < P; k++) {
      const i = k / ROW | 0, j = k % ROW, a = k * 3
      if (!i) {
        p[a + 1] = q[a + 1] = rope(p[a])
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
        const was = p[a + c]
        p[a + c] += (was - q[a + c]) * .978 + (c ? c == 1 ? fy : fz : fx)
        q[a + c] = was
      }
    }
    const rw = w / N, rh = w * this.len / M
    for (let n = 0; n < 5; n++) {
      for (let k = 0; k < P; k++) {
        const j = k % ROW, i = k / ROW | 0
        if (j < N) this.tie(k, k + 1, rw)
        if (i < M) this.tie(k, k + ROW, rh)
        if (i < M && j < N) this.tie(k, k + ROW + 1, Math.hypot(rw, rh), .35)
        if (j < N - 1) this.tie(k, k + 2, rw * 2, .04)
      }
    }
    this.mesh()
  }

  tie(a, b, rest, give = 1) {
    const {p} = this, A = a * 3, B = b * 3, fa = a < ROW, fb = b < ROW
    if (fa && fb) return
    const x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2]
    const d = Math.sqrt(x * x + y * y + z * z) || 1
    const s = (d - rest) / d * give * (fa || fb ? 1 : .5)
    if (!fa) p[A] += x * s, p[A + 1] += y * s, p[A + 2] += z * s
    if (!fb) p[B] -= x * s, p[B + 1] -= y * s, p[B + 2] -= z * s
  }

  mesh() {
    const {p, v, len} = this
    for (let k = 0; k < P; k++) {
      const j = k % ROW, i = k / ROW | 0
      const l = (j ? k - 1 : k) * 3, r = (j < N ? k + 1 : k) * 3, u = (i ? k - ROW : k) * 3, d = (i < M ? k + ROW : k) * 3
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2]
      const bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = Math.hypot(x, y, z) || 1
      v.set([p[k * 3], p[k * 3 + 1], p[k * 3 + 2], x / s, y / s, z / s, j / N, i / M * len], k * 8)
    }
  }
}

// flags on a rope inside the given box, drop() frees everything again
export class Line {
  constructor(box, names) {
    const el = this.el = document.createElement('canvas'), gl = this.gl = el.getContext('webgl', {alpha: true, antialias: true, premultipliedAlpha: true})
    if (!gl) return
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', 'One banner for each kind of challenge')
    this.flags = names.map((name, i) => new Flag(name, i))
    this.rows = []
    this.hand = {x: -999, y: -999, vx: 0, vy: 0, force: 0}
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.dark = matchMedia('(prefers-color-scheme: dark)')
    this.time = 40
    const pr = program(gl)
    gl.useProgram(pr)
    this.u = Object.fromEntries(['size', 'look', 'rope'].map(k => [k, gl.getUniformLocation(pr, k)]))
    const cells = []
    for (let k = 0; k < FROW * FM; k++) if (k % FROW < FN) cells.push(k, k + 1, k + FROW, k + 1, k + FROW + 1, k + FROW)
    this.count = cells.length
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, at)
    }
    gl.enable(gl.DEPTH_TEST)
    for (const f of this.flags) this.dye(f)
    box.replaceChildren(el)
    this.eye = new ResizeObserver(() => this.layout())
    this.eye.observe(el)
    this.off = new AbortController()
    const on = {passive: true, signal: this.off.signal}
    document.addEventListener('visibilitychange', () => this.wake(), on)
    this.dark.addEventListener('change', () => this.draw(), on)
    addEventListener('pointermove', e => {
      const [x, y] = this.spot(e), h = this.hand
      if (h.x > -900) {
        h.vx = h.vx * .5 + (x - h.x) * .5
        h.vy = h.vy * .5 + (y - h.y) * .5
        h.force = Math.min(60, Math.hypot(h.vx, h.vy))
      }
      Object.assign(h, {x, y})
    }, on)
    el.addEventListener('click', e => {
      const [x, y] = this.spot(e)
      this.gust(.9, this.flags.filter(f => Math.abs(f.x - x) < f.w * .55 && Math.abs(f.p[1] + f.w / 2 - y) < f.w * .65))
    })
  }

  spot(e) {
    const b = this.el.getBoundingClientRect()
    return [e.clientX - b.left, e.clientY - b.top]
  }

  async dye(f) {
    const {gl} = this, t = f.art = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([233, 228, 214, 255]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const ext = gl.getExtension('EXT_texture_filter_anisotropic')
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    const art = await weave(f.name)
    if (gl.isContextLost()) return
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art)
    gl.generateMipmap(gl.TEXTURE_2D)
    if (this.still) this.draw()
  }

  layout() {
    const {el, flags} = this, W = el.clientWidth, H = el.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2)
    if (!W || !H) return
    el.width = Math.round(W * ratio)
    el.height = Math.round(H * ratio)
    const fit = r => Math.min((W - Math.min(96, W * .1)) / Math.ceil(flags.length / r) / 1.14, H / r / 1.32, 230)
    const r = fit(2) > fit(1) * 1.02 ? 2 : 1, n = Math.ceil(flags.length / r), s = this.size = fit(r), sag = Math.min(s * .2, W * .02)
    this.rows = Array.from({length: r}, (_, k) => {
      const part = flags.slice(k * n, k * n + n), top = H / r * (k + .5) - s * .62
      const rope = x => top + sag * 4 * (x / W) * (1 - x / W) + Math.sin(x * .004 + this.time * .6 + k) * s * .012
      part.forEach((f, i) => {
        Object.assign(f, {x: W / 2 + (i - (part.length - 1) / 2) * s * 1.14, w: s, row: k})
        f.place(rope)
      })
      return {rope, part}
    })
    if (this.still) for (let i = 0; i < 260; i++) this.tick()
    this.draw()
    this.wake()
  }

  tick() {
    this.time += STEP
    for (const {rope, part} of this.rows) for (const f of part) f.step(this.time, rope, this.hand)
    for (const k of ['force', 'vx', 'vy']) this.hand[k] *= .93
  }

  wake() {
    if (this.still || this.frame || document.hidden) return
    let last = performance.now(), left = 0
    const loop = now => {
      this.frame = 0
      if (document.hidden) return
      left = Math.min(left + (now - last) / 1000, .05)
      last = now
      for (; left >= STEP; left -= STEP) this.tick()
      this.draw()
      this.frame = requestAnimationFrame(loop)
    }
    this.frame = requestAnimationFrame(loop)
  }

  strip(points, thick, turns) {
    const {gl} = this, out = []
    let run = 0
    points.forEach(([x, y], i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
      if (i) run += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) / turns
      for (const side of [-1, 1]) out.push(x - dy / d * thick / 2 * side, y + dx / d * thick / 2 * side, 3, 0, 0, 1, run, side / 2 + .5)
    })
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, points.length * 2)
  }

  draw() {
    const {gl, u, el} = this, W = el.clientWidth, shade = this.dark.matches ? .86 : 1
    gl.viewport(0, 0, el.width, el.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(u.size, W, el.clientHeight)
    const thick = Math.max(2.4, Math.min(5, this.size * .042))
    for (const {rope, part} of this.rows) {
      gl.uniform1f(u.rope, 1)
      gl.uniform3f(u.look, 1, 0, shade)
      this.strip(Array.from({length: 90}, (_, i) => (x => [x, rope(x)])((i / 89 * 1.08 - .04) * W)), thick, thick * 1.9)
      gl.uniform1f(u.rope, 0)
      for (const f of part) {
        gl.bindTexture(gl.TEXTURE_2D, f.art)
        gl.uniform3f(u.look, f.len, 1 - f.len, shade)
        gl.bufferData(gl.ARRAY_BUFFER, soften(f.v), gl.STREAM_DRAW)
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0)
      }
    }
  }

  gust(power, some = this.flags) {
    for (const f of some) f.kick = Math.max(f.kick, power)
  }

  drop() {
    if (!this.gl) return
    cancelAnimationFrame(this.frame)
    this.eye.disconnect()
    this.off.abort()
    this.el.remove()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
