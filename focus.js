/* 小屋 · 专注页（focus.html 的逻辑）。场景、画面、声音、手势都在这里。 */
(() => {
'use strict'
const Q = new URLSearchParams(location.search)
const EMB = Q.get('embed') === '1'
const A = './assets/focus/'
const $ = (s, r) => (r || document).querySelector(s)
const app = $('#app')
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => 1 - Math.pow(1 - t, 3)
const now = () => performance.now()
const post = (m) => { if (EMB && parent !== window) try { parent.postMessage(m, '*') } catch (e) {} }
const store = {
  get(k, d) { try { const v = localStorage.getItem('mi-focus-' + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } },
  set(k, v) { try { localStorage.setItem('mi-focus-' + k, JSON.stringify(v)) } catch (e) {} }
}
const vib = (ms) => { try { navigator.vibrate && navigator.vibrate(ms) } catch (e) {} }

// ---------------- 场景 ----------------
// 坐标都是图片上的比例（左上 0,0 → 右下 1,1）。
//   fy：选场景时，画面上半截要露出的重点在图片的多高
//   water：水面 [上, 下, 波动幅度, 波光]    sway：轻轻晃 [上, 下, 幅度, 左边界, 右边界]
//   glow：一盏会呼吸的灯 [x, y, 半径, 亮度, 颜色]
//   fx：另一层画的东西：motes 浮尘、steam 热气、rain 雨、stars 星星、lights 远处灯光
const WARM = [1, .74, .42]
const SCENES = [
  // 白天专注
  { id: 'desk2', tab: 0, name: '咪的书桌', sub: '咪在写字，你也开始吧', snd: 'room', video: './assets/house2-write-hq.mp4', img: './assets/house2-poster.jpg', thumb: A + 'desk2-s.jpg', fy: .55, mins: 25 },
  { id: 'beach', tab: 0, name: '海边伞下', sub: '浪一层一层地来', snd: 'waves', fy: .36, water: [.29, .56, .0055, 1], sway: [.04, .27, .0016, .42, 1], fx: { motes: [.0, .25, .5, .55, 10] } },
  { id: 'window', tab: 0, name: '窗边闹钟', sub: '滴答，滴答，慢慢来', snd: 'clock', fy: .42, sway: [0, 1, .0035, .72, 1], fx: { motes: [.05, .1, .7, .75, 26] } },
  { id: 'sage', tab: 0, name: '清晨餐台', sub: '一杯热的，窗外有鸟', snd: 'birds', fy: .42, fx: { steam: [.82, .405], motes: [0, 0, .55, .6, 22] } },
  { id: 'wheat', tab: 0, name: '稻田的风', sub: '风从田那头吹过来', snd: 'wind', fy: .42, sway: [.27, 1, .0032, 0, .78], fx: { motes: [0, .3, 1, .9, 14] } },
  { id: 'desk10', tab: 0, name: '咪的木桌', sub: '台灯下，咪陪你写', snd: 'rainsoft', video: './assets/house10.mp4', img: './assets/house10-poster.jpg', thumb: A + 'desk10-s.jpg', fy: .5 },
  // 深夜助眠
  { id: 'nrain', tab: 1, name: '雨夜窗边', sub: '窗外下着小雨', snd: 'rain', fy: .4, img: A + 'n_window_rain.jpg', glow: [.56, .6, .2, .16, WARM], fx: { rain: [.03, .2, .68, .58], lights: [.03, .38, .68, .58, 14] } },
  { id: 'nattic', tab: 1, name: '阁楼星空', sub: '天窗外是银河', snd: 'night', fy: .3, img: A + 'n_attic_stars.jpg', glow: [.87, .31, .16, .2, WARM], fx: { stars: [.38, 0, .7, .085, 26], motes: [.6, .2, 1, .6, 8] } },
  { id: 'nbeach', tab: 1, name: '月光海边', sub: '月亮把海铺成一条路', snd: 'wavesoft', fy: .34, img: A + 'n_beach_moon.jpg', water: [.29, .6, .005, 1.4], glow: [.82, .575, .09, .3, WARM], sway: [.0, .24, .0014, .4, 1], fx: { stars: [0, 0, .9, .26, 22] } },
  { id: 'ndesk', tab: 1, name: '台灯下', sub: '最后一页，写完就睡', snd: 'rainsoft', fy: .5, img: A + 'n_desk_lamp.jpg', glow: [.95, .42, .26, .2, WARM], fx: { motes: [.6, .3, 1, .7, 14] } },
  // 沉浸放空
  { id: 'lake', tab: 2, name: '湖边长廊', sub: '傍晚，水拍着岸', snd: 'lake', fy: .4, water: [.38, .63, .0045, 1], fx: { motes: [0, .1, .6, .45, 10] } },
  { id: 'picnic', tab: 2, name: '果园野餐', sub: '树影里躺一会儿', snd: 'birds', fy: .4, sway: [0, .3, .0022, .3, 1], fx: { motes: [0, .1, 1, .6, 18] } },
  { id: 'attic', tab: 2, name: '天窗小阁楼', sub: '被子晒过太阳', snd: 'windsoft', fy: .42, glow: [.86, .3, .14, .1, WARM], fx: { motes: [.2, .05, .9, .6, 24] } },
  { id: 'kitchen', tab: 2, name: '麦田厨房', sub: '水快开了', snd: 'room', fy: .38, sway: [.3, .46, .0018, 0, .52], fx: { steam: [.78, .435], motes: [0, .05, .55, .55, 16] } },
  { id: 'lounge', tab: 2, name: '懒人沙发', sub: '什么也不想', snd: 'windsoft', fy: .45, fx: { motes: [0, 0, .5, .5, 22] } },
  // 隐藏场景：累计专注够了才打开
  { id: 'bed', tab: 2, name: '床上发呆', sub: '', snd: 'room', fy: .45, lock: 25, fx: { motes: [0, 0, 1, .6, 18] } },
  { id: 'curtain', tab: 0, name: '风吹窗帘', sub: '', snd: 'wind', fy: .4, lock: 50, sway: [0, 1, .004, .55, 1], fx: { motes: [0, 0, .6, .7, 18] } },
  { id: 'deskback', tab: 0, name: '咪的背影', sub: '', snd: 'room', fy: .45, lock: 90, fx: { motes: [0, 0, 1, .6, 16] } },
  { id: 'corner', tab: 2, name: '休闲角落', sub: '', snd: 'windsoft', fy: .45, lock: 150, fx: { motes: [0, 0, 1, .6, 16] } }
]
SCENES.forEach((s) => { if (!s.img) s.img = A + s.id + '.jpg'; if (!s.thumb) s.thumb = s.img.replace(/\.jpg$/, '-s.jpg') })
const TABS = [{ n: '白天专注', mins: 25 }, { n: '深夜助眠', mins: 30 }, { n: '沉浸放空', mins: 15 }]
const SNDNAME = { waves: '浪声', wavesoft: '远处的浪', lake: '湖水', rain: '雨声', rainsoft: '窗外小雨', wind: '风声', windsoft: '微风', birds: '鸟叫', clock: '钟表', night: '虫鸣', room: '安静的房间' }
const minutesTotal = () => store.get('total', 0)
const isOpen = (s) => !s.lock || minutesTotal() >= s.lock
const listOf = (tab) => SCENES.filter((s) => s.tab === tab && isOpen(s))

// ---------------- 画面：WebGL ----------------
const cv = $('#gl'), fxc = $('#fx'), fctx = fxc.getContext('2d')
const DPR = Math.min(2, window.devicePixelRatio || 1)
let W = 390, H = 848
const gl = cv.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' })
const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D tA,tB;
uniform vec4 xA,xB,wA,wB,sA,sB,gA,gB;
uniform vec2 rA,rB;
uniform vec3 cA,cB;
uniform float k,t,hf,dim;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 sc(sampler2D tx,vec4 x,vec4 w,vec4 s,vec2 r,vec4 g,vec3 gc){
  vec2 q=vec2(v.x,v.y/hf);
  vec2 u=(q-.5)*x.xy+x.zw;
  if(w.z>0.){
    float a=smoothstep(w.x,w.x+.03,u.y)*(1.-smoothstep(w.y-.05,w.y,u.y));
    float d=clamp((u.y-w.x)/(w.y-w.x),0.,1.);
    float am=w.z*(.25+d*1.2);
    u.x+=sin(u.y*(260.-d*170.)+t*1.5+sin(u.x*9.+t*.4)*1.2)*am*a*.55;
    u.y+=sin(u.x*24.+u.y*120.-t*1.2)*am*a*.3;
  }
  if(s.z>0.){
    float a=smoothstep(s.x,s.x+.06,u.y)*(1.-smoothstep(s.y-.06,s.y,u.y))*smoothstep(s.w,s.w+.06,u.x)*(1.-smoothstep(r.x-.06,r.x,u.x));
    u.x+=(sin(t*.85+u.y*6.+u.x*2.)*.65+sin(t*1.9+u.y*13.)*.35)*s.z*a;
    u.y+=sin(t*.7+u.x*5.)*s.z*.35*a;
  }
  vec3 c=texture2D(tx,clamp(u,.001,.999)).rgb;
  if(w.w>0.){
    float a=smoothstep(w.x,w.x+.03,u.y)*(1.-smoothstep(w.y-.04,w.y,u.y));
    vec2 cell=floor(u*vec2(150.,300.));
    float rr=h(cell);
    float tw=pow(sin(t*2.2+rr*40.)*.5+.5,10.);
    float l=dot(c,vec3(.3,.59,.11));
    c+=vec3(1.,.96,.88)*step(.984,rr)*tw*a*w.w*smoothstep(.4,.85,l)*.75;
  }
  if(g.w>0.){
    float d=length((u-g.xy)*vec2(1.,1.78));
    float fl=.86+.08*sin(t*5.3)+.06*sin(t*11.7+1.3);
    c+=gc*g.w*fl*exp(-d*d/(g.z*g.z));
  }
  return c;
}
void main(){
  vec3 c=sc(tA,xA,wA,sA,rA,gA,cA);
  if(k>.001){vec3 b=sc(tB,xB,wB,sB,rB,gB,cB);c=mix(c,b,k);}
  float vg=1.-.18*pow(length((v-.5)*vec2(1.2,1.)),2.2);
  gl_FragColor=vec4(c*dim*vg,1.);
}`
let prog, U = {}
const slots = [{ tex: null, sc: null, el: null, ready: false, unit: 0 }, { tex: null, sc: null, el: null, ready: false, unit: 1 }]
function glInit() {
  if (!gl) return
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s }
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog)
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  ;['tA', 'tB', 'xA', 'xB', 'wA', 'wB', 'sA', 'sB', 'gA', 'gB', 'rA', 'rB', 'cA', 'cB', 'k', 't', 'hf', 'dim'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n) })
  slots.forEach((s, i) => {
    s.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([27, 24, 34, 255]))
  })
  gl.uniform1i(U.tA, 0); gl.uniform1i(U.tB, 1)
}
function resize() {
  W = app.clientWidth; H = app.clientHeight
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR)
  fxc.width = Math.round(W * DPR); fxc.height = Math.round(H * DPR)
  if (gl) gl.viewport(0, 0, cv.width, cv.height)
}

// 图片 / 视频的缓存
const imgs = {}
function loadImg(src) {
  if (imgs[src]) return imgs[src].p
  const im = new Image(); im.decoding = 'async'
  const p = new Promise((ok) => { im.onload = () => ok(im); im.onerror = () => ok(null) })
  im.src = src; imgs[src] = { im, p }
  return p
}
const vids = {}
function getVid(src) {
  if (vids[src]) return vids[src]
  const v = document.createElement('video')
  v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'
  v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('muted', '')
  v.crossOrigin = 'anonymous'; v.src = src
  vids[src] = v
  return v
}
function upload(slot, el) {
  if (!gl || !el) return
  gl.activeTexture(gl.TEXTURE0 + slot.unit); gl.bindTexture(gl.TEXTURE_2D, slot.tex)
  try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el); slot.ready = true } catch (e) {}
}
// 把一个场景放进某个槽：先放图（马上有），是视频的话等视频能放了再换成视频
function fillSlot(slot, sc) {
  slot.sc = sc; slot.ready = false; slot.el = null; slot.iw = 941; slot.ih = 1672
  const my = sc
  return loadImg(sc.img).then((im) => {
    if (slot.sc !== my) return
    if (im) { upload(slot, im); slot.iw = im.naturalWidth; slot.ih = im.naturalHeight }
    if (sc.video) {
      const v = getVid(sc.video)
      const go = () => { if (slot.sc === my) { slot.el = v; slot.iw = v.videoWidth || slot.iw; slot.ih = v.videoHeight || slot.ih } }
      try { const r = v.play(); if (r && r.catch) r.catch(() => {}) } catch (e) {}
      if (v.readyState >= 2) go(); else v.addEventListener('loadeddata', go, { once: true })
    }
  })
}

// ---------------- 画面：怎么摆、怎么换 ----------------
const view = { hf: .58, ci: 0, k: 0, pan: 0, dim: 1, trans: null, pending: null, sleep: false }
function xf(slot) {
  const ia = (slot.iw || 941) / (slot.ih || 1672), ca = W / (H * view.hf)
  let sx = 1, sy = 1
  if (ia > ca) sx = ca / ia; else sy = ia / ca
  const z = 1.035 + .025 * Math.sin(T / 17 + slot.unit)
  sx /= z; sy /= z
  const fy = slot.sc ? slot.sc.fy : .5
  const cx = clamp(.5 + view.pan * (slot === slots[view.ci] ? 1 : -1) * .04 + .008 * Math.sin(T / 23), sx / 2, 1 - sx / 2)
  const cy = clamp(fy, sy / 2, 1 - sy / 2)
  return [sx, sy, cx, cy]
}
function toScr(x, ix, iy) { return [((ix - x[2]) / x[0] + .5) * W, ((iy - x[3]) / x[1] + .5) * H * view.hf] }
function setU(slot, s) {
  const sc = slot.sc || {}, x = slot.x = xf(slot), w = sc.water || [0, 0, 0, 0], sw = sc.sway || [0, 0, 0, 0, 1], g = sc.glow || [0, 0, .1, 0, [0, 0, 0]]
  gl.uniform4f(U['x' + s], x[0], x[1], x[2], x[3])
  gl.uniform4f(U['w' + s], w[0], w[1], w[2], w[3])
  gl.uniform4f(U['s' + s], sw[0], sw[1], sw[2], sw[3])
  gl.uniform2f(U['r' + s], sw[4], 0)
  gl.uniform4f(U['g' + s], g[0], g[1], g[2], g[3])
  gl.uniform3f(U['c' + s], g[4][0], g[4][1], g[4][2])
}
// 换场景：新场景放进另一个槽，两张叠着淡过去
function showScene(sc, dur) {
  const cur = slots[view.ci]
  if (cur.sc === sc && !view.trans) return
  if (view.trans) { view.pending = { sc, dur }; return }
  const nx = slots[1 - view.ci]
  const go = () => {
    view.trans = { t0: now(), dur: dur || 760 }
  }
  if (nx.sc === sc && nx.ready) go()
  else fillSlot(nx, sc).then(() => { if (nx.sc === sc) go() })
  fx.prep(1 - view.ci, sc)
}
function stepTrans() {
  const tr = view.trans
  if (!tr) return
  const p = clamp((now() - tr.t0) / tr.dur, 0, 1)
  view.k = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
  if (p >= 1) {
    view.ci = 1 - view.ci; view.k = 0; view.trans = null
    pauseIdleVids()
    if (view.pending) { const q = view.pending; view.pending = null; showScene(q.sc, q.dur) }
  }
}
function pauseIdleVids() {
  const live = new Set([slots[view.ci].el, view.k > 0 ? slots[1 - view.ci].el : null])
  Object.keys(vids).forEach((k) => { const v = vids[k]; if (!live.has(v) && !v.paused) try { v.pause() } catch (e) {} })
}

// ---------------- 另一层：浮尘、热气、雨、星星、灯光 ----------------
const sprite = (r, g, b) => {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(.35, `rgba(${r},${g},${b},.5)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`)
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c
}
const SPW = sprite(255, 246, 228), SPS = sprite(255, 255, 255), SPL = sprite(255, 196, 120)
const R = Math.random
const fx = {
  sys: [null, null],
  prep(i, sc) {
    const f = sc.fx || {}, s = { sc, motes: [], steam: [], rain: [], drops: [], stars: [], lights: [], sAcc: 0 }
    if (f.motes) { const [x0, y0, x1, y1, n] = f.motes; for (let j = 0; j < n; j++) s.motes.push({ x: lerp(x0, x1, R()), y: lerp(y0, y1, R()), vx: (R() - .5) * .006, vy: -(.002 + R() * .006), r: .8 + R() * 1.8, ph: R() * 6.3, sp: .6 + R() * 1.4, box: f.motes }) }
    if (f.rain) { for (let j = 0; j < 64; j++) s.rain.push({ x: R(), y: R(), l: .02 + R() * .03, v: .5 + R() * .5 }); for (let j = 0; j < 16; j++) s.drops.push({ x: R(), y: R(), r: 1.2 + R() * 2.6, v: R() < .35 ? .004 + R() * .02 : 0, w: R() * 6.3 }) }
    if (f.stars) { const [x0, y0, x1, y1, n] = f.stars; for (let j = 0; j < n; j++) s.stars.push({ x: lerp(x0, x1, R()), y: lerp(y0, y1, R()), r: .5 + R() * 1.1, ph: R() * 6.3, sp: .5 + R() * 2 }) }
    if (f.lights) { const [x0, y0, x1, y1, n] = f.lights; for (let j = 0; j < n; j++) s.lights.push({ x: lerp(x0, x1, R()), y: lerp(y0, y1, R()), r: 1.5 + R() * 2.5, ph: R() * 6.3, sp: .2 + R() * .6 }) }
    this.sys[i] = s
  },
  draw(i, a, dt) {
    const s = this.sys[i], slot = slots[i]
    if (!s || !slot.x || a < .01 || s.sc !== slot.sc) return
    const x = slot.x, c = fctx, f = s.sc.fx || {}
    const P = (ix, iy) => toScr(x, ix, iy)
    const pxs = W / x[0] / 941   // 图片上一个像素在屏幕上多大
    c.globalCompositeOperation = 'lighter'
    s.motes.forEach((m) => {
      m.x += m.vx * dt * m.sp; m.y += m.vy * dt * m.sp
      const b = m.box
      if (m.y < b[1]) m.y = b[3]; if (m.x < b[0]) m.x = b[2]; if (m.x > b[2]) m.x = b[0]
      const [px, py] = P(m.x, m.y), al = (.35 + .45 * Math.sin(T * 1.3 * m.sp + m.ph)) * a
      if (al <= 0) return
      const r = m.r * 4.5
      c.globalAlpha = al; c.drawImage(SPW, px - r, py - r, r * 2, r * 2)
    })
    s.stars.forEach((m) => {
      const [px, py] = P(m.x, m.y), al = Math.pow(.5 + .5 * Math.sin(T * m.sp + m.ph), 3) * a * .9
      const r = m.r * 4
      c.globalAlpha = al; c.drawImage(SPS, px - r, py - r, r * 2, r * 2)
    })
    s.lights.forEach((m) => {
      const [px, py] = P(m.x, m.y), al = (.25 + .35 * Math.max(0, Math.sin(T * m.sp + m.ph))) * a
      const r = m.r * 3
      c.globalAlpha = al; c.drawImage(SPL, px - r, py - r, r * 2, r * 2)
    })
    c.globalCompositeOperation = 'source-over'
    if (f.steam) {
      s.sAcc += dt
      while (s.sAcc > .26) { s.sAcc -= .26; s.steam.push({ age: 0, life: 3.2 + R() * 1.4, dx: (R() - .5) * 6, ph: R() * 6.3, sz: .8 + R() * .5 }) }
      const [ox, oy] = P(f.steam[0], f.steam[1])
      s.steam = s.steam.filter((p) => (p.age += dt) < p.life)
      s.steam.forEach((p) => {
        const q = p.age / p.life
        const px = ox + p.dx + Math.sin(p.age * 1.6 + p.ph) * 7 * q + q * 6, py = oy - q * 95 * pxs * 1.4
        const r = (5 + q * 24) * p.sz * Math.max(.7, pxs)
        c.globalAlpha = Math.sin(Math.PI * Math.min(1, q * 1.25)) * .16 * a
        c.drawImage(SPS, px - r, py - r, r * 2, r * 2)
      })
    }
    if (f.rain) {
      const [x0, y0] = P(f.rain[0], f.rain[1]), [x1, y1] = P(f.rain[2], f.rain[3])
      const rw = x1 - x0, rh = y1 - y0
      c.save(); c.beginPath(); c.rect(x0, y0, rw, rh); c.clip()
      c.strokeStyle = 'rgba(200,215,255,1)'; c.lineWidth = 1; c.lineCap = 'round'
      s.rain.forEach((d) => {
        d.y += d.v * dt * 1.1; if (d.y > 1.05) { d.y = -.05; d.x = R() }
        const px = x0 + d.x * rw, py = y0 + d.y * rh, L = d.l * rh
        c.globalAlpha = .22 * a * d.v; c.beginPath(); c.moveTo(px, py); c.lineTo(px - L * .12, py + L); c.stroke()
      })
      s.drops.forEach((d) => {
        if (d.v) { d.y += d.v * dt; if (d.y > 1.02) { d.y = -.02; d.x = R() } }
        const px = x0 + d.x * rw + Math.sin(T * .7 + d.w) * .6, py = y0 + d.y * rh, r = d.r
        c.globalAlpha = .5 * a
        c.fillStyle = 'rgba(10,16,34,.55)'; c.beginPath(); c.ellipse(px, py + r * .15, r, r * 1.12, 0, 0, 6.3); c.fill()
        c.fillStyle = 'rgba(190,210,255,.65)'; c.beginPath(); c.ellipse(px - r * .3, py - r * .35, r * .32, r * .26, 0, 0, 6.3); c.fill()
      })
      c.restore()
    }
    c.globalAlpha = 1
  }
}

// ---------------- 每一帧 ----------------
let T = 0, last = now()
function frame() {
  requestAnimationFrame(frame)
  const n = now(), dt = Math.min(.05, (n - last) / 1000); last = n
  if (view.sleep) return
  T = (T + dt) % 3600
  stepTrans(); ui.step(dt)
  if (!gl) return
  const a = slots[view.ci], b = slots[1 - view.ci]
  ;[a, view.k > 0 ? b : null].forEach((s) => {
    if (s && s.el && s.el.readyState >= 2 && s.el.currentTime !== s.lt) { s.lt = s.el.currentTime; upload(s, s.el) }
  })
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex)
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex)
  setU(a, 'A'); setU(b, 'B')
  gl.uniform1f(U.k, view.k); gl.uniform1f(U.t, T); gl.uniform1f(U.hf, view.hf); gl.uniform1f(U.dim, view.dim)
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  fctx.setTransform(DPR, 0, 0, DPR, 0, 0); fctx.clearRect(0, 0, W, H)
  fctx.save(); fctx.beginPath(); fctx.rect(0, 0, W, H * view.hf); fctx.clip()
  fx.draw(view.ci, 1 - view.k, dt); if (view.k > 0) fx.draw(1 - view.ci, view.k, dt)
  fctx.restore()
}

// ---------------- 声音：后台线程里合成，循环无缝 ----------------
const SYN = `
const R=Math.random;
function mk(sr,L){return [new Float32Array(sr*L),new Float32Array(sr*L)]}
function pinkGen(){let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;return()=>{const w=R()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;const o=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;return o*.11}}
function brownGen(){let b=0;return()=>{b=(b+.02*(R()*2-1))/1.02;return b*3.5}}
function waves(sr,L,soft){const [l,r]=mk(sr,L);const ws=[];let t=.8;while(t<L-3){const big=R();ws.push({s:t,a:(.45+.75*big)*(soft?.7:1),d:3.8+3*big});t+=(soft?5:4)+R()*3.4}
 for(let ch=0;ch<2;ch++){const d=ch?r:l,P=pinkGen(),B=brownGen();let lp=0;const off=ch?.17:0;
  for(let i=0;i<d.length;i++){const tt=i/sr-off;let E=0,F=0;for(const w of ws){let x=tt-w.s;if(x<-1)continue;if(x>w.d*2)continue;const pk=w.d*.42;if(x<0)x=0;if(x<pk)E+=w.a*Math.pow(x/pk,2)*.7;else{const dc=Math.exp(-(x-pk)/(w.d*.38));E+=w.a*dc;F+=w.a*dc*Math.exp(-(x-pk)/(w.d*.5))}}
   const b=B(),p=P();lp+=.08*(b-lp);d[i]=(lp*(.3+1.1*E)+p*(.03+(soft?.3:.5)*F*F)+b*.25*E)*.55}}
 return [l,r]}
function lake(sr,L){const [l,r]=mk(sr,L);for(let ch=0;ch<2;ch++){const d=ch?r:l,P=pinkGen(),B=brownGen();let lp=0,hp=0;const ph=R()*9;
 for(let i=0;i<d.length;i++){const t=i/sr;const e=.35+.3*Math.sin(t*2.1+ph)*Math.sin(t*.73+ch)+.25*Math.pow(Math.max(0,Math.sin(t*1.37+ph*2)),6);
  const p=P();lp+=.12*(p-lp);hp=p-lp;d[i]=(lp*.9*e+hp*.22*e*e+B()*.12)*.6}}return [l,r]}
function rain(sr,L,soft){const [l,r]=mk(sr,L);for(let ch=0;ch<2;ch++){const d=ch?r:l,P=pinkGen(),B=brownGen();let lp=0,lp2=0;
 const dn=soft?28:70;for(let i=0;i<d.length;i++){const p=P();lp+=.35*(p-lp);lp2+=.05*(B()-lp2);d[i]=lp*(soft?.33:.5)+lp2*.35}
 const N=Math.floor(L*dn);for(let k=0;k<N;k++){const at=Math.floor(R()*d.length),f=1800+R()*4200,a=(.02+R()*R()*.12)*(soft?.8:1),dur=Math.floor(sr*(.004+R()*.012));for(let j=0;j<dur&&at+j<d.length;j++){d[at+j]+=Math.sin(2*Math.PI*f*j/sr)*a*Math.exp(-j/(dur*.25))}}
 const M=Math.floor(L*(soft?1.2:2.5));for(let k=0;k<M;k++){const at=Math.floor(R()*d.length),f=500+R()*600,dur=Math.floor(sr*.06);for(let j=0;j<dur&&at+j<d.length;j++)d[at+j]+=Math.sin(2*Math.PI*f*j/sr*(1+j/dur*.6))*.05*Math.exp(-j/(dur*.2))}}
 return [l,r]}
function wind(sr,L,soft){const [l,r]=mk(sr,L);const g=[R()*9,R()*9,R()*9];for(let ch=0;ch<2;ch++){const d=ch?r:l,P=pinkGen(),B=brownGen();let lp=0,lp2=0;
 for(let i=0;i<d.length;i++){const t=i/sr+ch*.4;const e=.35+.3*Math.sin(t*.31+g[0])+.2*Math.sin(t*.71+g[1])+.15*Math.sin(t*1.33+g[2]);const c=.02+.07*Math.max(0,e);
  const p=P();lp+=c*(p-lp);lp2+=.01*(B()-lp2);d[i]=(lp*2.4*Math.max(.08,e)+lp2*.5)*(soft?.55:.85)}}return [l,r]}
function chirp(d,sr,at,f0,n,a){let pos=at;for(let k=0;k<n;k++){const dur=Math.floor(sr*(.05+R()*.07)),f1=f0*(.9+R()*.4),f2=f1*(R()<.5?1.35:.75);let ph=0;
 for(let j=0;j<dur&&pos+j<d.length;j++){const q=j/dur,f=f1+(f2-f1)*q+Math.sin(j/sr*2*Math.PI*38)*f1*.04;ph+=2*Math.PI*f/sr;d[pos+j]+=Math.sin(ph)*a*Math.sin(Math.PI*q)}pos+=dur+Math.floor(sr*(.03+R()*.08))}}
function birds(sr,L){const [l,r]=wind(sr,L,true);for(let ch=0;ch<2;ch++){const d=ch?r:l;for(let i=0;i<d.length;i++)d[i]*=.55}
 let t=.6;while(t<L-2){const pan=R(),f=2600+R()*2600,n=2+Math.floor(R()*4),a=.035+R()*.05;chirp(l,sr,Math.floor(t*sr),f,n,a*(1-pan*.7));chirp(r,sr,Math.floor((t+.002)*sr),f,n,a*(.3+pan*.7));t+=1.2+R()*3.2}return [l,r]}
function room(sr,L,tick){const [l,r]=mk(sr,L);for(let ch=0;ch<2;ch++){const d=ch?r:l,B=brownGen(),P=pinkGen();let lp=0;for(let i=0;i<d.length;i++){lp+=.02*(P()-lp);d[i]=B()*.18+lp*.4}}
 if(tick){for(let s=0;s<L;s++){for(const ch of [l,r]){const at=Math.floor((s+.05)*sr),f=s%2?2350:2050,dur=Math.floor(sr*.03);for(let j=0;j<dur&&at+j<ch.length;j++){ch[at+j]+=(Math.sin(2*Math.PI*f*j/sr)*.7+(R()*2-1)*.5)*.09*Math.exp(-j/(sr*.0035))}}}}
 return [l,r]}
function night(sr,L){const [l,r]=wind(sr,L,true);for(const d of [l,r])for(let i=0;i<d.length;i++)d[i]*=.5;
 const cr=[{f:4300,rate:.55,p:R()},{f:4700,rate:.83,p:R()},{f:3900,rate:1.1,p:R()}];
 for(const c of cr){const pan=R();let t=c.p;while(t<L-.5){for(let k=0;k<3;k++){const at=Math.floor((t+k*.034)*sr),dur=Math.floor(sr*.018);for(let j=0;j<dur&&at+j<l.length;j++){const v=Math.sin(2*Math.PI*c.f*j/sr)*Math.sin(Math.PI*j/dur)*.028;l[at+j]+=v*(1-pan*.6);r[at+j]+=v*(.4+pan*.6)}}t+=c.rate*(.9+R()*.2)}}
 return [l,r]}
function make(kind,sr){const L=kind==='clock'?20:24;let o;
 if(kind==='waves')o=waves(sr,L+3,false);else if(kind==='wavesoft')o=waves(sr,L+3,true);else if(kind==='lake')o=lake(sr,L+3);
 else if(kind==='rain')o=rain(sr,L+3,false);else if(kind==='rainsoft')o=rain(sr,L+3,true);else if(kind==='wind')o=wind(sr,L+3,false);else if(kind==='windsoft')o=wind(sr,L+3,true);
 else if(kind==='birds')o=birds(sr,L+3);else if(kind==='night')o=night(sr,L+3);else if(kind==='clock')o=room(sr,L+3,true);else o=room(sr,L+3,false);
 const n=sr*L,X=sr*3,out=[];
 for(const d of o){const q=new Float32Array(n);for(let i=0;i<n;i++)q[i]=d[i];for(let i=0;i<X;i++){const a=i/X;q[i]=d[i]*a+d[n+i]*(1-a)}
  let s=0;for(let i=0;i<n;i+=7)s+=q[i]*q[i];const TG={waves:.11,wavesoft:.075,lake:.085,rain:.1,rainsoft:.07,wind:.095,windsoft:.065,birds:.085,night:.065,clock:.055,room:.055};const rms=Math.sqrt(s/(n/7))||1,g=(TG[kind]||.08)/rms;for(let i=0;i<n;i++)q[i]=Math.tanh(q[i]*g*1.1)/1.1;out.push(q)}
 return out}
onmessage=(e)=>{const {kind,sr}=e.data;const o=make(kind,sr);postMessage({kind,l:o[0],r:o[1]},[o[0].buffer,o[1].buffer])}
`
const audio = {
  ctx: null, master: null, bufs: {}, wait: {}, cur: null, on: store.get('snd', true), level: .6, worker: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return }
    try {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
      this.ctx = new (window.AudioContext || window.webkitAudioContext)()
      this.master = this.ctx.createGain(); this.master.gain.value = this.on ? 1 : 0
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000
      this.master.connect(lp); lp.connect(this.ctx.destination)
      this.worker = new Worker(URL.createObjectURL(new Blob([SYN], { type: 'text/javascript' })))
      this.worker.onmessage = (e) => {
        const { kind, l, r } = e.data, b = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate)
        b.copyToChannel ? (b.copyToChannel(l, 0), b.copyToChannel(r, 1)) : (b.getChannelData(0).set(l), b.getChannelData(1).set(r))
        this.bufs[kind] = b; (this.wait[kind] || []).forEach((f) => f(b)); delete this.wait[kind]
      }
      if (this.ctx.state === 'suspended') this.ctx.resume()
    } catch (e) { this.ctx = null }
  },
  get(kind) {
    if (this.bufs[kind]) return Promise.resolve(this.bufs[kind])
    return new Promise((ok) => {
      if (!this.wait[kind]) { this.wait[kind] = []; this.worker.postMessage({ kind, sr: this.ctx.sampleRate }) }
      this.wait[kind].push(ok)
    })
  },
  prewarm(list) { if (!this.ctx) return; list.forEach((k) => { if (!this.bufs[k] && !this.wait[k]) this.get(k) }) },
  play(kind, lvl) {
    if (!this.ctx) return
    if (lvl != null) this.level = lvl
    if (this.cur && this.cur.kind === kind) { this.vol(this.level, .8); return }
    const old = this.cur, me = { kind, src: null, g: this.ctx.createGain() }
    this.cur = me
    me.g.gain.value = 0; me.g.connect(this.master)
    if (old) this.fadeOut(old, 1.4)
    this.get(kind).then((b) => {
      if (this.cur !== me) return
      const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(me.g)
      s.start(0, Math.random() * b.duration * .9); me.src = s
      const t = this.ctx.currentTime; me.g.gain.setValueAtTime(0, t); me.g.gain.linearRampToValueAtTime(this.level, t + 1.6)
    })
  },
  fadeOut(o, sec) {
    const t = this.ctx.currentTime; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + sec)
    setTimeout(() => { try { o.src && o.src.stop() } catch (e) {} o.g.disconnect() }, sec * 1000 + 200)
  },
  vol(v, sec) { if (!this.cur || !this.ctx) return; const g = this.cur.g.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + (sec || .6)) },
  stop(sec) { if (this.cur && this.ctx) { this.fadeOut(this.cur, sec || 1.2); this.cur = null } },
  mute(on) {
    this.on = on; store.set('snd', on)
    if (!this.master) return
    const g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? 1 : 0, t + .5)
  },
  chime() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[[784, 0], [988, .18], [1175, .36], [1568, .6]].forEach(([f, d]) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.16, t + d + .02); g.gain.exponentialRampToValueAtTime(.0008, t + d + 2.4)
      o.connect(g); g.connect(this.master); o.start(t + d); o.stop(t + d + 2.5)
    })
  }
}

// ---------------- 界面 ----------------
const sheet = $('#sheet'), peek = $('#peek'), all = $('#all'), flowEl = $('#flow'), meta = $('.meta'), stat = $('#stat')
const spring = (x, k) => ({ x, v: 0, to: x, k: k || 210 })
const stepSpring = (s, dt) => {
  const c = 2 * Math.sqrt(s.k) * .92
  const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n
  for (let i = 0; i < n; i++) { const a = -s.k * (s.x - s.to) - c * s.v; s.v += a * h; s.x += s.v * h }
  if (Math.abs(s.x - s.to) < .0004 && Math.abs(s.v) < .002) { s.x = s.to; s.v = 0; return false }
  return true
}
const st = {
  tab: store.get('tab', 0), idx: store.get('idx', [1, 0, 0]), mode: 'browse',
  sh: null, flow: spring(0, 190), drag: null, hideT: 0, sess: null, floatT: 0
}
const peekY = () => H - 414, fullY = () => 96, hideY = () => H + 24
st.sh = spring(H + 24, 170)

const ui = {
  step(dt) {
    const moving = st.drag && st.drag.kind === 'sheet'
    if (!moving) stepSpring(st.sh, dt)
    const y = st.sh.x
    sheet.style.transform = `translate3d(0,${y.toFixed(2)}px,0)`
    view.hf = clamp((y + 34) / H, .2, 1)
    const t = clamp((peekY() - y) / (peekY() - fullY()), 0, 1)
    peek.style.opacity = clamp(1 - t * 1.9, 0, 1).toFixed(3)
    all.style.opacity = clamp((t - .35) / .6, 0, 1).toFixed(3)
    app.classList.toggle('full', t > .6)
    const so = st.mode === 'imm' ? 0 : clamp(1 - t * 2.2, 0, 1) * clamp((H - y) / 160, 0, 1)
    stat.style.opacity = so.toFixed(3); stat.style.pointerEvents = so > .5 ? 'auto' : 'none'
    stat.style.transform = `translate3d(0,${(Math.min(y, peekY() + 40) - 62).toFixed(1)}px,0)`
    if (!(st.drag && st.drag.kind === 'flow')) { if (stepSpring(st.flow, dt) || st.flowDirty) { st.flowDirty = false; layoutFlow() } }
    if (st.mode === 'imm' && !app.classList.contains('hideui')) { st.floatT -= dt; if (st.floatT <= 0) { st.floatT = 8 + R() * 4; floatWord() } }
  }
}

// --- 分类 ---
const tabsEl = $('.tabs'), pill = $('.tabpill')
TABS.forEach((t, i) => { const b = document.createElement('button'); b.className = 'tab'; b.textContent = t.n; b.onclick = () => setTab(i, true); tabsEl.appendChild(b) })
function paintTabs() {
  const bs = tabsEl.querySelectorAll('.tab'); bs.forEach((b, i) => b.classList.toggle('on', i === st.tab))
  const b = bs[st.tab]; if (!b) return
  pill.style.width = b.offsetWidth + 'px'; pill.style.transform = `translateX(${b.offsetLeft}px)`
  app.classList.toggle('night', st.tab === 1)
}

// --- 封面一排 ---
let cards = [], list = [], vinyl
function buildFlow() {
  flowEl.innerHTML = ''
  list = listOf(st.tab)
  cards = list.map((sc, i) => {
    const c = document.createElement('div'); c.className = 'card'
    c.innerHTML = `<div class="art" style="background-image:url('${sc.thumb}')"></div><div class="playbtn glass"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5z" fill="#fff"/></svg></div>`
    c.dataset.i = i; flowEl.appendChild(c); return c
  })
  vinyl = document.createElement('div'); vinyl.className = 'vinyl spin'; vinyl.innerHTML = '<div class="rec"><div class="lab"></div></div>'
  flowEl.insertBefore(vinyl, flowEl.firstChild)
  st.flowDirty = true
}
let lastNear = -1, nearT = 0
function cardPos(o) {
  const a = Math.abs(o), sg = Math.sign(o)
  const x = sg * (a <= 1 ? a * 126 : 126 + (a - 1) * 60)
  const s = a <= 1 ? 1 - a * .42 : Math.max(.26, .58 - (a - 1) * .15)
  return { x, s, ry: clamp(-o * 30, -46, 46), rz: clamp(o * 9, -15, 15), ty: Math.min(a, 2.2) * 9, op: clamp(2.7 - a, 0, 1) }
}
function layoutFlow() {
  const p = st.flow.x
  cards.forEach((c, i) => {
    const o = i - p, q = cardPos(o)
    if (q.op <= 0) { c.style.visibility = 'hidden'; return }
    c.style.visibility = ''
    c.style.transform = `translate3d(${q.x.toFixed(2)}px,${q.ty.toFixed(2)}px,${(-Math.abs(o) * 46).toFixed(1)}px) rotateY(${q.ry.toFixed(2)}deg) rotateZ(${q.rz.toFixed(2)}deg) scale(${q.s.toFixed(4)})`
    c.style.opacity = q.op.toFixed(3); c.style.zIndex = String(100 - Math.round(Math.abs(o) * 10))
    c.querySelector('.playbtn').style.opacity = clamp(1 - Math.abs(o) * 3, 0, 1).toFixed(3)
  })
  const n = clamp(Math.round(p), 0, list.length - 1), q = cardPos(n - p), d = Math.abs(n - p)
  const slide = (1 - clamp(d * 2.6, 0, 1)) * 52
  vinyl.style.transform = `translate3d(${(q.x + slide * q.s).toFixed(2)}px,${q.ty.toFixed(2)}px,${(-d * 46 - 1).toFixed(1)}px) rotateY(${q.ry.toFixed(2)}deg) scale(${(q.s * .96).toFixed(4)})`
  vinyl.style.opacity = clamp(1 - d * 2.4, 0, 1).toFixed(3); vinyl.style.zIndex = '1'
  if (n !== lastNear) {
    lastNear = n
    vinyl.querySelector('.lab').style.backgroundImage = `url('${list[n].thumb}')`
    setMeta(list[n])
    clearTimeout(nearT); nearT = setTimeout(() => pickNear(n), 150)
  }
}
function pickNear(n) {
  const sc = list[n]; if (!sc) return
  st.idx[st.tab] = n; store.set('idx', st.idx)
  showScene(sc)
  if (audio.ctx) audio.play(sc.snd, st.mode === 'imm' ? .9 : .5)
  paintAll()
}
let metaCur = null
function setMeta(sc) {
  const old = metaCur
  const d = document.createElement('div'); d.className = 'in0'
  d.innerHTML = `<div class="nm">${sc.name}</div><div class="sb">${sc.sub} · ${SNDNAME[sc.snd] || ''}</div>`
  meta.appendChild(d); void d.offsetWidth; d.className = ''
  if (old) { old.className = 'out'; setTimeout(() => old.remove(), 420) }
  metaCur = d
}
function setTab(i, user) {
  if (i === st.tab && user) return
  st.tab = i; store.set('tab', i)
  paintTabs()
  buildFlow()
  st.flow.x = st.flow.to = clamp(st.idx[i] || 0, 0, list.length - 1); st.flow.v = 0
  lastNear = -1; layoutFlow()
  if (user) { cards.forEach((c, k) => { c.animate([{ opacity: 0, transform: c.style.transform + ' translateY(18px)' }, { opacity: c.style.opacity, transform: c.style.transform }], { duration: 420 + Math.abs(k - st.flow.x) * 60, easing: 'cubic-bezier(.22,.8,.2,1)' }) }) }
}
function goCard(i, slow) { st.flow.to = clamp(i, 0, list.length - 1); if (slow) st.flow.k = 60; else st.flow.k = 190 }

