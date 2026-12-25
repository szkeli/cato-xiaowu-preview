/* 会动的小猫表情包。
   图是 CATO 生图那套流程出的 svg（cat/drink.svg、cat/lift.svg，用 src/mk_sticker.py 整理过），一层一个 data-p：
   身体、头、五官、身体-2、道具、手、前景、发条。这里不重画猫，只按时间挪这些层（关键帧），所以哪一刻都能单独摆出来：
   页面里按屏幕刷新连续播，导出动图时按每秒 24 帧一帧一帧摆。
   用法：const s=await Sticker.make('drink',{outline:true}); host.appendChild(s.el); s.pose(秒, {loop:true})
   outline：在深色底上给整只猫加一圈白边（贴纸的样子）。白边是底下垫的一份同样的图、全部描成白色粗线，不用滤镜。 */
(function () {
  const cache = {};
  const load = k => cache[k] || (cache[k] = fetch('cat/' + k + '.svg').then(r => r.text()));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = x => x * x * (3 - 2 * x), frac = x => x - Math.floor(x);
  const spring = t => t <= 0 ? 0 : 1 - Math.exp(-7 * t) * Math.cos(13 * t);          // 0 → 冲过 1 → 回到 1
  const about = (x, y, s) => `translate(${x} ${y}) ${s} translate(${-x} ${-y})`;      // 绕着 (x,y) 做变换
  const css = document.createElement('style');
  css.textContent = '.stk{position:relative}.stk svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;display:block}' +
    '.stk svg.ol *{fill:#fff;stroke:#fff;stroke-width:var(--ol,12px);stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}';
  document.head.appendChild(css);

  /* ---------- 喝水 ---------- */
  // 杯子在 (230.25, 396.41)，杯里的坐标：杯口 y=-75、杯底 y=75；水从 y=-37.5（七分半）喝到 y=22
  function drink(P) {
    const CX = 230.25, CY = 396.41, G = .46, T0 = .12;
    const hw = y => 68.8 + (y + 37.5) * (-9.6 / 106.7);                               // 杯里某个高度的半宽
    const cup = P['道具'].firstElementChild, K = cup.children, water = K[2], top = K[4];
    const rest = [...P['道具'].children].slice(1), bub = rest.filter(e => e.tagName === 'circle'), bars = rest.filter(e => e.tagName === 'rect').slice(1);
    const drops = [...P['前景'].children], base = drops.map(e => e.getAttribute('transform'));
    const bx = [34, 46, -30, -44], br = [6, 5, 4, 5];
    return (t, o) => {
      o = o || {}; const n = o.loop ? 1e9 : (o.n || 3), tg = (t - T0) / G, k = Math.floor(tg), p = tg - k, on = t >= T0 && k < n;
      const s = on ? Math.pow(Math.sin(Math.PI * clamp(p / .85, 0, 1)), 2) : 0;        // 一口：低头吸、松开
      const prog = t < T0 ? 0 : o.loop ? 1 - Math.exp(-tg / 7) : k >= n ? 1 : (k + ease(clamp(p / .75, 0, 1))) / n;   // 喝掉了多少
      const tf = t - (T0 + n * G), up = spring(tf / 1), pop = tf > 0 ? Math.exp(-tf * 5) : 0;       // 喝完：抬头「哈——」
      // 头（连五官、发条）：吸的时候往下压一点、压扁一点；喝完抬起来往后仰一点
      const head = `translate(0 ${6 * s - 9 * up}) ` + about(240, 330, `rotate(${-4 * up}) scale(${1 + .025 * s - .012 * pop} ${1 - .035 * s + .02 * pop})`);
      P['头'].setAttribute('transform', head); P['五官'].setAttribute('transform', head);
      const kx = on ? Math.cos(t * 2 * Math.PI / .92) : 1, kb = P['发条'].__c || (P['发条'].__c = (b => [b.x + b.width / 2, b.y + b.height])(P['发条'].getBBox()));
      P['发条'].setAttribute('transform', head + ' ' + about(kb[0], kb[1], `scale(${kx} 1)`));                           // 发条跟着转
      const body = about(240, 480, `scale(${1 + .012 * s} ${1 + .02 * s + .015 * up})`);
      P['身体'].setAttribute('transform', body); P['身体-2'].setAttribute('transform', body);
      const hold = `translate(0 ${-2.5 * s + 7 * up}) ` + about(CX, CY + 60, `rotate(${2.2 * up})`);                    // 杯子和两只爪：吸的时候往上递一点，喝完放下
      P['道具'].setAttribute('transform', hold); P['手'].setAttribute('transform', hold);
      // 水位往下降
      const yl = -37.5 + 59.5 * prog, w = hw(yl);
      water.setAttribute('d', `M${-w} ${yl} L${w} ${yl} L59.2 69.2 L-59.2 69.2 Z`);
      top.setAttribute('cy', yl); top.setAttribute('rx', w); top.setAttribute('ry', 11.5 * w / 68.8);
      // 吸管里的蓝条往上走（水被吸上去）
      const off = on ? (t * 95) % 20 : 0;
      bars.forEach((e, i) => { const y = 270.12 + ((12 + i * 20 - off + 100) % 100); e.setAttribute('y', y); e.setAttribute('opacity', y > CY + yl - 4 ? 0 : 1) });
      // 气泡从杯底冒到水面
      bub.forEach((e, i) => { const q = frac(t / .8 + i * .27), y0 = CY + 60, y1 = CY + yl + 8, y = y0 + (y1 - y0) * q;
        e.setAttribute('cx', CX + bx[i] * (hw(y - CY) / 68.8) + Math.sin(q * 9 + i) * 3); e.setAttribute('cy', y); e.setAttribute('r', br[i] * (.6 + .5 * q));
        e.setAttribute('opacity', (on || o.loop) && y0 - y1 > 14 ? Math.min(1, q * 6) * Math.min(1, (1 - q) * 5) : 0) });
      // 脸边的水珠：每喝一口甩出去一轮，喝完一起溅一下
      drops.forEach((e, i) => { const q = on ? frac(tg - i * .31) : clamp(tf / .5, 0, 1), d = 26 * q, a = on ? Math.sin(Math.PI * q) : (tf > 0 ? Math.sin(Math.PI * q) * 1.25 : 0);
        e.setAttribute('transform', base[i] + ` translate(0 ${d}) scale(${Math.max(.001, a)})`) });
    };
  }

  /* ---------- 举哑铃 ---------- */
  // 整只猫绕着脚底一下一下地使劲（先往举哑铃那边沉下去蓄力，再猛地顶上去），举哑铃的爪、哑铃和旁边两道粉线再绕着肩膀多摆一点。
  // spec：pivot 肩膀、foot 脚底、dir 手在哪一边（1 右、-1 左）
  function lift(P, spec) {
    const G = .54, T0 = .12, [sx, sy] = spec.pivot, [fx, fy] = spec.foot, fg = P['前景'] ? [...P['前景'].children] : [];
    const lines = fg.filter(e => e.getAttribute('stroke')), drops = fg.filter(e => !e.getAttribute('stroke')), base = drops.map(e => e.getAttribute('transform') || '');
    return (t, o) => {
      o = o || {}; const n = o.loop ? 1e9 : (o.n || 3), tg = (t - T0) / G, k = Math.floor(tg), p = tg - k, on = t >= T0 && k < n;
      const down = on ? Math.sin(Math.PI * clamp(p / .5, 0, 1)) : 0, hit = on ? Math.exp(-Math.pow((p - .64) / .11, 2)) : 0;
      const tf = t - (T0 + n * G), up = spring(tf / 1), pop = tf > 0 ? Math.exp(-tf * 5) : 0, d = spec.dir;
      const lean = about(fx, fy, `rotate(${d * (5 * down - 3.5 * hit - 1.5 * up)}) scale(${1 + .03 * down - .02 * hit} ${1 - .05 * down + .04 * hit + .02 * pop})`);
      ['身体', '身体-2'].forEach(q => P[q] && P[q].setAttribute('transform', lean));
      const head = lean + ` translate(0 ${4 * down - 5 * hit - 3 * up})`;
      ['头', '五官'].forEach(q => P[q] && P[q].setAttribute('transform', head));
      if (P['发条']) { const kb = P['发条'].__c || (P['发条'].__c = (b => [b.x + b.width / 2, b.y + b.height])(P['发条'].getBBox()));
        P['发条'].setAttribute('transform', head + ' ' + about(kb[0], kb[1], `scale(${on ? Math.cos(t * 2 * Math.PI / 1.08) : 1} 1)`)) }
      const arm = lean + ' ' + about(sx, sy, `rotate(${d * (10 * down - 6 * hit - 3 * up)})`);
      ['手', '道具'].forEach(q => P[q] && P[q].setAttribute('transform', arm));
      const flash = Math.max(hit, tf > 0 ? Math.exp(-tf * 3) : 0);
      lines.forEach(e => { e.setAttribute('transform', arm + ` translate(${4 * flash * d} ${-7 * flash})`); e.setAttribute('opacity', clamp(flash * 1.5, 0, 1)) });
      drops.forEach((e, i) => { const q = on ? frac(tg - .6 - i * .22) : clamp(tf / .5, 0, 1), a = on ? Math.sin(Math.PI * q) : (tf > 0 ? Math.sin(Math.PI * q) * 1.2 : 0);
        e.setAttribute('transform', lean + ' ' + base[i] + ` translate(0 ${-20 * q}) scale(${Math.max(.001, a)})`) });
    };
  }

  const KIND = { drink: { fn: drink, gulp: .46, t0: .12 }, lift: { fn: lift, gulp: .54, t0: .12 } };
  async function make(kind, opt) {
    opt = opt || {}; const txt = await load(kind), el = document.createElement('div'); el.className = 'stk';
    const mk = () => new DOMParser().parseFromString(txt, 'image/svg+xml').documentElement, svgs = [];
    if (opt.outline) { const o = document.importNode(mk(), true); o.classList.add('ol'); el.appendChild(o); svgs.push(o) }
    const m = document.importNode(mk(), true); el.appendChild(m); svgs.push(m);
    let poses = null;
    const init = () => poses = svgs.map(s => { const P = {}; s.querySelectorAll('[data-p]').forEach(e => P[e.dataset.p] = e); return KIND[kind].fn(P, Sticker.spec[kind]) });
    return { el, kind, beat: KIND[kind].gulp, t0: KIND[kind].t0, pose(t, o) { if (!poses) init(); poses.forEach(f => f(t, o)) } };
  }
  window.Sticker = { make, load, spec: {} };
})();
