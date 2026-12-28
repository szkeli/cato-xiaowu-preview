/* 会动的小猫表情包。
   图是 CATO 生图那套流程出的 svg（cat/<名字>.svg，用 src/mk_sticker.py 整理过），一层一个 data-p：
   身体、头、五官、身体-2、道具、手、前景、发条……这里不重画猫，只按时间挪这些层（关键帧），所以哪一刻都能单独摆出来：
   页面里按屏幕刷新连续播，导出动图时按每秒 24 帧一帧一帧摆。
   用法：const s=await Sticker.make('drink',{outline:true}); host.appendChild(s.el); s.pose(秒, {n:3})
   outline：在深色底上给整只猫加一圈白边（贴纸的样子）。白边是底下垫的一份同样的图、全部描成白色粗线，不用滤镜。
   每张图怎么动写在 spec.js 里（Sticker.spec.<名字>）：喝水、举哑铃是专门写的，其余的用下面通用的 rig（按「一下一下」的节拍挪各层）。 */
(function () {
  const cache = {};
  const load = k => cache[k] || (cache[k] = fetch((window.STICKER_BASE || '') + 'cat/' + k + '.svg').then(r => r.text()));   // STICKER_BASE：别的文件夹里的页面（nfc/）也用这套图
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = x => x * x * (3 - 2 * x), frac = x => x - Math.floor(x);
  const spring = t => t <= 0 ? 0 : 1 - Math.exp(-7 * t) * Math.cos(13 * t);          // 0 → 冲过 1 → 回到 1
  const about = (x, y, s) => `translate(${x} ${y}) ${s} translate(${-x} ${-y})`;      // 绕着 (x,y) 做变换
  const thin = (e, a) => e.style.setProperty('--k', clamp(a, 0, 1).toFixed(3));        // 冒出来 / 缩回去的小东西：白边跟着一起变细，不然缩没了还剩一个白点
  // 一下一下的时间表 B=[[开始秒, 长度], …]：现在在第几下、这一下走到哪（0–1）、全部做完是几秒
  function sched(t, B) { const n = B.length, end = B[n - 1][0] + B[n - 1][1]; let last = -1;
    for (let k = 0; k < n; k++) { const [a, l] = B[k]; if (t >= a && t < a + l) return { k, p: (t - a) / l, on: true, n, end, tg: k + (t - a) / l }; if (t >= a + l) last = k }
    return { k: Math.max(0, last), p: 0, on: false, n, end, tg: last + 1 } }
  // 发条：做动作时一拧一拧地转（侧过去最窄到 0.45，不会转成一根竖线），停下来以后慢慢晃
  const keyTurn = (t, on) => on ? .45 + .55 * Math.abs(Math.cos(Math.PI * t / .32)) : .82 + .18 * Math.cos(t * 2.4);
  const css = document.createElement('style');
  css.textContent = '.stk{position:relative}.stk svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;display:block}' +
    '.stk svg.ol *{fill:#fff;stroke:#fff;stroke-width:calc(var(--ol,12px)*var(--k,1));stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}';
  document.head.appendChild(css);

  /* ---------- 喝水 ---------- */
  // 杯子在 (230.25, 396.41)，杯里的坐标：杯口 y=-75、杯底 y=75；水从 y=-37.5（七分半）喝到 y=22
  function drink(P, S) {
    const CX = 230.25, CY = 396.41, G = .46, T0 = .12, B = S.sips || [[.12, .46], [.58, .46], [1.04, .46]], A = S.sipAmp || B.map(() => 1);
    const hw = y => 68.8 + (y + 37.5) * (-9.6 / 106.7);                               // 杯里某个高度的半宽
    const cup = P['道具'].firstElementChild, K = cup.children, water = K[2], top = K[4];
    const rest = [...P['道具'].children].slice(1), bub = rest.filter(e => e.tagName === 'circle'), bars = rest.filter(e => e.tagName === 'rect').slice(1);
    const drops = [...P['前景'].children], base = drops.map(e => e.getAttribute('transform'));
    const bx = [34, 46, -30, -44], br = [6, 5, 4, 5];
    return (t, o) => {
      o = o || {}; let n, tg, k, p, on, tf;
      if (o.loop) { n = 1e9; tg = (t - T0) / G; k = Math.floor(tg); p = tg - k; on = t >= T0; tf = -1 }
      else { const q = sched(t, B); n = q.n; k = q.k; p = q.p; on = q.on; tg = q.tg; tf = t - q.end }      // 一口一口的时间不一样长（spec 里的 sips）
      const s = on ? Math.pow(Math.sin(Math.PI * clamp(p / .85, 0, 1)), 2) * (o.loop ? 1 : A[k]) : 0;        // 一口：低头吸、松开
      const prog = t < T0 ? 0 : o.loop ? 1 - Math.exp(-tg / 7) : tf >= 0 ? 1 : on ? (k + ease(clamp(p / .75, 0, 1))) / n : Math.min(1, tg / n);   // 喝掉了多少
      const up = spring(tf / 1), pop = tf > 0 ? Math.exp(-tf * 5) : 0;       // 喝完：抬头「哈——」
      // 头（连五官、发条）：吸的时候往下压一点、压扁一点；喝完抬起来往后仰一点
      const head = `translate(0 ${6 * s - 9 * up}) ` + about(240, 330, `rotate(${-4 * up}) scale(${1 + .025 * s - .012 * pop} ${1 - .035 * s + .02 * pop})`);
      P['头'].setAttribute('transform', head); P['五官'].setAttribute('transform', head);
      const kx = keyTurn(t, on), kb = P['发条'].__c || (P['发条'].__c = (b => [b.x + b.width / 2, b.y + b.height])(P['发条'].getBBox()));
      P['发条'].setAttribute('transform', head + ' ' + about(kb[0], kb[1], `scale(${kx} 1)`)); thin(P['发条'], kx);        // 发条跟着转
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
        e.setAttribute('cx', CX + bx[i] * (hw(y - CY) / 68.8) + Math.sin(q * 9 + i) * 3); e.setAttribute('cy', y); e.setAttribute('r', br[i] * (.6 + .5 * q)); thin(e, 0);
        e.setAttribute('opacity', (on || o.loop) && y0 - y1 > 14 ? Math.min(1, q * 6) * Math.min(1, (1 - q) * 5) : 0) });
      // 脸边的水珠：每喝一口甩出去一轮，喝完一起溅一下
      drops.forEach((e, i) => { const q = on ? frac(tg - i * .31) : clamp(tf / .5, 0, 1), d = 26 * q, a = on ? Math.sin(Math.PI * q) : (tf > 0 ? Math.sin(Math.PI * q) * 1.25 : 0);
        e.setAttribute('transform', base[i] + ` translate(0 ${d}) scale(${Math.max(.001, a)})`); thin(e, a) });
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
        e.setAttribute('transform', lean + ' ' + base[i] + ` translate(0 ${-20 * q}) scale(${Math.max(.001, a)})`); thin(e, a) });
    };
  }

  /* ---------- 通用的动法 ----------
     一个动作分成「一下一下」（一下 = beat 秒，做 n 下），每一下里有几条现成的曲线，各层按这些曲线的加权和去挪：
       a 蓄力（前半下鼓起来再落回去）  h 到位的那一瞬（一个尖峰，在一下的 64% 处）  s 一口气（慢慢起来再落回去）
       w / c 来回摆（正弦 / 余弦，一下一个来回；w2、w3 是一下两个、三个来回）  f 一下里从 0 走到 1 就停住（翻页用）
        u 全部做完以后弹一下（0 → 冲过 1 → 回到 1）  q 做完那一瞬的余震（1 → 0）  one 恒为 1
     spec.tracks 里一条一条写：
       on   动哪些东西：'头'（整层）、'道具>2'（道具层里第 3 件）、'前景>0,1'、'前景>*'（每一件）、'身体-2>0>1,3'（再往里一级）
       name 给这一条起个名字；in 跟着哪一条一起动（比如头跟着身体歪）
       at   绕着图上哪一点转 / 缩放（不写就是这件东西自己的中心）
       x y r sx sy   挪多少、转多少度、宽高各变多少，写成 {a:5,h:-3} 这样（曲线:幅度）
       fx   'pop' 一件件冒出来再消失（d 往哪飘、step 每件错开多少、rate 一下里冒几轮）；'flash' 跟着某条曲线亮一下（sig）；'tw' 一闪一闪；'show' 跟着进度出现（第 i 件在第 i 下以后一直在）
       ph   这一条比节拍晚多少（按一下的几分之几） */
  function rig(P, S) {
    const G = S.beat || .5, T0 = .12, tracks = [];
    const pick = sel => { const [layer, ...subs] = sel.split('>'); let cur = P[layer] ? [P[layer]] : [];                    // '身体-2>0>1,3'：一级一级往里挑
      for (const sub of subs) cur = [].concat(...cur.map(g => { const ch = [...g.children]; return sub === '*' ? ch : sub.split(',').map(i => ch[+i]).filter(Boolean) }));
      return cur };
    const def = [{ on: ['身体', '身体-2'], name: 'body', at: S.foot, sx: { s: .012 }, sy: { s: -.02, q: .02 } },
      { on: ['头', '五官'], name: 'head', in: 'body', y: { s: 3, u: -3 } }];
    const list = (S.tracks || def).slice();
    if (P['发条'] && !list.some(t => [].concat(t.on).includes('发条'))) list.push({ on: '发条', in: list.some(t => t.name === 'head') ? 'head' : null, key: 1 });
    for (const t of list) { const els = [].concat(...[].concat(t.on).map(pick)); if (!els.length) continue;
      tracks.push({ t, els, base: els.map(e => e.getAttribute('transform') || ''), c: els.map(e => { const b = e.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2, b.y + b.height] }) }) }
    const val = (d, g) => { if (!d) return 0; let x = 0; for (const k in d) x += d[k] * g[k]; return x };
    return (t, o) => {
      o = o || {}; const n = o.loop ? 1e9 : (o.n || S.n || 3), tf = t - (T0 + n * G), named = {};
      const sig = ph => { const tg = (t - T0) / G - (ph || 0), k = Math.floor(tg), p = tg - k, on = tg >= 0 && k < n;
        return { tg, on, a: on ? Math.sin(Math.PI * clamp(p / .5, 0, 1)) : 0, h: on ? Math.exp(-Math.pow((p - .64) / .11, 2)) : 0, s: on ? Math.pow(Math.sin(Math.PI * clamp(p / .85, 0, 1)), 2) : 0,
          w: on ? Math.sin(2 * Math.PI * p) : 0, c: on ? Math.cos(2 * Math.PI * p) : 1, w2: on ? Math.sin(4 * Math.PI * p) : 0, w3: on ? Math.sin(6 * Math.PI * p) : 0, f: on ? ease(clamp((p - .2) / .55, 0, 1)) : 0, u: spring(tf), q: tf > 0 ? Math.exp(-tf * 5) : 0, one: 1,
          k: tg < 0 ? 0 : k >= n ? n : k + ease(clamp(p / .7, 0, 1)) } };
      for (const T of tracks) { const d = T.t, g = sig(d.ph), par = d.in && named[d.in] ? named[d.in] + ' ' : '';
        const mv = `translate(${val(d.x, g)} ${val(d.y, g)})`, rs = `rotate(${val(d.r, g)}) scale(${1 + val(d.sx, g)} ${1 + val(d.sy, g)})`;
        if (d.name) named[d.name] = par + mv + (d.at ? ' ' + about(d.at[0], d.at[1], rs) : '');
        T.els.forEach((e, i) => { const c = T.c[i]; let tfm, op = null;
          if (d.key) tfm = par + T.base[i] + ' ' + about(c[0], c[2], `scale(${g.on ? Math.cos(t * 2 * Math.PI / (G * 2)) : 1} 1)`);          // 发条：绕着自己的竖轴转
          else if (d.fx === 'pop') { const q = g.on || o.loop ? frac(g.tg * (d.rate || 1) - i * (d.step == null ? .31 : d.step)) : clamp(tf / .5, 0, 1), dd = d.d || [0, 20],
            a = g.on || o.loop ? (d.env === 'flat' ? Math.min(1, q * 6) * Math.min(1, (1 - q) * 4) : Math.sin(Math.PI * q)) : (tf > 0 && d.burst !== 0 ? Math.sin(Math.PI * q) * 1.2 : 0);
            tfm = par + `translate(${dd[0] * q} ${dd[1] * q}) ` + T.base[i] + ' ' + about(c[0], c[1], `scale(${Math.max(.001, a * (d.amp || 1))})`); thin(e, a) }
          else if (d.fx === 'tw') { const a = .55 + .45 * Math.abs(Math.sin(Math.PI * (t / (G * 1.3) + i * .37)));
            tfm = par + T.base[i] + ' ' + about(c[0], c[1], `rotate(${18 * Math.sin(t * 3 + i)}) scale(${a})`); op = .5 + .5 * a; thin(e, .45) }
          else if (d.fx === 'show') { const a = clamp((g.k - i - (d.from || 0)) * 3, 0, 1); tfm = par + T.base[i] + ' ' + about(c[0], c[1], `scale(${.6 + .4 * spring(a * .5) })`); op = a; thin(e, a) }
          else { tfm = par + mv + ' ' + (d.at ? about(d.at[0], d.at[1], rs) + ' ' + T.base[i] : T.base[i] + ' ' + about(c[0], c[1], rs));
            if (d.fx === 'flash') { op = clamp(Math.max(g[d.sig || 'h'], tf > 0 ? Math.exp(-tf * 3) : 0) * 1.5, 0, 1); thin(e, op) } }
          e.setAttribute('transform', tfm); if (op != null) e.setAttribute('opacity', op) }) }
    };
  }


  /* ---------- 第 10 版：一段「演出来」的动作（关键帧） ----------
     第 9 版每张都是同一个节拍做三下（ABAB 来回），太像。这里每张图写一段自己的戏：先蓄力、做主要的动作（快慢不一样、中间会停一下）、
     最后有个收尾（满足地晃一下、弹一下），再进入很轻的呼吸。每条 track 是一串关键帧：
       k: [[秒, {x, y, r, sx, sy, o}, 缓动], …]   x y 挪多少、r 转几度、sx sy 宽高倍数（1 是原样）、o 透明度；没写的通道沿用上一帧
       缓动：io 慢-快-慢（默认）、o 先快后慢、i 先慢后快、back 冲过头再回来、el 弹几下、lin 匀速、step 跳过去
       on 动哪些东西（同第 9 版：'头'、'道具>2'、'身体-2>0>1,3'）；at 绕哪一点转 / 缩放（不写是自己的中心）；in 跟着哪一条（name）一起动
       each 同一条里的几件东西依次晚这么多秒（一个个冒出来）；ph 整条晚多少秒
       jit [[开始, 结束, 幅度, 每秒几下, 通道]] 抖（闹钟、用力时发抖）；idle {y, r, sy, hz} 做完以后的呼吸
     发条自动加：做动作时一拧一拧地转，做完慢慢晃。 */
  const EZ = { lin: x => x, io: x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, o: x => 1 - Math.pow(1 - x, 3), i: x => x * x * x,
    back: x => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) },
    el: x => x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -9 * x) * Math.sin((x * 10 - .75) * 2 * Math.PI / 3) + 1, step: x => x < 1 ? 0 : 1 };
  const REST = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };
  function norm(k) { const out = []; let cur = Object.assign({}, REST); if (!k || !k.length) return [{ t: 0, v: cur, e: 'io' }];
    if (k[0][0] > 0) out.push({ t: 0, v: Object.assign({}, cur), e: 'io' });
    for (const [t, v, e] of k) { cur = Object.assign({}, cur, v || {}); out.push({ t, v: cur, e: e || 'io' }) } return out }
  function samp(K, t) { if (t <= K[0].t) return K[0].v; const L = K[K.length - 1]; if (t >= L.t) return L.v;
    for (let i = 1; i < K.length; i++) if (t <= K[i].t) { const a = K[i - 1], b = K[i], q = (EZ[b.e] || EZ.io)((t - a.t) / Math.max(1e-6, b.t - a.t)), v = {};
      for (const c in REST) v[c] = a.v[c] + (b.v[c] - a.v[c]) * q; return v } return L.v }
  function act(P, S) {
    const D = S.dur || 2, tracks = [];
    const pick = sel => { const [layer, ...subs] = sel.split('>'); let cur = P[layer] ? [P[layer]] : [];
      for (const sub of subs) cur = [].concat(...cur.map(g => { const ch = [...g.children]; return sub === '*' ? ch : sub.split(',').map(i => ch[+i]).filter(Boolean) }));
      return cur };
    const list = (S.tracks || []).slice();
    if (P['发条'] && !list.some(t => [].concat(t.on).includes('发条'))) list.push({ on: '发条', in: list.some(t => t.name === 'head') ? 'head' : null, key: 1 });
    for (const t of list) { const els = [].concat(...[].concat(t.on).map(pick)); if (!els.length) continue;
      tracks.push({ t, K: norm(t.k), els, base: els.map(e => e.getAttribute('transform') || ''), c: els.map(e => { const b = e.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2, b.y + b.height] }),
        thin: !!(t.thin || (t.k || []).some(q => q[1] && (q[1].o != null || (q[1].sx != null && q[1].sx < .6) || (q[1].sy != null && q[1].sy < .6)))) }) }
    return (t, o) => {
      const named = {}, w = clamp((t - D) / .35, 0, 1);                                     // w：做完以后的呼吸慢慢加进来
      for (const T of tracks) { const d = T.t, par = d.in && named[d.in] ? named[d.in] + ' ' : '';
        T.els.forEach((e, i) => { const tt = t - (d.ph || 0) - (d.each || 0) * i, v = Object.assign({}, samp(T.K, tt));
          if (d.jit) for (const [a, b, amp, hz, ch] of d.jit) if (tt > a && tt < b) { const env = Math.sin(Math.PI * (tt - a) / (b - a)); v[ch || 'r'] += amp * env * Math.sin(2 * Math.PI * hz * (tt - a)) }
          if (d.idle && w > 0) { const I = d.idle, ph = 2 * Math.PI * (I.hz || .7) * (t - D) + (I.ph || 0), s1 = Math.sin(ph) * w;
            v.y += (I.y || 0) * s1; v.r += (I.r || 0) * s1; v.sy += (I.sy || 0) * s1; v.sx -= (I.sy || 0) * .5 * s1 }
          const mv = `translate(${v.x.toFixed(2)} ${v.y.toFixed(2)})`, rs = `rotate(${v.r.toFixed(2)}) scale(${Math.max(.001, v.sx).toFixed(4)} ${Math.max(.001, v.sy).toFixed(4)})`;
          if (i === 0 && d.name) named[d.name] = par + mv + (d.at ? ' ' + about(d.at[0], d.at[1], rs) : '');
          const c = T.c[i]; let tfm;
          if (d.key) { const kx = t < D ? keyTurn(t, true) : keyTurn(t, false); tfm = par + T.base[i] + ' ' + about(c[0], c[2], `scale(${kx.toFixed(3)} 1)`); thin(e, kx) }
          else tfm = par + mv + ' ' + (d.at ? about(d.at[0], d.at[1], rs) + ' ' + T.base[i] : T.base[i] + ' ' + about(c[0], c[1], rs));
          e.setAttribute('transform', tfm);
          if (T.thin) { e.setAttribute('opacity', clamp(v.o, 0, 1).toFixed(3)); thin(e, Math.min(v.o, v.sx, v.sy)) } }) }
    };
  }
  const KIND = { drink: { fn: drink, beat: .46 } };
  async function make(kind, opt) {
    opt = opt || {}; const S = Sticker.spec[kind] || {}, txt = await load(S.src || kind), el = document.createElement('div'); el.className = 'stk';
    const mk = () => new DOMParser().parseFromString(txt, 'image/svg+xml').documentElement, svgs = [];
    if (opt.outline) { const o = document.importNode(mk(), true); o.classList.add('ol'); el.appendChild(o); svgs.push(o) }
    const m = document.importNode(mk(), true); el.appendChild(m); svgs.push(m);
    const K = KIND[kind] || (S.tracks && S.tracks.some(t => t.k) ? { fn: act, beat: .5 } : { fn: rig, beat: S.beat || .5 });
    let poses = null; const me = { el, kind, beat: K.beat, t0: .12, n: S.n || 3, box: null, dur: S.dur || (S.sips ? (b => b[0] + b[1])(S.sips[S.sips.length - 1]) : .12 + (S.n || 3) * K.beat),
      pose(t, o) { if (!poses) init(); poses.forEach(f => f(t, o)) } };
    // 第一次摆之前：按这张图里猫和道具实际占的范围（boxes.js 里量好的），把画面对到它正中间（占 8 成），这样每张图浮在屏幕上一样大；顺便记下头顶、脚底、脚在哪
    const init = () => { const B = (Sticker.box || {})[S.src || kind] || [0, 0, 500, 500, 150, 350], [x0, y0, x1, y1, fa, fb] = B;
      const side = Math.max(x1 - x0, y1 - y0) / (S.fill || .8), vx = (x0 + x1) / 2 - side / 2, vy = (y0 + y1) / 2 - side / 2;
      svgs.forEach(s => s.setAttribute('viewBox', `${vx} ${vy} ${side} ${side}`));
      // 有的图是半身，身子画到画布底边就截断了（cut）：把画布外面裁掉；垫在底下的白边那一份多留一圈，截断的那条边也就有白边
      if (S.cut) { const pc = [-vy, vx + side - 500, vy + side - 500, -vx].map(v => (v / side * 100).toFixed(2) + '%');
        svgs.forEach(s => { const cp = s.classList.contains('ol') ? 'inset(' + pc.map(v => `calc(${v} - var(--ol,12px)*.5)`).join(' ') + ')' : 'inset(' + pc.join(' ') + ')'; s.style.clipPath = cp; s.style.webkitClipPath = cp }) }
      me.box = { top: (y0 - vy) / side, foot: (y1 - vy) / side, left: (x0 - vx) / side, right: (x1 - vx) / side, bx: ((fa + fb) / 2 - vx) / side, bw: (fb - fa) / side };
      poses = svgs.map(s => { const P = {}; s.querySelectorAll('[data-p]').forEach(e => P[e.dataset.p] = e); return K.fn(P, S) }) };
    return me;
  }
  window.Sticker = { make, load, spec: {}, box: {} };
})();