// --- 全部场景 ---
function paintAll() {
  const cur = list[clamp(Math.round(st.flow.to), 0, list.length - 1)]
  let h = ''
  TABS.forEach((t, ti) => {
    const L = listOf(ti)
    h += `<div class="sec"><b>${t.n}</b><span>${L.length} 个场景</span></div><div class="mos">`
    const m = L.length - 1, sz = (k) => { if (k === 0) return ' big'; const j = k - 1; if (m === 3) return j === 2 ? ' wide' : ''; if (m === 2) return ' wide'; if (m === 1) return ' wide'; if (j < 4) return ''; const r = m - 4, q = j - 4; return (r % 2 === 1 && q === r - 1) ? ' full' : ' wide' }
    L.forEach((sc, k) => { h += `<div class="tile${sz(k)}${sc === cur ? ' on' : ''}" data-id="${sc.id}" style="background-image:url('${sc.thumb}')"><span>${sc.name}</span>${sc === cur ? '<div class="eq"><i></i><i></i><i></i></div>' : ''}</div>` })
    h += '</div>'
  })
  const L = SCENES.filter((s) => s.lock), got = L.filter(isOpen).length, next = L.filter((s) => !isOpen(s)).sort((a, b) => a.lock - b.lock)[0]
  h += `<div class="sec"><div><b>隐藏场景</b><small>${next ? '再专注 ' + (next.lock - minutesTotal()) + ' 分钟，解锁「' + next.name + '」' : '全部解锁啦'}</small></div><span>${got}/${L.length} 个场景</span></div><div class="mos">`
  L.forEach((sc) => { const op = isOpen(sc); h += `<div class="tile wide${op ? '' : ' lk'}" data-id="${sc.id}" style="background-image:url('${sc.thumb}')">${op ? '<span>' + sc.name + '</span>' : '<div class="lockico glass"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>'}</div>` })
  h += '</div>'
  all.innerHTML = h
}
all.addEventListener('click', (e) => {
  const t = e.target.closest('.tile'); if (!t) return
  const sc = SCENES.find((s) => s.id === t.dataset.id); if (!sc) return
  if (!isOpen(sc)) { toast('再专注 ' + (sc.lock - minutesTotal()) + ' 分钟，就能解锁「' + sc.name + '」'); vib(8); return }
  chooseScene(sc); st.sh.to = peekY()
})
function chooseScene(sc) {
  if (sc.tab !== st.tab) setTab(sc.tab, true)
  const i = list.indexOf(sc); if (i >= 0) goCard(i)
}

// --- 提示 ---
let toastT = 0
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400) }

// ---------------- 手势 ----------------
// 白卡片上：横着拨 = 换封面；竖着拉 = 卡片上下。全部场景里能正常滚动，滚到顶再往下拉就把卡片放回去。
const vt = { pts: [] }
const track = (x, y) => { const t = now(); vt.pts.push([t, x, y]); while (vt.pts.length > 2 && t - vt.pts[0][0] > 90) vt.pts.shift() }
const vel = () => { const a = vt.pts[0], b = vt.pts[vt.pts.length - 1]; if (!a || b[0] - a[0] < 8) return [0, 0]; return [(b[1] - a[1]) / (b[0] - a[0]), (b[2] - a[2]) / (b[0] - a[0])] }
sheet.addEventListener('pointerdown', (e) => {
  if (st.mode !== 'browse' || e.target.closest('#dice') || (e.target.closest('#all') && st.sh.x < peekY() - 40 && e.clientY > st.sh.x + 44)) return
  st.drag = { kind: '?', x0: e.clientX, y0: e.clientY, sy: st.sh.x, fp: st.flow.x, onFlow: Boolean(e.target.closest('#flow')), card: e.target.closest('.card'), id: e.pointerId, moved: false }
  vt.pts = []; track(e.clientX, e.clientY)
})
sheet.addEventListener('pointermove', (e) => {
  const d = st.drag; if (!d || d.id !== e.pointerId) return
  const dx = e.clientX - d.x0, dy = e.clientY - d.y0
  track(e.clientX, e.clientY)
  if (d.kind === '?') {
    if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return
    d.moved = true
    d.kind = d.onFlow && Math.abs(dx) > Math.abs(dy) ? 'flow' : 'sheet'
    st.flow.v = 0
    try { sheet.setPointerCapture(e.pointerId) } catch (er) {}
  }
  if (d.kind === 'flow') {
    let p = d.fp - dx / 112
    if (p < 0) p = -Math.pow(-p, .7) * .5; if (p > list.length - 1) p = list.length - 1 + Math.pow(p - list.length + 1, .7) * .5
    st.flow.x = st.flow.to = p; layoutFlow()
  } else {
    let y = d.sy + dy
    if (y < fullY()) y = fullY() - Math.pow(fullY() - y, .75)
    if (y > peekY()) y = peekY() + Math.pow(y - peekY(), .8) * .6
    st.sh.x = st.sh.to = y; st.sh.v = 0
  }
})
const endDrag = (e) => {
  const d = st.drag; if (!d || (e && d.id !== e.pointerId)) return
  st.drag = null
  const [vx, vy] = vel()
  if (d.kind === 'flow') {
    st.flow.v = -vx * 1000 / 112
    let to = Math.round(st.flow.x - vx * 220 / 112)
    to = clamp(to, 0, list.length - 1); st.flow.k = 190; st.flow.to = to
  } else if (d.kind === 'sheet') {
    st.sh.v = vy * 1000
    const goUp = vy < -.35 || (vy < .35 && st.sh.x < (peekY() + fullY()) / 2)
    st.sh.to = goUp ? fullY() : peekY()
    if (goUp) paintAll()
  } else if (!d.moved && d.card) {
    const i = +d.card.dataset.i
    if (i === Math.round(st.flow.x)) enterImm(); else goCard(i)
  } else if (!d.moved && d.y0 < st.sh.x + 30 && st.sh.x > peekY() - 20) {
    // 点一下卡片顶上那一截：拉开全部
  }
}
sheet.addEventListener('pointerup', endDrag); sheet.addEventListener('pointercancel', endDrag)
// 全部场景：滚到顶再往下拉，卡片跟着手指下来
;(() => {
  let ty = null, sy = 0, base = 0
  all.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; sy = all.scrollTop; base = st.sh.x; vt.pts = []; track(0, ty) }, { passive: true })
  all.addEventListener('touchmove', (e) => {
    if (ty == null) return
    const y = e.touches[0].clientY, dy = y - ty; track(0, y)
    if (all.scrollTop <= 0 && dy > 0 && sy <= 0) { e.preventDefault(); st.drag = { kind: 'sheet', id: -1 }; st.sh.x = st.sh.to = base + dy; st.sh.v = 0 }
  }, { passive: false })
  all.addEventListener('touchend', () => {
    if (st.drag && st.drag.id === -1) { st.drag = null; const [, vy] = vel(); st.sh.v = vy * 1000; st.sh.to = (vy > .3 || st.sh.x > fullY() + 120) ? peekY() : fullY() }
    ty = null
  })
})()
all.addEventListener('wheel', (e) => { if (all.scrollTop <= 0 && e.deltaY < -20) st.sh.to = peekY() }, { passive: true })
sheet.addEventListener('wheel', (e) => { if (st.mode === 'browse' && !e.target.closest('#all') && e.deltaY > 20) { st.sh.to = fullY(); paintAll() } }, { passive: true })
stat.addEventListener('click', () => { if (st.sess) enterImm() })

// 让咪帮我挑：转几圈，停在一个场景上
$('#dice').addEventListener('click', () => {
  const pool = SCENES.filter((s) => isOpen(s) && s !== list[Math.round(st.flow.to)])
  const sc = pool[Math.floor(R() * pool.length)]
  if (sc.tab !== st.tab) setTab(sc.tab, true)
  const i = list.indexOf(sc)
  st.flow.x = i > list.length / 2 ? 0 : list.length - 1
  goCard(i, true); layoutFlow()
  setTimeout(() => toast('咪帮你挑了「' + sc.name + '」'), 650)
  vib(10)
})

// ---------------- 沉浸专注 ----------------
const imm = $('#imm'), hit = document.createElement('div')
hit.style.cssText = 'position:absolute;inset:0;pointer-events:none'; imm.insertBefore(hit, imm.firstChild)
function curScene() { return list[clamp(Math.round(st.flow.to), 0, list.length - 1)] }
function enterImm() {
  if (st.mode === 'imm') return
  audio.init()
  st.mode = 'imm'; app.classList.add('imm'); app.classList.remove('hideui')
  hit.style.pointerEvents = 'auto'
  st.sh.k = 120; st.sh.to = hideY(); setTimeout(() => { st.sh.k = 170 }, 900)
  const sc = curScene(); paintWho(sc)
  audio.play(sc.snd, .9)
  if (!st.sess) startSess(TABS[st.tab].mins * 60, true)
  post({ focus: 'imm' })
  if (!store.get('swiped', false)) { setTimeout(() => $('#swipeHint').classList.add('on'), 1600); setTimeout(() => $('#swipeHint').classList.remove('on'), 5200) }
  st.floatT = 2.5; kick()
}
function exitImm() {
  if (st.mode !== 'imm') return
  st.mode = 'browse'; app.classList.remove('imm', 'hideui'); hit.style.pointerEvents = 'none'
  st.sh.to = peekY(); audio.vol(.5, 1)
  ;['tsheet', 'esheet', 'dsheet'].forEach((k) => $('#' + k).classList.remove('on'))
  post({ focus: 'browse' }); paintStat()
}
let kickT = 0
function kick() { app.classList.remove('hideui'); clearTimeout(kickT); kickT = setTimeout(() => { if (st.mode === 'imm' && !anySheet()) app.classList.add('hideui') }, 4500) }
const anySheet = () => document.querySelector('.gsheet.on')
function paintWho(sc) {
  $('#who .mini i').style.backgroundImage = `url('${sc.thumb}')`
  $('#scnm').textContent = TABS[sc.tab].n + ' · ' + (SNDNAME[sc.snd] || sc.name)
  let h = 0; for (const ch of sc.id) h = (h * 31 + ch.charCodeAt(0)) % 997
  st.ppl = 60 + h % 240; $('#ppl').textContent = st.ppl + ' 人和咪一起专注'
}
setInterval(() => { if (st.mode === 'imm' && st.ppl) { st.ppl += Math.round((R() - .45) * 3); $('#ppl').textContent = st.ppl + ' 人和咪一起专注' } }, 6000)
const WORDS = ['慢慢来', '深呼吸', '咪在呢', '一次只做一件事', '放轻松', '专注当下', '你做得很好']
function floatWord() {
  const f = document.createElement('div'); f.className = 'fw'
  f.textContent = WORDS[Math.floor(R() * WORDS.length)]
  f.style.left = (14 + R() * 40) + '%'; f.style.top = (26 + R() * 20) + '%'
  $('#floaty').appendChild(f); setTimeout(() => f.remove(), 9200)
}
$('#back').addEventListener('click', exitImm)
const sndBtn = $('#snd')
const paintSnd = () => { sndBtn.innerHTML = audio.on ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a7.6 7.6 0 0 1 0 11"/></svg>' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>'; sndBtn.setAttribute('aria-label', audio.on ? '关掉声音' : '打开声音') }
sndBtn.addEventListener('click', () => { audio.init(); audio.mute(!audio.on); paintSnd(); if (audio.on && !audio.cur) audio.play(curScene().snd, st.mode === 'imm' ? .9 : .5); kick() })
paintSnd()

// 沉浸时：左右滑 = 换场景（画面跟着手指淡过去）；轻点 = 露出 / 收起按钮
;(() => {
  let d = null
  hit.addEventListener('pointerdown', (e) => { if (anySheet()) return; d = { x0: e.clientX, y0: e.clientY, kind: '?', id: e.pointerId }; vt.pts = []; track(e.clientX, 0); try { hit.setPointerCapture(e.pointerId) } catch (er) {} })
  hit.addEventListener('pointermove', (e) => {
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0; track(e.clientX, 0)
    if (d.kind === '?') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      if (Math.abs(dx) < Math.abs(dy) || view.trans) { d.kind = 'no'; return }
      d.kind = 'swipe'; d.dir = dx < 0 ? 1 : -1
      const i = (Math.round(st.flow.to) + d.dir + list.length) % list.length
      d.to = list[i]; d.ti = i
      const nx = slots[1 - view.ci]; d.ready = false
      fillSlot(nx, d.to).then(() => { if (d && nx.sc === d.to) d.ready = true }); fx.prep(1 - view.ci, d.to)
      $('#swipeHint').classList.remove('on'); store.set('swiped', true)
    }
    if (d.kind === 'swipe') {
      if ((dx < 0 ? 1 : -1) !== d.dir) { view.k = 0; view.pan = dx / W; return }
      view.pan = dx / W * .6
      view.k = d.ready ? clamp(Math.abs(dx) / (W * .75), 0, 1) : 0
    }
  })
  const up = (e) => {
    if (!d || (e && d.id !== e.pointerId)) return
    const dd = d; d = null
    if (dd.kind === '?') { if (app.classList.contains('hideui')) kick(); else { app.classList.add('hideui'); clearTimeout(kickT) } return }
    if (dd.kind !== 'swipe') return
    const [vx] = vel(), k0 = view.k, pan0 = view.pan
    const go = dd.ready && (k0 > .3 || (Math.abs(vx) > .45 && Math.sign(-vx) === dd.dir))
    const t0 = now(), dur = go ? 520 : 380
    const tick = () => {
      const p = ease(clamp((now() - t0) / dur, 0, 1))
      view.k = lerp(k0, go ? 1 : 0, p); view.pan = lerp(pan0, 0, p)
      if (p < 1) { requestAnimationFrame(tick); return }
      if (go) {
        view.ci = 1 - view.ci; view.k = 0; pauseIdleVids()
        st.flow.x = st.flow.to = dd.ti; lastNear = dd.ti; st.idx[st.tab] = dd.ti; store.set('idx', st.idx)
        layoutFlow(); setMeta(dd.to); paintWho(dd.to); audio.play(dd.to.snd, .9)
        const nt = $('#nameT'); nt.querySelector('b').textContent = dd.to.name; nt.querySelector('small').textContent = dd.to.sub
        nt.classList.add('on'); clearTimeout(nt._t); nt._t = setTimeout(() => nt.classList.remove('on'), 1800)
        vib(6)
      }
    }
    requestAnimationFrame(tick)
  }
  hit.addEventListener('pointerup', up); hit.addEventListener('pointercancel', up)
})()

// ---------------- 倒计时 ----------------
const dg = $('#clock .dg'), csub = $('#clock .sub')
const COL = '01234567890'
function buildDigits() {
  dg.innerHTML = ''
  ;['d', 'd', 'c', 'd', 'd'].forEach((k) => {
    const s = document.createElement('span')
    if (k === 'c') { s.className = 'c'; s.textContent = ':' } else { const em = document.createElement('em'); em.innerHTML = COL.split('').join('<br>'); s.appendChild(em) }
    dg.appendChild(s)
  })
}
buildDigits()
const shown = [-1, -1, -1, -1]
function setDigits(sec, instant) {
  const m = Math.floor(sec / 60), s = sec % 60, v = [Math.floor(m / 10) % 10, m % 10, Math.floor(s / 10), s % 10]
  const ems = dg.querySelectorAll('em')
  v.forEach((d, i) => {
    if (shown[i] === d) return
    const em = ems[i], prev = shown[i]; shown[i] = d
    if (instant || prev < 0) { em.style.transition = 'none'; em.style.transform = `translateY(${-d * 1.04}em)`; void em.offsetWidth; em.style.transition = ''; return }
    // 往下数：9 → 8 → …；0 → 9 的时候从上面那格（10 = 0）滑下来
    if (d === 9 && prev === 0) { em.style.transition = 'none'; em.style.transform = 'translateY(-10.4em)'; void em.offsetWidth; em.style.transition = '' }
    em.style.transform = `translateY(${-d * 1.04}em)`
  })
}
const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
function startSess(total, fresh) {
  st.sess = { total, endAt: Date.now() + total * 1000, left: total, paused: false, t0: Date.now(), done: 0 }
  setDigits(total, fresh); paintSess(); paintStat()
}
function leftNow() { const s = st.sess; if (!s) return 0; return s.paused ? s.left : Math.max(0, Math.ceil((s.endAt - Date.now()) / 1000)) }
function paintSess() {
  const s = st.sess; if (!s) return
  app.classList.toggle('paused', s.paused)
  $('#pIco').innerHTML = s.paused ? '<path d="M5.5 3.2v11.6a.7.7 0 0 0 1.05.6l9.2-5.8a.7.7 0 0 0 0-1.2L6.55 2.6a.7.7 0 0 0-1.05.6z" fill="#fff"/>' : '<rect x="3.5" y="2.5" width="3.6" height="13" rx="1.4" fill="#fff"/><rect x="10.9" y="2.5" width="3.6" height="13" rx="1.4" fill="#fff"/>'
  csub.textContent = s.paused ? '暂停中 · 轻点 ▶ 继续' : '咪陪着你 · 预计 ' + hhmm(s.endAt) + ' 结束'
}
function paintStat() {
  const b = stat.querySelector('b'), sm = stat.querySelector('small')
  stat.classList.toggle('run', Boolean(st.sess))
  if (st.sess) { const l = leftNow(); b.textContent = st.sess.paused ? '专注暂停中' : '专注中'; sm.textContent = String(Math.floor(l / 60)).padStart(2, '0') + ':' + String(l % 60).padStart(2, '0') + ' · 点这里回去' }
  else { b.textContent = '今天专注'; sm.textContent = store.get('day', { d: '', m: 0 }).d === new Date().toDateString() ? store.get('day', { m: 0 }).m + ' 分钟' : '0 分钟' }
}
function addMinutes(m) {
  if (m <= 0) return []
  const before = SCENES.filter((s) => s.lock && isOpen(s))
  store.set('total', minutesTotal() + m)
  const today = new Date().toDateString(), d = store.get('day', { d: today, m: 0 })
  store.set('day', { d: today, m: (d.d === today ? d.m : 0) + m })
  return SCENES.filter((s) => s.lock && isOpen(s) && before.indexOf(s) < 0)
}
setInterval(() => {
  const s = st.sess; if (!s) return
  const l = leftNow()
  if (l !== s.left || s.paused) { s.left = l; setDigits(l) }
  if (st.mode !== 'imm') paintStat()
  if (!s.paused && l <= 0) finishSess()
}, 250)
function finishSess() {
  const s = st.sess; if (!s) return
  st.sess = null
  const m = Math.round(s.total / 60), news = addMinutes(m)
  audio.chime(); audio.vol(.35, 2)
  $('#dStamp').textContent = m + ' MIN'
  $('#dTitle').textContent = '专注完成 · ' + m + ' 分钟'
  $('#dTxt').textContent = news.length ? '解锁了隐藏场景「' + news[0].name + '」，去卡片里看看' : '咪全程陪着你，今天也很棒'
  const seal = $('#dsheet .seal'); seal.classList.remove('pop'); void seal.getBoundingClientRect(); seal.classList.add('pop')
  if (st.mode !== 'imm') enterImm()
  openSheet('dsheet'); paintAll(); paintStat()
}
function endSess() {
  const s = st.sess; if (!s) return
  const m = Math.floor((s.total - leftNow()) / 60)
  st.sess = null
  const news = addMinutes(m)
  toast(m > 0 ? '这次专注了 ' + m + ' 分钟' + (news.length ? '，解锁了「' + news[0].name + '」' : '') : '下次再一起专注吧')
  paintAll(); exitImm(); paintStat()
}
function openSheet(id) { ;['tsheet', 'esheet', 'dsheet'].forEach((k) => $('#' + k).classList.toggle('on', k === id)); app.classList.remove('hideui'); clearTimeout(kickT) }
function closeSheets() { ;['tsheet', 'esheet', 'dsheet'].forEach((k) => $('#' + k).classList.remove('on')); kick() }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheets))
$('#bPause').addEventListener('click', () => {
  const s = st.sess; if (!s) { startSess(TABS[st.tab].mins * 60); return }
  if (s.paused) { s.endAt = Date.now() + s.left * 1000; s.paused = false; audio.vol(.9, 1); slots.forEach((x) => { if (x.el) try { x.el.play() } catch (e) {} }) }
  else { s.left = leftNow(); s.paused = true; audio.vol(.2, 1) }
  paintSess(); kick(); vib(6)
})
$('#bStop').addEventListener('click', () => {
  if (!st.sess) { exitImm(); return }
  const m = Math.floor((st.sess.total - leftNow()) / 60)
  $('#eTxt').textContent = m > 0 ? '已经专注了 ' + m + ' 分钟，再坚持一下？' : '才刚开始呢，再陪咪一会儿？'
  openSheet('esheet')
})
$('#eGo').addEventListener('click', closeSheets)
$('#eEnd').addEventListener('click', () => { closeSheets(); endSess() })
$('#dAgain').addEventListener('click', () => { closeSheets(); startSess(TABS[st.tab].mins * 60); audio.vol(.9, 1.2) })
$('#dRest').addEventListener('click', () => { closeSheets(); exitImm() })

// 时长刻度尺：5 ~ 120 分钟，拖着走，松手吸到整分钟
const ruler = $('#ruler'), rc = ruler.querySelector('canvas'), rx = rc.getContext('2d')
const rs = { v: 25, vel: 0, drag: null, anim: 0 }
const PPM = 9
function drawRuler() {
  const w = ruler.clientWidth, h = ruler.clientHeight
  if (rc.width !== w * DPR) { rc.width = w * DPR; rc.height = h * DPR }
  rx.setTransform(DPR, 0, 0, DPR, 0, 0); rx.clearRect(0, 0, w, h)
  const c = w / 2
  for (let m = 5; m <= 120; m++) {
    const x = c + (m - rs.v) * PPM; if (x < -10 || x > w + 10) continue
    const big = m % 5 === 0
    rx.fillStyle = big ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.32)'
    rx.fillRect(x - .6, big ? 14 : 19, 1.2, big ? 22 : 12)
    if (m % 15 === 0) { rx.font = '10px -apple-system,sans-serif'; rx.textAlign = 'center'; rx.fillStyle = 'rgba(255,255,255,.55)'; rx.fillText(String(m), x, 52) }
  }
  const mm = Math.round(rs.v)
  if ($('#tMin').textContent !== String(mm)) { $('#tMin').textContent = String(mm); if (rs.drag || rs.anim) vib(3) }
  $('#tEta').textContent = '预计 ' + hhmm(Date.now() + mm * 60000) + ' 结束'
}
function ruleTo(v) {
  cancelAnimationFrame(rs.anim)
  const step = () => {
    const d = v - rs.v; rs.v += d * .2
    if (Math.abs(d) < .01) { rs.v = v; rs.anim = 0; drawRuler(); return }
    drawRuler(); rs.anim = requestAnimationFrame(step)
  }
  rs.anim = requestAnimationFrame(step)
}
ruler.addEventListener('pointerdown', (e) => { cancelAnimationFrame(rs.anim); rs.anim = 0; rs.drag = { x: e.clientX, v: rs.v }; vt.pts = []; track(e.clientX, 0); try { ruler.setPointerCapture(e.pointerId) } catch (er) {} })
ruler.addEventListener('pointermove', (e) => { if (!rs.drag) return; track(e.clientX, 0); rs.v = clamp(rs.drag.v - (e.clientX - rs.drag.x) / PPM, 5, 120); drawRuler() })
const rUp = () => { if (!rs.drag) return; rs.drag = null; const [vx] = vel(); ruleTo(clamp(Math.round(rs.v - vx * 260 / PPM), 5, 120)) }
ruler.addEventListener('pointerup', rUp); ruler.addEventListener('pointercancel', rUp)
$('#bTime').addEventListener('click', () => { rs.v = st.sess ? Math.max(5, Math.round(st.sess.total / 60)) : TABS[st.tab].mins; openSheet('tsheet'); requestAnimationFrame(drawRuler) })
$('#tGo').addEventListener('click', () => { const m = Math.round(rs.v); closeSheets(); startSess(m * 60); audio.vol(.9, .8); toast('好，' + m + ' 分钟，咪陪你') })

// ---------------- 外层小屋 ----------------
window.addEventListener('message', (e) => {
  const d = e.data || {}
  if (d.fold === 'sleep') { view.sleep = true; if (audio.ctx) audio.ctx.suspend(); Object.keys(vids).forEach((k) => { try { vids[k].pause() } catch (er) {} }) }
  if (d.fold === 'wake') { view.sleep = false; if (audio.ctx && audio.on) audio.ctx.resume(); slots.forEach((x) => { if (x.el) try { x.el.play() } catch (er) {} }); post({ focus: st.mode }) }
})
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (audio.ctx && !st.sess) audio.ctx.suspend() } else if (audio.ctx && audio.on && !view.sleep) audio.ctx.resume() })
// 第一次手指碰到屏幕：打开声音（手机要求必须有一次点按）
window.addEventListener('pointerdown', () => {
  if (audio.ctx) return
  audio.init(); if (!audio.ctx) return
  const sc = curScene(); audio.play(sc.snd, st.mode === 'imm' ? .9 : .5)
  setTimeout(() => audio.prewarm([...new Set(SCENES.map((s) => s.snd))]), 1500)
}, true)

// ---------------- 开始 ----------------
function boot() {
  resize(); glInit()
  paintTabs(); buildFlow()
  st.flow.x = st.flow.to = clamp(st.idx[st.tab] || 0, 0, list.length - 1)
  lastNear = -1; layoutFlow(); clearTimeout(nearT)
  const sc = curScene()
  slots[0].sc = sc; fx.prep(0, sc)
  fillSlot(slots[0], sc).then(() => {
    $('#boot').classList.add('off'); st.sh.to = peekY()
    SCENES.forEach((s) => { const im = new Image(); im.src = s.thumb })
    setTimeout(() => listOf(st.tab).forEach((s) => loadImg(s.img)), 600)
  })
  paintAll(); paintStat()
  requestAnimationFrame(frame)
  post({ focus: 'browse' })
  if (Q.get('at') === 'imm') setTimeout(enterImm, 900)
}
window.addEventListener('resize', () => { resize(); paintTabs() })
window.__mi = { audio, st, view }
boot()
})()
