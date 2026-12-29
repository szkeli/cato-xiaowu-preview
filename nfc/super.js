/* 三个「超级画面」，叠在首页上（12-28 会议定的三个：习惯打卡 / 最近任务 / 去专注）。
   碰一下玩偶（NFC）和在软件里点快捷指令，放的是同一个画面，都在首页上放；专注放完过场就进专注页。

   怎么触发（和会议里沛杰说的一样，快捷指令 = 给咪发一句话）：
   · 习惯打卡：这句话踩到关键词就放。下面 KW 那张表就是「关键词 → 放哪张小猫」：前 5 类是主推的专门动图，
     后 3 类是已经做好的另外 3 张；踩到「打卡 / 习惯」但不在表里的，从通用的那几张（GEN）里随机放一张。
     咪照常收到消息、照常回话，画面只是多出来的一层。
   · 最近任务、去专注：两条固定的快捷指令（不能改、不发消息），直接放。
   外面的演示页（index.html）通过 window.__sx 来放：__sx.run('habit','习惯打卡：吃药') / run('next') / run('focus')。
   网址后面加 ?nfc=habit:习惯打卡：吃药 / ?nfc=next / ?nfc=focus：模拟「碰一下 → 打开首页 → 自己放」。 */
(function () {
  const Q = new URLSearchParams(location.search), INK = '#FF9CC4';
  const $ = (s, r) => (r || document).querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const an = (el, kf, o) => el.animate(kf, Object.assign({ fill: 'forwards' }, o)).finished.catch(() => {});
  const clear = (...els) => els.forEach(e => e && e.getAnimations().forEach(a => a.cancel()));
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cat = () => window.__cat || null;

  /* ---------- 关键词表：给开发对的就是这张 ---------- */
  const KW = [
    { kind: 'pill', cat: '吃药', name: '吃药', re: /吃药|服药|吃了药|药吃|吃维生素|吃钙片/, main: 1 },
    { kind: 'word', cat: '背单词', name: '背单词', re: /单词|背词|学英语|学外语|学日语/, main: 1 },
    { kind: 'drink', cat: '喝水', name: '喝水', re: /喝水|喝了水|喝完水|喝过水|喝了一杯/, main: 1 },
    { kind: 'lift', cat: '运动', name: '运动', re: /运动|健身|锻炼|跑步|跑完步|撸铁|瑜伽|跳绳|游泳|拉伸|练腿/, main: 1 },
    { kind: 'read', cat: '阅读', name: '阅读', re: /读书|阅读|看书|读完|读了/, main: 1 },
    { kind: 'write', cat: '学习', name: '学习', re: /学习|刷题|写作业|练字|日记|复盘|网课/ },
    { kind: 'paint', cat: '创作', name: '画画', re: /画画|画了|创作|练琴|写稿/ },
    { kind: 'sleep', cat: '早睡', name: '早睡', re: /早睡|睡觉了|要睡了|晚安/ },
  ];
  const GEN = ['life'];                                   // 通用的小猫（目标 10 张，现在只有「又完成一件」这一张）
  const TRIG = /打卡|习惯/, DONE = /打卡|习惯|了|完|好啦|搞定/;
  // 这些是在记提醒、问问题、说还没做：不放
  const NOT = /提醒|记得|叫我|明天|后天|下周|[0-9一二三四五六七八九十两]\s*点|几点|吗|？|\?|不想|懒得|要去|该去|准备|帮我|还没/;
  const tidy = t => String(t || '').replace(/[\u{1F31F}\u2B50\u2728]/gu, '').trim();
  let lastGen = '';
  function hit(text) {
    const t = tidy(text); if (!t || NOT.test(t)) return null;
    const kw = KW.find(k => k.re.test(t));
    if (!(kw ? DONE.test(t) : TRIG.test(t))) return null;
    // 大字写什么：「习惯打卡：护肤」「护肤打卡」写用户自己的名字；「小咪我喝水了」这种写这一类的名字；都没有就只有「打卡完成」
    let name = '';
    const m = t.match(/打卡\s*[：:·\- ]\s*(.{1,8})$/) || t.match(/^(.{1,8}?)(?:习惯)?打卡(?:完成|成功)?[了啦]?[！!。~～]*$/);
    if (m) name = m[1].replace(/^(小咪|咪)?[，,、 ]*(我)?(今天)?(的)?/, '').replace(/(完成|做完|好)?[了啦]$/, '').replace(/习惯$/, '').trim();
    if (!name && kw) name = kw.name;
    let kind = kw ? kw.kind : GEN[Math.floor(Math.random() * GEN.length)];
    if (!kw && GEN.length > 1) while (kind === lastGen) kind = GEN[Math.floor(Math.random() * GEN.length)];
    if (!kw) lastGen = kind;
    return { kind, name, top: (kw ? kw.cat : '习惯') + '打卡', special: !!kw, text: t };
  }

  /* ---------- 声音（WebAudio 现合成，和 stamp/ 第 10 版同一套） ---------- */
  let AC = null;
  function wake() { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = AC || new C(); if (AC.state === 'suspended') AC.resume() } catch (e) {} }
  function noise(t, dur, type, f, q, vol, atk) { const n = Math.ceil(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); g.connect(AC.destination);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + (atk || .002)); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.start(t); s.stop(t + dur + .02) }
  function tone(t, f0, f1, dur, vol, type) { const o = AC.createOscillator(), g = AC.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + .02) }
  const T = dt => AC.currentTime + .005 + (dt || 0), rnd = (a, b) => a + Math.random() * (b - a);
  const SND = {
    pop(dt) { const t = T(dt); tone(t, 300, 760, .1, .3); noise(t, .03, 'bandpass', 1800, 1, .1) },
    sip(dt) { const t = T(dt); noise(t, .5, 'bandpass', 700, 1.4, .16, .12); for (let i = 0; i < 7; i++) { const f = rnd(380, 720); tone(t + .06 + i * .065 + rnd(0, .02), f, f * 1.6, .04, .16) } },
    gulp(dt, k) { const t = T(dt), m = [1, 1.12, .94][k % 3]; tone(t, 170 * m, 92 * m, .1, .55); tone(t + .055, 250 * m, 590 * m, .09, .36); noise(t, .07, 'lowpass', 500, .8, .12, .02) },
    haa(dt) { noise(T(dt), .34, 'bandpass', 1500, .6, .24, .06) },
    scrib(dt, k) { const t = T(dt), n = k ? 10 : 7, L = k ? .5 : .7; for (let i = 0; i < n; i++) { const a = t + L * i / n + rnd(0, .03); noise(a, rnd(.035, .07), 'bandpass', rnd(2800, 4300), 2, rnd(.28, .48), .006) } },
    tick(dt) { const t = T(dt); noise(t, .14, 'highpass', 2400, .7, .34, .03); tone(t + .06, 1700, 2700, .07, .12, 'triangle') },
    say(dt, k) { const t = T(dt), m = k ? 1.14 : 1; tone(t, 560 * m, 880 * m, .08, .17, 'triangle'); tone(t + .07, 880 * m, 600 * m, .15, .14, 'triangle') },
    flick(dt, k) { const t = T(dt); noise(t, .05, 'highpass', 3400 + k * 500, .8, .32); tone(t + .01, 1300 + k * 150, 700, .035, .1) },
    yay(dt, k) { const t = T(dt), m = k ? 1.19 : 1; tone(t, 660 * m, 990 * m, .09, .16, 'triangle'); tone(t + .08, 990 * m, 1320 * m, .12, .15, 'triangle') },
    page(dt, k) { const t = T(dt); if (k) { noise(t, .08, 'highpass', 3000, .7, .3, .02); noise(t + .07, .025, 'bandpass', 1700, 1.2, .2) } else { noise(t, .22, 'highpass', 2400, .6, .28, .09); noise(t + .2, .035, 'bandpass', 1400, 1.2, .24) } },
    chime(dt, k) { const t = T(dt), f = k ? [784, 987.8, 1174.7] : [1046.5, 1318.5]; f.forEach((x, i) => tone(t + i * .08, x, x, .5, .13)) },
    stroke(dt) { noise(T(dt), .48, 'bandpass', 950, .6, .36, .16) },
    dab(dt, k) { const t = T(dt); noise(t, .05, 'lowpass', 900, .8, .3); tone(t, 330 - k * 35, 190 - k * 20, .06, .3) },
    whoosh(dt) { noise(T(dt) + .03, .26, 'bandpass', 520, .7, .24, .16) },
    clink(dt, k) { const h = T(dt), m = [1, 1.06, 1.13][k % 3]; tone(h, 140, 74, .12, .5); tone(h, 2093 * m, 2080 * m, .16, .14, 'triangle'); noise(h, .02, 'bandpass', 4200, 1.2, .16) },
    strain(dt) { const t = T(dt); tone(t, 196, 182, .34, .12, 'triangle'); noise(t, .34, 'lowpass', 400, .7, .08, .08) },
    rattle(dt) { const t = T(dt); for (let i = 0; i < 5; i++) noise(t + i * .045 + rnd(0, .012), .016, 'bandpass', rnd(4600, 5800), 2, .42) },
    plop(dt) { const t = T(dt); tone(t, 380, 920, .07, .3); noise(t, .025, 'bandpass', 2000, 1, .1) },
    breath(dt, k) { noise(T(dt), k ? .75 : .95, 'lowpass', k ? 520 : 640, .7, .2, k ? .3 : .45) },
    rustle(dt) { const t = T(dt); noise(t, .16, 'bandpass', 1500, .7, .18, .04); noise(t + .13, .12, 'bandpass', 1200, .7, .14, .03) },
    twinkle(dt) { const t = T(dt); [2349, 2960, 3520].forEach((f, i) => tone(t + i * .08, f, f, .3, .06)) },
    boing(dt) { const t = T(dt); tone(t, 220, 540, .16, .26, 'triangle'); tone(t + .14, 540, 320, .12, .14, 'triangle') },
    jingle(dt) { const t = T(dt); [1568, 2093, 2637].forEach((f, i) => tone(t + i * .06, f, f, .28, .14, 'triangle')) },
    stamp(dt) { const t = T(dt); tone(t, 170, 58, .18, .8); noise(t, .05, 'lowpass', 900, .8, .55); noise(t, .012, 'highpass', 3500, .8, .25); tone(t + .004, 780, 380, .04, .1, 'triangle') },
    ding(dt) { const t = T(dt); tone(t, 1318.5, 1318, .55, .2); tone(t + .1, 1975.5, 1975, .7, .17); tone(t + .1, 3951, 3950, .3, .04) },
    // 这一版新加的
    open(dt) { const t = T(dt); noise(t, .22, 'bandpass', 1100, .7, .16, .1); tone(t + .05, 392, 587, .14, .14, 'triangle') },                      // 黑幕暗下来「唰」
    tok(dt, k) { const t = T(dt), f = [523.3, 659.3, 784][k % 3]; tone(t, f * .5, f, .06, .36, 'triangle'); tone(t + .045, f, f, .34, .2); noise(t, .03, 'bandpass', 2100, 1, .16) },   // 卡片「噔」，一张比一张高
    put(dt) { const t = T(dt); noise(t, .16, 'bandpass', 1300, .8, .16, .05); tone(t + .12, 660, 440, .1, .12, 'triangle') },                   // 收回去
    dim(dt) { const t = T(dt); tone(t, 196, 98, .6, .26); noise(t, .6, 'lowpass', 320, .7, .16, .25) },                                         // 灯暗下来
    roll(dt, k) { const t = T(dt); noise(t, .016, 'bandpass', 3000 + k * 160, 2, .2); tone(t, 880 + k * 60, 860 + k * 60, .03, .05, 'triangle') },   // 数字滚上去的「嗒」
    bell(dt) { const t = T(dt); [659.3, 987.8].forEach((f, i) => { tone(t + i * .2, f, f, 1.1, .17); tone(t + i * .2, f * 2, f * 2, .5, .04) }) } };   // 「叮——咚」开始
  const snd = (n, dt, k) => { try { if (AC && !API.opt.mute && SND[n]) SND[n](dt, k || 0) } catch (e) {} };
  const vib = v => { try { navigator.vibrate && navigator.vibrate(v) } catch (e) {} };
  const BUZZ = { gulp: 14, clink: 18, flick: 8, dab: 8, tick: 12, plop: 10, boing: 12, yay: 6, scrib: 6, page: 6, rattle: 8 };

  /* ---------- 这一层的结构 ---------- */
  const root = document.createElement('div'); root.className = 'sx'; root.id = 'sx';
  root.innerHTML = `<div class="sx-bg"></div><div class="sx-wd">
   <div id="sxGrp"><div id="sxTop" class="sx-k"></div><div id="sxHero"><i class="glow"></i><i class="sh"></i><div id="sxCat"></div></div><div id="sxNm"></div><div id="sxDn"></div>
    <div id="sxStp"><svg viewBox="0 0 100 132" aria-hidden="true"><defs>
     <linearGradient id="sxw1" x1="0" x2="1"><stop offset="0" stop-color="#B57749"/><stop offset=".45" stop-color="#E2AE7C"/><stop offset="1" stop-color="#9C6238"/></linearGradient>
     <linearGradient id="sxw2" x1="0" x2="1"><stop offset="0" stop-color="#7A4A2A"/><stop offset=".4" stop-color="#A86C40"/><stop offset="1" stop-color="#6A3E22"/></linearGradient>
     <radialGradient id="sxkn" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#F1C595"/><stop offset=".55" stop-color="#C68752"/><stop offset="1" stop-color="#8E5530"/></radialGradient></defs>
     <circle cx="50" cy="22" r="19" fill="url(#sxkn)"/><ellipse cx="43" cy="14" rx="7" ry="4" fill="#fff" opacity=".28" transform="rotate(-25 43 14)"/>
     <path d="M41 38 Q50 44 59 38 L61 66 H39Z" fill="url(#sxw1)"/><rect x="12" y="64" width="76" height="40" rx="9" fill="url(#sxw2)"/><rect x="16" y="68" width="68" height="5" rx="2.5" fill="#fff" opacity=".16"/>
     <path d="M24 82 Q50 78 76 84" stroke="#4E2C16" stroke-width="1.4" fill="none" opacity=".35"/><rect x="16" y="103" width="68" height="11" rx="3" fill="#F48DB8"/><rect x="16" y="103" width="68" height="3" rx="1.5" fill="#C9608D" opacity=".6"/></svg></div></div>
   <div id="sxFx"></div>
   <div class="nx" id="sxNx"><div class="nx-in"><div class="nx-h"><div class="sx-k"></div><div class="nx-t"></div></div><div class="nx-e"></div>
    <div class="nx-l"><div class="nx-cat"></div><div class="nx-w">咪翻一下本子<i></i><i></i><i></i></div></div><button type="button" class="nx-ok"><i></i><span>知道啦</span></button></div></div>
   <div class="n2" id="sxN2"><div class="n2-bg"></div><div class="n2-gl"></div><div class="n2-cam"><div class="n2-in"><div class="sx-k">最近任务</div>
    <div class="n2-sw"><div class="n2-sh"></div><div class="n2-tp"><div class="n2-tb"><svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="12.8" rx="4.2" ry="3.3"></ellipse><circle cx="4.7" cy="8.6" r="1.7"></circle><circle cx="8" cy="5.7" r="1.8"></circle><circle cx="12" cy="5.7" r="1.8"></circle><circle cx="15.3" cy="8.6" r="1.7"></circle></svg><span></span></div></div><div class="n2-ch"></div></div><div class="n2-ht"><span>点一下收起</span><u><i></i></u></div></div></div></div>
   <div class="n2 r3 n4" id="sxN4"><div class="n4-dim"></div>
    <div class="n4-cam"><div class="n4-sw"><div class="n2-sh"></div><div class="n2-ch"></div></div></div><div class="n2-ht"><span>点一下收起</span><u><i></i></u></div></div>
   <div class="n2 r3 n5" id="sxN5"><div class="n5-dof"></div><div class="n5-dim"></div><div class="n5-cam"><div class="n5-in">
    <div class="n2-sw"><div class="n2-sh"></div><div class="n2-tp"><div class="n2-tb"><svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="12.8" rx="4.2" ry="3.3"></ellipse><circle cx="4.7" cy="8.6" r="1.7"></circle><circle cx="8" cy="5.7" r="1.8"></circle><circle cx="12" cy="5.7" r="1.8"></circle><circle cx="15.3" cy="8.6" r="1.7"></circle></svg><span></span></div></div><div class="n2-ch"></div></div></div></div><div class="n2-ht"><span>点一下收起</span><u><i></i></u></div></div>
   <div class="fz" id="sxFz"><div class="fz-bk"></div><div class="fz-in"><div class="fz-h"><div class="sx-k">去专注</div><div class="fz-t">开始专注喽</div></div>
    <div class="fz-r"><svg viewBox="0 0 250 250"><circle class="a" cx="125" cy="125" r="118"/><circle class="b" cx="125" cy="125" r="118" stroke-dasharray="741.4" stroke-dashoffset="741.4"/></svg><svg class="p" viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="12.8" rx="4.2" ry="3.3"></ellipse><circle cx="4.7" cy="8.6" r="1.7"></circle><circle cx="8" cy="5.7" r="1.8"></circle><circle cx="12" cy="5.7" r="1.8"></circle><circle cx="15.3" cy="8.6" r="1.7"></circle></svg></div>
    <div class="fz-s">小咪陪着你</div></div><div class="fz-n"><span>25:00</span></div></div></div>`;
  const mask = $('.sx-bg', root), world = $('.sx-wd', root), grp = $('#sxGrp', root), hero = $('#sxHero', root), hcat = $('#sxCat', root), top_ = $('#sxTop', root), nm = $('#sxNm', root), dn = $('#sxDn', root), stp = $('#sxStp', root), fx = $('#sxFx', root);
  const nx = $('#sxNx', root), fz = $('#sxFz', root), n2 = $('#sxN2', root), n4 = $('#sxN4', root), n5 = $('#sxN5', root);
  let W = 390, H = 848, CS, HX, HY, TY, NY, NF, DY, DW, DH, SW, busy = false;
  function size() { W = innerWidth; H = innerHeight; CS = Math.round(Math.min(W * .62, H * .34, 300)); NF = Math.round(Math.min(CS * .24, (W - 48) / 4.4, 64));
    const tot = 26 + CS * .98 + NF * 1.25 + NF * 1.7, y0 = Math.round(H * .47 - tot / 2);
    TY = y0; HX = W / 2; HY = Math.round(y0 + 26 + CS * .47); NY = Math.round(HY + CS * .5 + 4); DY = Math.round(NY + NF * 1.25 + NF * .85); DW = Math.round(NF * 5.6); DH = Math.round(NF * 1.55); SW = Math.round(Math.max(58, CS * .3));
    top_.style.top = TY + 'px'; hero.style.left = HX + 'px'; hero.style.top = HY + 'px'; nm.style.top = NY + 'px';
    Object.assign(dn.style, { left: HX - DW / 2 + 'px', top: DY - DH / 2 + 'px', width: DW + 'px', height: DH + 'px' });
    Object.assign(stp.style, { left: HX + DW * .3 - SW / 2 + 'px', top: DY - SW * 1.14 + 'px', width: SW + 'px', height: SW * 1.32 + 'px' });
    grp.style.transformOrigin = HX + 'px ' + HY + 'px';
    const s = Math.min(1, W / 390, (H - 36) / 640); nx.style.setProperty('--s', s.toFixed(3)); nx.style.paddingTop = Math.round(Math.max(18, (H - 600 * s) * .46)) + 'px';
    fitN2(); fz.style.setProperty('--s', Math.min(1, W / 390, (H - 36) / 560).toFixed(3)) }
  // 最近任务第 2 版：整串便签有多长（n2Tot），就按多长来缩放、定上边距；字多的时候整串变长，自动缩一点保证放得下
  let n2Tot = 362; function fitN2() { const full = n2Tot + 140, s2 = Math.min(1.06, W / 390, (H - 30) / (full + 38)); n2.style.setProperty('--s', s2.toFixed(3)); $('.n2-cam', n2).style.paddingTop = Math.round(Math.max(16, (H - full * s2) * .46)) + 'px' }
  function inkPrint() { const w = 560, h = 155, R = (a, b) => a + Math.random() * (b - a); let dots = '';
    for (let i = 0; i < 340; i++) dots += `<circle cx="${R(0, w).toFixed(1)}" cy="${R(0, h).toFixed(1)}" r="${R(.5, 2.2).toFixed(2)}" opacity="${R(.5, 1).toFixed(2)}"/>`;
    for (let i = 0; i < 10; i++) dots += `<ellipse cx="${R(0, w).toFixed(1)}" cy="${R(0, h).toFixed(1)}" rx="${R(8, 26).toFixed(1)}" ry="${R(3, 7).toFixed(1)}" opacity=".22"/>`;
    dn.innerHTML = `<svg viewBox="0 0 ${w} ${h}"><defs><mask id="sxim" maskUnits="userSpaceOnUse" x="-10" y="-10" width="${w + 20}" height="${h + 20}"><rect x="-10" y="-10" width="${w + 20}" height="${h + 20}" fill="#fff"/><g fill="#000">${dots}</g></mask></defs>
 <g mask="url(#sxim)" fill="${INK}" transform="rotate(-3 ${w / 2} ${h / 2})"><rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="22" fill="none" stroke="${INK}" stroke-width="7"/><rect x="20" y="20" width="${w - 40}" height="${h - 40}" rx="14" fill="none" stroke="${INK}" stroke-width="2.2"/>
 <text x="${w / 2}" y="${h / 2 + 33}" text-anchor="middle" font-size="94" font-weight="800" letter-spacing="10" font-family='"SF Pro Rounded","PingFang SC",-apple-system,sans-serif'>打卡完成</text></g></svg>` }

  /* ---------- 小猫 ---------- */
  const SC = {}; const getS = k => SC[k] || (SC[k] = Sticker.make(k, { outline: true }));
  let raf = 0; function runS(s, c0) { cancelAnimationFrame(raf); const f = () => { s.pose(Math.max(0, (performance.now() - c0) / 1000), {}); raf = requestAnimationFrame(f) }; f() }
  const box = (e, x, y, w, h) => Object.assign(e.style, { left: x - w / 2 + 'px', top: y - h / 2 + 'px', width: w + 'px', height: h + 'px' });
  function place(B) { const fy = (B.foot - .5) * CS, x = (B.bx - .5) * CS; Object.assign(hcat.style, { width: CS + 'px', height: CS + 'px', left: -CS / 2 + 'px', top: -CS / 2 + 'px' });
    box($('.glow', hero), 0, 0, CS * 1.6, CS * 1.6); box($('.sh', hero), x, fy, CS * Math.max(.34, Math.min(.7, B.bw * 1.15)), CS * .07) }
  let pk = 0; function word(txt, B) { const p = [[-.42, -.04, -10], [.42, -.06, 9]][pk++ % 2], sz = CS * .24, e = document.createElement('div'); e.className = 'wd';
    const L = [...txt].reduce((a, c) => a + (c === ' ' ? .3 : c.charCodeAt(0) > 255 ? 1 : .6), 0), fs = Math.round(Math.min(60, 104 / Math.max(1, L)));
    box(e, p[0] * CS, (B.top - .5 + p[1]) * CS, sz, sz);
    e.innerHTML = `<svg viewBox="0 0 100 100"><text x="50" y="72" text-anchor="middle" font-size="${fs}" font-weight="800" font-family='"SF Pro Rounded","PingFang SC",-apple-system,sans-serif' fill="#FF7FB2" stroke="#fff" stroke-width="${Math.round(fs * .2)}" stroke-linejoin="round" paint-order="stroke">${txt}</text></svg>`;
    hero.appendChild(e); const r = `rotate(${p[2]}deg)`;
    e.animate([{ opacity: 0, transform: `${r} scale(.3)` }, { opacity: 1, transform: `translateY(-6px) ${r} scale(1.14)`, offset: .28 }, { opacity: 1, transform: `translateY(-12px) ${r} scale(1)`, offset: .75 }, { opacity: 0, transform: `translateY(-22px) ${r} scale(.96)` }], { duration: 760, easing: 'ease-out' }).onfinish = () => e.remove() }
  function dot(css) { const i = document.createElement('i'); i.style.cssText = css; fx.appendChild(i); return i }
  function burst(cx, cy, RX, RY, n) { for (let k = 0; k < n; k++) { const a = Math.PI * 2 * (k + Math.random() * .6) / n, s = 3 + Math.random() * 5, d0 = .92 + Math.random() * .08, d1 = 1.12 + Math.random() * .3;
    const p = dot(`left:${cx}px;top:${cy}px;width:${s}px;height:${s}px;margin:${-s / 2}px 0 0 ${-s / 2}px;background:${k % 3 ? '#fff' : INK};opacity:0`);
    p.animate([{ transform: `translate(${Math.cos(a) * RX * d0}px,${Math.sin(a) * RY * d0}px) scale(1)`, opacity: .95 }, { transform: `translate(${Math.cos(a) * RX * d1}px,${Math.sin(a) * RY * d1}px) scale(.3)`, opacity: 0 }], { duration: 420 + Math.random() * 260, easing: 'cubic-bezier(.15,.8,.3,1)' }).onfinish = () => p.remove() } }
  // 导航栏上「日程」那个图标在哪：打卡完、看完任务，东西都收回它那里
  function bookAt() { const b = document.querySelectorAll('.h2-nav .h2-ni')[1], r = b && b.getBoundingClientRect(); return r && r.width ? { el: b, x: r.left + r.width / 2, y: r.top + r.height / 2 } : { el: null, x: W * .27, y: H - 72 } }
  const hop = el => el && el.animate([{ transform: 'none' }, { transform: 'translateY(-7px) scale(1.16)', offset: .35 }, { transform: 'translateY(1px) scale(.96)', offset: .7 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });

  function begin(name) { busy = true; API.now = name; size(); wake(); root.classList.add('on'); clear(mask, world); return performance.now() }
  function end(name, T0) { cancelAnimationFrame(raf); root.classList.remove('on'); nx.classList.remove('on'); n2.classList.remove('on'); fz.classList.remove('on'); clear(mask, world); mask.style.opacity = 0; busy = false; API.now = '';
    API.last = { name, ms: Math.round(performance.now() - T0) }; API.done[name] = (API.done[name] || 0) + 1 }

  /* ---------- ① 习惯打卡（4.5 秒左右，按一张总时间表走） ---------- */
  async function playHabit(h) { if (busy) return; const T0 = begin('habit'), at = ms => wait(Math.max(0, ms - (performance.now() - T0)));
    const s = await getS(h.kind), K = Sticker.spec[h.kind] || {}, D = Math.round(s.dur * 1000), CLK = 450, IMP = CLK + D + 60;
    hcat.replaceChildren(s.el); s.pose(0, {}); const B = s.box; place(B); hero.querySelectorAll('.wd').forEach(e => e.remove()); pk = 0;
    top_.textContent = h.top; nm.textContent = h.name; nm.style.fontSize = Math.min(NF, Math.floor((W - 48) / Math.max(1, [...h.name].length) / 1.08)) + 'px';
    clear(grp, hero, top_, nm, dn, stp); dn.style.opacity = 0; stp.style.opacity = 0;
    const up = h.name ? 0 : Math.round(NF * 1.15), PY = DY - up; dn.style.top = PY - DH / 2 + 'px'; stp.style.top = PY - SW * 1.14 + 'px';   // 没有习惯名（只说了「打卡」）：「打卡完成」往上挪到名字的位置
    // ① 黑幕暗下来，小猫「啵」地蹦到中间，上面的小字和下面的名字跟着出来
    an(mask, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' }); vib(8); grp.style.opacity = 1;
    hero.style.opacity = 0; top_.style.opacity = 0; nm.style.opacity = 0;
    await at(170); snd('pop');
    an(hero, [{ opacity: 0, transform: 'translateY(46px) scale(.45)' }, { opacity: 1, transform: 'translateY(-8px) scale(1.06)', offset: .62, easing: 'ease-out' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.3,1)' });
    an(top_, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 90, easing: 'ease-out' });
    an(nm, [{ opacity: 0, transform: 'translateY(12px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 200, easing: 'cubic-bezier(.2,.8,.3,1)' });
    // ② 小猫演它那一段
    await at(CLK); runS(s, performance.now());
    (K.cues || []).forEach(([t, n, k]) => { snd(n, t, k); if (BUZZ[n]) setTimeout(() => vib(BUZZ[n]), t * 1000) });
    (K.pops || []).forEach(([t, w]) => setTimeout(() => { if (busy) word(w, B) }, t * 1000));
    // ③ 小木章落下来，「咚」地盖下去，盖出来的就是「打卡完成」
    await at(IMP - 460); stp.style.opacity = 1;
    an(stp, [{ transform: `translate(${W * .55}px,${-H * .08}px) rotate(34deg) scale(1.3)` }, { transform: 'translate(14px,-34px) rotate(10deg) scale(1.1)', offset: .6, easing: 'ease-out' }, { transform: 'translate(10px,-44px) rotate(8deg) scale(1.13)', offset: .82, easing: 'ease-in' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.4,0,.6,1)' });
    await at(IMP); snd('stamp'); vib([22, 30, 12]); API.hitMs = Math.round(performance.now() - T0);
    dn.style.opacity = 1;
    an(dn, [{ transform: 'scale(1.12)', clipPath: 'circle(9% at 80% 50%)' }, { transform: 'scale(.97)', clipPath: 'circle(110% at 80% 50%)', offset: .5 }, { transform: 'none', clipPath: 'circle(110% at 80% 50%)' }], { duration: 320, easing: 'ease-out' });
    an(stp, [{ transform: 'none' }, { transform: 'scale(1.06,.88)', offset: .35 }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    an(world, [{ transform: 'none' }, { transform: 'translate(0,6px)' }, { transform: 'translate(0,-3px)' }, { transform: 'translate(0,1.5px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    burst(HX, PY, DW * .55, DH * .75, 18);
    const ring = dot(`left:${HX}px;top:${PY}px;width:${DW}px;height:${DH * 1.2}px;margin:${-DH * .6}px 0 0 ${-DW / 2}px;border-radius:30px;border:2.5px solid ${INK};opacity:0`);
    ring.animate([{ transform: 'scale(.9)', opacity: .7 }, { transform: 'scale(1.18)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => ring.remove();
    snd('ding', .17);
    await at(IMP + 210); an(stp, [{ transform: 'none', opacity: 1 }, { transform: 'translate(18px,-26px) rotate(12deg) scale(1.08)', opacity: 1, offset: .35, easing: 'ease-out' }, { transform: `translate(${W * .55}px,${-H * .06}px) rotate(34deg) scale(1.3)`, opacity: 0 }], { duration: 420, easing: 'ease-in' });
    // ④ 停一下让人看清，然后整组缩回导航栏的「日程」里（记上了），黑幕散开，回到首页
    await at(IMP + 1150); const bk = bookAt(), x = bk.x - HX, y = bk.y - HY;
    an(mask, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'ease-in-out' }); setTimeout(() => hop(bk.el), 400);
    await an(grp, [{ transform: 'none', opacity: 1 }, { transform: `translate(${x * .5}px,${y * .35 - 20}px) scale(.45)`, opacity: 1, offset: .5 }, { transform: `translate(${x}px,${y}px) scale(.04)`, opacity: 0 }], { duration: 500, easing: 'cubic-bezier(.5,0,.3,1)' });
    clear(grp, hero, top_, nm, dn, stp); grp.style.opacity = 0; dn.style.opacity = 0; stp.style.opacity = 0; end('habit', T0) }

  /* ---------- ② 最近任务 ---------- */
  // 演示里的「今天」是首页示范数据的 23 号。state：auto = 下午 14:20（今天还有好几件）；few = 晚上 21:40（今天只剩 1 件，后面接明天的）；
  // done = 夜里 23:10（今天的都做完了，放明天的）；none = 后面几天都没有安排；real = 按手机现在的时间
  const NOWS = { auto: '14:20', few: '21:40', done: '23:10', busy: '14:20' }, DAYN = ['今天', '明天', '后天'];
  // busy = 一组「事情比较复杂」的示范日程：名字很长、带备注、有每天重复的、后面还排着好几件。用的都是日程里本来就有的内容（名字、备注、重复、目标）
  const BUSY = { 23: [
    { t: '14:30', n: '和沛杰对一下 NFC 三个超级画面的方案，定这周先发哪几个', memo: '带上下午的会议纪要，先讲习惯打卡，再讲最近任务' },
    { t: '15:00', n: '把详情页长图第 9 版和 9 张主图一起发给设计师', memo: '文案还在等运营核对，先发图' },
    { t: '19:30', n: '夜跑 5 公里，跑完拉伸 10 分钟再去洗澡', memo: '跑鞋在门口鞋柜第二层，记得带水', rep: 1 },
    { t: '20:30', n: '睡前阅读', rep: 1 }, { t: '21:00', n: '读 20 页', kind: 'goal' }, { t: '21:30', n: '交周报' }, { t: '22:30', n: '泡脚' }] };
  function pickNext(state) { const c = cat(), D = c && c.D ? c.D() : { days: {} }, T = 23;
    const d0 = new Date(), now = state === 'real' ? String(d0.getHours()).padStart(2, '0') + ':' + String(d0.getMinutes()).padStart(2, '0') : NOWS[state] || NOWS.auto, list = [];
    const src = state === 'busy' ? BUSY : D.days, ok = (x, d) => !x.rec && !x.note && !x.done && /^\d\d:\d\d$/.test(x.t) && (d > T || x.t > now);
    if (state !== 'none') for (let d = T; d <= T + 3 && list.length < 3; d++) (src[d] || []).filter(x => ok(x, d)).sort((a, b) => a.t.localeCompare(b.t)).forEach(x => { if (list.length < 3) list.push({ t: x.t, n: x.n, day: d - T, memo: x.memo || '', rep: !!x.rep, goal: x.kind === 'goal' }) });
    const more = state === 'none' ? 0 : (src[T] || []).filter(x => ok(x, T)).length - list.filter(x => !x.day).length;   // 今天排在这 3 件后面的还有几件
    const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
    list.forEach((x, i) => { const m = mins(x.t) - mins(now);
      const h = Math.round(m / 30) / 2;                                              // 一小时以上按半小时凑整
      x.rel = x.day ? (DAYN[x.day] || x.day + ' 天后') : i ? '' : m < 60 ? '还有 ' + m + ' 分钟' : '还有 ' + (h % 1 ? Math.floor(h) + ' 个半小时' : h + ' 小时') });
    const n = list.length, allLater = n && list.every(x => x.day > 0), oneDay = allLater && list.every(x => x.day === list[0].day);
    if (oneDay) list.forEach(x => { x.rel = '' });                                    // 标题已经写了「明天 3 件事」，卡片上不用再写
    return { now, list, more, k: !n ? '最近任务' : allLater ? '今天的都搞定啦' : '最近任务',
      t: !n ? '接下来没有安排' : (oneDay ? DAYN[list[0].day] || '接下来' : '接下来') + '<b>' + n + '</b>件事',
      e: !n ? '想到什么，跟咪说一句就记上' : '' } }
  let nxClose = null;
  const playNext = arg => +API.opt.nextV === 1 ? playNextV1(arg && String(arg).split(':')[0]) : +API.opt.nextV >= 4 && !/:detail/.test(String(arg || '')) ? (+API.opt.nextV === 4 ? playNextV4(arg) : playNextV5(arg)) : playNextV2(arg);   // nextV：3 = 精修（默认，带 1、2、3），2 = 上一稿，1 = 最早的卡片
  async function playNextV1(state) { if (busy) return; const T0 = begin('next'), at = ms => wait(Math.max(0, ms - (performance.now() - T0)));
    const head = $('.nx-h', nx), kick = $('.sx-k', nx), ttl = $('.nx-t', nx), emp = $('.nx-e', nx), L = $('.nx-l', nx), ok = $('.nx-ok', nx), okBar = $('i', ok), cw = $('.nx-cat', nx), wt = $('.nx-w', nx);
    L.querySelectorAll('.nx-c').forEach(e => e.remove()); clear(head, emp, ok, okBar, cw); head.style.opacity = 0; emp.style.opacity = 0; ok.style.opacity = 0; cw.style.opacity = 0; wt.classList.remove('on');
    kick.textContent = '最近任务'; ttl.innerHTML = '接下来…'; emp.textContent = ''; nx.classList.remove('empty'); nx.classList.add('on');
    // 数据：真的产品里要去拉日程（会议里说可能慢）。画面先出标题和小猫，数据到了卡片再蹦；超过 0.6 秒还没到，出一行「咪翻一下本子」
    const lag = Math.max(0, +API.opt.lag || 0), data = wait(lag).then(() => pickNext(state || API.opt.now || 'auto'));
    let got = null; data.then(d => { got = d });
    const s = await getS('read'); cw.replaceChildren(s.el); s.pose(0, {});
    an(mask, [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' }); vib(8); snd('open');
    await at(140);
    an(head, [{ opacity: 0, transform: 'translateY(14px) scale(.9)' }, { opacity: 1, transform: 'translateY(-3px) scale(1.04)', offset: .6 }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' });
    await at(330); runS(s, performance.now());
    an(cw, [{ opacity: 0, transform: 'translateY(64px)' }, { opacity: 1, transform: 'translateY(-8px)', offset: .65, easing: 'ease-out' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' }); snd('pop');
    await at(460); const slow = setTimeout(() => { if (!got) wt.classList.add('on') }, 200);
    const d = await data; clearTimeout(slow); wt.classList.remove('on'); API.next = d;
    kick.textContent = d.k; ttl.innerHTML = d.t; nx.classList.toggle('empty', !d.list.length);
    if (lag > 300) an(ttl, [{ transform: 'scale(.92)' }, { transform: 'scale(1.05)', offset: .6 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
    if (d.e) { emp.textContent = d.e; an(emp, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 120, easing: 'ease-out' }) }
    // 一张一张「噔、噔、噔」蹦出来：第一张最大（最近的一件），带「还有多久」
    const cards = d.list.map((x, i) => { const e = document.createElement('div'); e.className = 'nx-c' + (i ? '' : ' big');
      const len = [...x.n].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 1 : .56), 0);       // 名字长了换小一号、两行
      e.innerHTML = `<i class="nx-i">${i + 1}</i><div class="nx-tm"><span>${esc(x.t)}</span>${x.rel ? '<small>' + esc(x.rel) + '</small>' : ''}</div><div class="nx-n${len > (i ? 7.4 : 10) ? ' sm' : ''}">${esc(x.n)}</div>`; L.appendChild(e); return e });
    const R = [-1.6, 1.3, -.9], t1 = performance.now() - T0 + 60;
    cards.forEach((e, i) => setTimeout(() => { if (!busy) return; const r = `rotate(${R[i]}deg)`; snd('tok', 0, i); vib(i ? 12 : 18);
      an(e, [{ opacity: 0, transform: `translateY(70px) scale(.3) rotate(${-R[i] * 4}deg)` }, { opacity: 1, transform: `translateY(-6px) scale(1.09) ${r}`, offset: .55, easing: 'ease-out' }, { opacity: 1, transform: `translateY(2px) scale(.97) ${r}`, offset: .78 }, { opacity: 1, transform: r }], { duration: 430, easing: 'cubic-bezier(.3,.7,.3,1)' });
      const ring = document.createElement('u'); ring.className = 'nx-r'; ring.style.cssText = `left:${e.offsetLeft}px;top:${e.offsetTop}px;width:${e.offsetWidth}px;height:${e.offsetHeight}px`; L.appendChild(ring);   // 落下来时四周荡开一圈
      ring.animate([{ transform: 'scale(.92)', opacity: 0 }, { transform: 'scale(1)', opacity: .55, offset: .3 }, { transform: 'scale(1.14)', opacity: 0 }], { duration: 520, delay: 150, easing: 'ease-out' }).onfinish = () => ring.remove() }, t1 + i * 270 - (performance.now() - T0)));
    await at(t1 + Math.max(0, cards.length - 1) * 270 + 470); API.shown = Math.round(performance.now() - T0); if (cards.length) snd('chime', .02, 1);
    an(ok, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
    // 看完：点「知道啦」或点空白处；不点的话过几秒自己收（按钮上有一条慢慢走满的进度）
    const auto = +API.opt.auto || 0; let timer = 0;
    await new Promise(res => { nxClose = res; if (auto) { okBar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: auto * 1000, easing: 'linear', fill: 'forwards' }); timer = setTimeout(res, auto * 1000) } });
    clearTimeout(timer); nxClose = null;
    // 卡片叠起来，收回导航栏的「日程」里（想看全的去那里），黑幕散开
    const bk = bookAt(); snd('put');
    cards.slice().reverse().forEach((e, j) => { const b = e.getBoundingClientRect(), i = cards.length - 1 - j, x = bk.x - (b.left + b.width / 2), y = bk.y - (b.top + b.height / 2);
      an(e, [{ opacity: 1, transform: `rotate(${R[i]}deg)` }, { opacity: 1, transform: `translate(${x * .4}px,${y * .3 - 14}px) scale(.5) rotate(0deg)`, offset: .5 }, { opacity: 0, transform: `translate(${x}px,${y}px) scale(.06)` }], { duration: 440, delay: j * 70, easing: 'cubic-bezier(.5,0,.3,1)' }) });
    an(head, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 260, easing: 'ease-in' }); an(emp, [{ opacity: emp.textContent ? 1 : 0 }, { opacity: 0 }], { duration: 220 }); an(ok, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }); an(cw, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(50px)' }], { duration: 260, easing: 'ease-in' });
    an(mask, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, delay: 160, easing: 'ease-in-out' }); if (cards.length) setTimeout(() => hop(bk.el), 380 + (cards.length - 1) * 70);
    await wait(680 + Math.max(0, cards.length - 1) * 70); cards.forEach(e => e.remove()); clear(head, emp, ok, okBar, cw); end('next', T0) }
  root.addEventListener('click', e => { if (nxClose && (e.target.closest('.nx-ok') || !e.target.closest('.nx-c'))) nxClose() });

  /* ---------- ② 最近任务 · 第 2 版：胶带「啪」贴上，折着的便签一节一节往下翻开 ---------- */
  // 声音直接用首页里任务拆解那一套（带一点房间回声的「啪 + 咚 + 噔」，一下比一下高），听起来是一家的
  const GS = () => { const none = { wake() {}, rest() {}, whoosh() {}, slap() {}, tap() {}, chime() {}, rip() {}, buzz() {} }; if (API.opt.mute) return Object.assign({}, none, { buzz: vib }); try { return cat().gSnd() || none } catch (e) { return none } };
  // arg = 哪种情况[:detail]。detail = 长按出来的详细版：名字写全、带备注和「每天 / 目标」，不自己收
  async function playNextV2(arg) { if (busy) return; const [state, view] = String(arg || API.opt.now || 'auto').split(':'), detail = view === 'detail';
    const T0 = begin('next'), at = ms => wait(Math.max(0, ms - (performance.now() - T0))), S = GS();
    const bg = $('.n2-bg', n2), gl = $('.n2-gl', n2), cam = $('.n2-cam', n2), kick = $('.n2-in>.sx-k', n2), sw = $('.n2-sw', n2), sh = $('.n2-sh', n2), tp = $('.n2-tp', n2), ttl = $('.n2-tp span', n2), ch = $('.n2-ch', n2), ht = $('.n2-ht', n2), htT = $('.n2-ht span', n2), bar = $('.n2-ht i', n2);
    clear(bg, gl, cam, kick, sw, sh, tp, ht, bar); [bg, kick, sh, tp, ht].forEach(e => { e.style.opacity = 0 }); ch.replaceChildren(); sh.style.height = '0px'; kick.textContent = '最近任务'; ttl.innerHTML = '接下来<i></i><i></i><i></i>'; n2Tot = 362; fitN2(); const R3 = +API.opt.nextV !== 2; n2.classList.toggle('r3', R3); n2.classList.remove('plain'); n2.classList.add('on');
    const lag = Math.max(0, +API.opt.lag || 0), data = wait(lag).then(() => pickNext(state));
    // 把便签做出来（先全都折在胶带后面）。每一节多高，看里面的字有多少：名字长就多一行，有备注再多一两行
    let HS = [], P = [], TOT = 0; const REST = [3, -8, 8];
    const build = d => { API.next = Object.assign({ view: view || 'brief' }, d); kick.textContent = d.k; ttl.innerHTML = d.t; n2.classList.toggle('plain', d.k === '最近任务');   // 精修版：平常不再在胶带上面多写一行「最近任务」
      const rows = d.list.length ? d.list : [{ msg: d.e }], tags = x => (x.rep ? '<em>每天</em>' : '') + (x.goal ? '<em>目标</em>' : '');
      let par = ch; rows.forEach((x, i) => { const e = document.createElement('div'), len = [...(x.n || '')].reduce((a, c2) => a + (c2.charCodeAt(0) > 255 ? 1 : .56), 0);
        const extra = detail && !x.msg && (x.memo || x.rep || x.goal), stack = !x.msg && i && (len > 15 || (detail && (extra || len > 9)));
        e.className = 'n2-p' + (i ? '' : ' top') + (i === rows.length - 1 ? ' end' : '') + (i % 2 ? ' alt' : '') + (x.msg ? ' msg' : i ? '' : ' big');
        const tm = x.msg ? '' : `<div class="n2-tm"><span>${esc(x.t)}</span>${x.rel ? '<small>' + esc(x.rel) + '</small>' : ''}</div>`, memo = extra ? '<div class="n2-m">' + tags(x) + esc(x.memo) + '</div>' : '';
        // 精修版：三节一个骨架：左边带圈的序号（和任务拆解的便签同一个圈），右边上面时间、下面这件事
        const body = x.msg ? esc(x.msg) : R3 ? `<i class="n2-no">${i + 1}</i><div class="n2-r">${tm}<div class="n2-n${len > (i ? 11 : 8.4) ? ' sm' : ''}">${esc(x.n)}</div>${memo}</div>`
          : `${tm}<div class="n2-r"><div class="n2-n${len > (i ? (stack ? 99 : 7.6) : 10) ? ' sm' : ''}">${esc(x.n)}</div>${memo}</div>`;
        e.innerHTML = '<div class="n2-b"></div><div class="n2-f"><div class="n2-c' + (x.msg ? '' : R3 ? ' u' + (i ? '' : ' first') : i ? (stack ? ' st' : '') : ' big') + (detail ? ' dt' : '') + '">' + body + '</div></div>';
        par.appendChild(e); par = e; P.push(e); const c = e.querySelector('.n2-c').offsetHeight;
        HS[i] = x.msg ? 96 : R3 ? (i ? Math.max(94, c + 30) : Math.max(136, c + 30 + 20)) : i ? Math.max(102, c + 32) : Math.max(158, c + 30 + 18); e.style.setProperty('--h', HS[i] + 'px') });
      TOT = HS.reduce((a, b) => a + b, 0); n2Tot = TOT; fitN2(); const y = 20 + 12 + 62 - 16 + TOT + 'px'; n2.style.setProperty('--y', y); ht.style.setProperty('--y', y);
      htT.textContent = (detail && d.more > 0 ? '今天后面还有 ' + d.more + ' 件 · ' : '') + '点一下收起'; ht.classList.toggle('stay', detail) };
    let d = null; if (!lag) { d = pickNext(state); build(d) }                         // 日程马上读得到：一开始就按内容排好，胶带直接贴在该在的位置
    try { S.wake() } catch (e) {}
    const camKick = k => cam.animate([{ transform: 'none' }, { transform: `translate(${k % 2 ? 2 : -2}px,4px) scale(1.012)`, offset: .25 }, { transform: `translate(${k % 2 ? -1 : 1}px,-2px)`, offset: .6 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    const ripple = y => { const u = document.createElement('u'); u.className = 'n2-rp'; u.style.left = W / 2 + 'px'; u.style.top = y + 'px'; n2.appendChild(u); u.animate([{ opacity: .7, transform: 'scale(.62)' }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 440, easing: 'ease-out' }).onfinish = () => u.remove() };
    // ① 焦点拉到玻璃上：房间变虚、压暗一点（不是全黑，还看得见咪），玻璃上扫过一道反光
    an(bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: 'ease' }); gl.animate([{ opacity: 0, transform: 'translateX(-60%)' }, { opacity: 1, offset: .3 }, { opacity: 0, transform: 'translateX(60%)' }], { duration: 1100, delay: 60, easing: 'ease-out' });
    S.whoosh(.16);
    // ② 一条粉色胶带从右上方甩过来，「啪」贴在玻璃上，上面写着标题
    await at(110);
    an(tp, [{ opacity: 0, transform: 'translate(120px,-90px) rotate(16deg) scale(1.7)' }, { opacity: 1, transform: 'translate(0,4px) rotate(-4deg) scale(.96)', offset: .62, easing: 'cubic-bezier(.5,0,.9,.5)' }, { opacity: 1, transform: 'rotate(-1.5deg) scale(1.03)', offset: .82 }, { opacity: 1, transform: 'rotate(-2.5deg)' }], { duration: 300, easing: 'linear' });
    an(kick, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 160, easing: 'ease-out' });
    await at(110 + 186); S.slap(0); S.buzz(16); camKick(0); ripple(tp.getBoundingClientRect().top + 30);
    // ③ 数据到了：把便签做出来（先全都折在胶带后面），再一节一节翻开
    if (!d) { d = await data; if (!busy) return; build(d) }                           // 读得慢：读到了再排，整串变长的话胶带跟着往上让一点
    if (lag > 300) tp.animate([{ transform: 'rotate(-2.5deg) scale(1)' }, { transform: 'rotate(-1deg) scale(1.06)', offset: .4 }, { transform: 'rotate(-2.5deg) scale(1)' }], { duration: 260, easing: 'ease-out' });
    // 每一节：从折着的那一面翻下来（单数节从后面翻、双数节朝着人翻，真的折页就是这样一正一反），冲过头一点再弹回去。落定的那一下：声音、震动、镜头晃、整串跟着荡
    const t1 = Math.max(performance.now() - T0 + 40, 330), GAP = 250, DUR = 430, LAND = .54; let swing = 0;
    const sway = (amp, ms) => { swing++; sw.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${amp}deg)`, offset: .22 }, { transform: `rotate(${-amp * .6}deg)`, offset: .5 }, { transform: `rotate(${amp * .28}deg)`, offset: .76 }, { transform: 'rotate(0deg)' }], { duration: ms, easing: 'ease-out' }) };
    P.forEach((e, i) => { const from = i % 2 ? 176 : -176, sgn = i % 2 ? -1 : 1, a = REST[i] || 0;
      setTimeout(() => { if (!busy) return; e.style.visibility = 'visible'; S.whoosh(.1 + i * .03);
        an(e, [{ transform: `rotateX(${from}deg)`, easing: 'cubic-bezier(.5,0,.85,.55)' }, { transform: `rotateX(${a + sgn * 22}deg)`, offset: LAND, easing: 'ease-out' }, { transform: `rotateX(${a - sgn * 9}deg)`, offset: .74, easing: 'ease-in-out' }, { transform: `rotateX(${a + sgn * 3}deg)`, offset: .9, easing: 'ease-in-out' }, { transform: `rotateX(${a}deg)` }], { duration: DUR, easing: 'linear' });
        setTimeout(() => { if (!busy) return; S.slap(i + 1); S.buzz(i === P.length - 1 ? [22, 30, 30] : 18); camKick(i + 1); sway((i % 2 ? -1 : 1) * (1.1 + i * .5), 900);
          const r = ch.getBoundingClientRect(), k = +n2.style.getPropertyValue('--s') || 1, y0 = HS.slice(0, i).reduce((p, q) => p + q, 0); ripple(r.top + (y0 + HS[i] / 2) * k);
          an(sh, [{ opacity: 1, height: y0 + 'px' }, { opacity: 1, height: y0 + HS[i] + 'px' }], { duration: 160, easing: 'ease-out' }) }, DUR * LAND) }, t1 + i * GAP - (performance.now() - T0)) });
    await at(t1 + (P.length - 1) * GAP + DUR + 60); API.shown = Math.round(performance.now() - T0); if (d.list.length) S.chime(Math.min(3, P.length));
    // 翻完以后：整串很轻地一直晃，折角跟着一张一合地呼吸；底下一行小字「点一下收起」
    const idle = [sw.animate([{ transform: 'rotate(-.55deg)' }, { transform: 'rotate(.55deg)' }], { duration: 2600, delay: 700, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })];
    P.forEach((e, i) => { if (i) idle.push(e.animate([{ transform: `rotateX(${REST[i]}deg)` }, { transform: `rotateX(${REST[i] * .55}deg)` }], { duration: 1700 + i * 380, delay: 500, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })) });
    an(ht, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 150 });
    const auto = detail ? 0 : +API.opt.auto || 0; let timer = 0;
    await new Promise(res => { nxClose = res; if (auto) { bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: auto * 1000, easing: 'linear', fill: 'forwards' }); timer = setTimeout(res, auto * 1000) } });
    clearTimeout(timer); nxClose = null; idle.forEach(a2 => a2.cancel());
    // ④ 收：从最下面一节开始「嗒、嗒、嗒」折回去，剩下胶带和一小沓，一起缩回导航栏的「日程」里；焦点回到房间
    an(ht, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
    for (let i = P.length - 1; i >= 0; i--) { const e = P[i], to = i % 2 ? 176 : -176; S.tap(); if (i) S.buzz(8);
      an(sh, [{ height: HS.slice(0, i + 1).reduce((p, q) => p + q, 0) + 'px' }, { height: HS.slice(0, i).reduce((p, q) => p + q, 0) + 'px' }], { duration: 130 });
      await an(e, [{ transform: `rotateX(${REST[i] || 0}deg)` }, { transform: `rotateX(${to}deg)` }], { duration: i ? 130 : 170, easing: 'cubic-bezier(.5,0,.8,.6)' }); e.style.visibility = 'hidden' }
    const bk = bookAt(), r = tp.getBoundingClientRect(), x = bk.x - (r.left + r.width / 2), y = bk.y - (r.top + r.height / 2); S.rip(1);
    an(kick, [{ opacity: 1 }, { opacity: 0 }], { duration: 180 }); an(sh, [{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
    an(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 120, easing: 'ease-in-out' }); setTimeout(() => hop(bk.el), 400);
    await an(sw, [{ transform: 'none', opacity: 1 }, { transform: `translate(${x * .45}px,${y * .3 - 18}px) scale(.5) rotate(-8deg)`, opacity: 1, offset: .5 }, { transform: `translate(${x}px,${y}px) scale(.05) rotate(6deg)`, opacity: 0 }], { duration: 470, easing: 'cubic-bezier(.5,0,.3,1)' });
    await wait(190); try { S.rest() } catch (e) {} ch.replaceChildren(); clear(bg, gl, cam, kick, sw, sh, tp, ht, bar); n2Tot = 362; end('next', T0) }

  /* ---------- ② 最近任务 · 第 4 版（试验）：镜头推近到咪，咪从桌上拿起一张便签举到镜头前，三件事印在这张纸上、往下翻开 ----------
     只做了书桌这一个场景、简版；别的场景和长按的详细版还是放第 3 版。视频两条：push.mp4（推近 1.2 秒 + 停住 1 秒）、back.mp4（倒着收回 0.6 秒），
     首帧就是首页待机那条的第 0 帧。PAPER 是纸在视频最后一段里的位置（1080×1920 里的像素），换视频要重新量。 */
  const PAPER = { x: 155, y: 957, w: 769, h: 401, at: 1.2 };
  // 两条视频各压了两份：h264 到处都能放；放不了的（没带这个解码器的浏览器）用 av1
  // 视频放进首页自己的视频层（.h2-vids）里，和首页的片子用同一套摆法、柔边、上下压暗，接缝才看不出来；首页的界面另外用 html.sx-push 淡掉
  const mkV = (name, cls) => { const e = document.createElement('video'), ok = e.canPlayType('video/mp4; codecs="avc1.640028"') !== '';
    e.className = 'h2-vid n4-v' + cls; e.muted = true; e.defaultMuted = true; e.playsInline = true; e.setAttribute('playsinline', ''); e.setAttribute('webkit-playsinline', ''); e.preload = 'auto'; e.src = 'push/' + name + (ok ? '.mp4' : '.av1.mp4') + '?v=1'; try { e.load() } catch (er) {} return e };
  const v4 = mkV('push', ''), v4b = mkV('back', ' n4-b');
  const v4box = () => { const box = document.querySelector('.h2-vids'); if (box && v4.parentElement !== box) { box.appendChild(v4); box.appendChild(v4b) } return box };
  { let n = 0; const iv = setInterval(() => { if (v4box() || n++ > 100) clearInterval(iv) }, 300) }
  async function playNextV4(arg) { if (busy) return; const c = cat(), hv = c && c.clipEl && c.clipEl(c.cur()), v = v4, vb = v4b;
    if (!hv || !v4box() || (window.__desk || 'desk') !== 'desk' || v.readyState < 2 || vb.readyState < 2) return playNextV2(arg);
    const state = String(arg || API.opt.now || 'auto').split(':')[0], T0 = begin('next'), S = GS();
    const dim = $('.n4-dim', n4), HT = document.documentElement, cam = $('.n4-cam', n4), sw = $('.n4-sw', n4), sh = $('.n2-sh', n4), ch = $('.n2-ch', n4), ht = $('.n2-ht', n4), htT = $('.n2-ht span', n4), bar = $('.n2-ht i', n4);
    clear(dim, cam, sw, sh, ht, bar, v, vb); [dim, sh, ht, v, vb].forEach(e => { e.style.opacity = 0 }); ch.replaceChildren(); sh.style.height = '0px';
    // 视频摆得和首页那条一模一样（位置、裁法），再算出纸落在屏幕上的哪一块
    const r = hv.getBoundingClientRect(), cs = getComputedStyle(hv), fit = cs.objectFit, VW = 1080, VH = 1920; let kx, ky, ox, oy;
    if (fit === 'cover' || fit === 'contain') { const k = (fit === 'cover' ? Math.max : Math.min)(r.width / VW, r.height / VH), po = cs.objectPosition.split(' ').map(parseFloat); kx = ky = k; ox = r.left + (r.width - VW * k) * (po[0] || 0) / 100; oy = r.top + (r.height - VH * k) * (po[1] || 0) / 100 }
    else { kx = r.width / VW; ky = r.height / VH; ox = r.left; oy = r.top }
    const PX = ox + PAPER.x * kx, PY = oy + PAPER.y * ky, PW = PAPER.w * kx, PH = PAPER.h * ky, K = PW / 326;
    sw.style.transform = `translate(${PX.toFixed(1)}px,${PY.toFixed(1)}px) scale(${K.toFixed(4)})`;
    // 便签：第 1 节就是咪手里那张纸（背景透明，字直接印在视频里的纸上），第 2、3 节接在它下边
    const d = pickNext(state); API.next = Object.assign({ view: 'brief', v: 4 }, d);
    const rows = d.list.length ? d.list : [{ msg: d.e }], HS = [], P = [], REST = [0, -7, 7]; let par = ch;
    rows.forEach((x, i) => { const e = document.createElement('div'), len = [...(x.n || '')].reduce((a, c2) => a + (c2.charCodeAt(0) > 255 ? 1 : .56), 0);
      e.className = 'n2-p' + (i ? '' : ' top') + (i === rows.length - 1 ? ' end' : '') + (i % 2 ? ' alt' : '') + (x.msg ? ' msg' : '');
      const tm = x.msg ? '' : `<div class="n2-tm"><span>${esc(x.t)}</span>${x.rel ? '<small>' + esc(x.rel) + '</small>' : ''}</div>`, hd = i ? '' : `<div class="n4-hd">${d.t}</div>`;
      const body = x.msg ? `<div class="n4-msg">${esc(x.msg)}</div>` : `<div class="n2-c u${i ? '' : ' first'}"><i class="n2-no">${i + 1}</i><div class="n2-r">${tm}<div class="n2-n${len > (i ? 11 : 8.4) ? ' sm' : ''}">${esc(x.n)}</div></div></div>`;
      e.innerHTML = '<div class="n2-b"></div><div class="n2-f"><div class="n4-in">' + hd + body + '</div></div>'; par.appendChild(e); par = e; P.push(e);
      HS[i] = i ? Math.max(94, e.querySelector('.n4-in').offsetHeight + 30) : PH / K; e.style.setProperty('--h', HS[i] + 'px') });
    const TOT = HS.reduce((a, b) => a + b, 0), ink = P[0].querySelector('.n4-in'); ink.style.opacity = 0; P[0].style.visibility = 'visible'; sh.style.top = HS[0] + 'px';
    ht.style.setProperty('--y', (PY + TOT * K).toFixed(0) + 'px'); htT.textContent = '点一下收起'; ht.classList.remove('stay');
    const camKick = k => cam.animate([{ transform: 'none' }, { transform: `translate(${k % 2 ? 2 : -2}px,4px) scale(1.012)`, offset: .25 }, { transform: `translate(${k % 2 ? -1 : 1}px,-2px)`, offset: .6 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    try { S.wake() } catch (e) {}
    // ① 碰下去：镜头马上朝咪推过去（首页的界面跟着淡掉）
    n4.classList.add('on'); try { v.currentTime = 0; vb.currentTime = 0; vb.pause() } catch (e) {}
    try { const q = v.play(); if (q && q.catch) q.catch(() => {}) } catch (e) {}
    HT.classList.remove('sx-pop'); HT.classList.add('sx-push'); an(v, [{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); S.whoosh(.2);
    // ② 等咪把纸举稳（看视频放到第几秒，不看钟：手机卡的时候视频会放得慢）
    await new Promise(res => { const t0 = performance.now(), f = () => { if (!busy || v.currentTime >= PAPER.at || v.ended || performance.now() - t0 > 2800) res(); else requestAnimationFrame(f) }; f() });
    if (!busy) return;
    // ③ 字印到纸上；下面两节一节一节翻开
    S.slap(0); S.buzz(16); camKick(0); an(ink, [{ opacity: 0, transform: 'scale(1.05)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
    an(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 120 });
    const t1 = performance.now() - T0 + 200, at = ms => wait(Math.max(0, ms - (performance.now() - T0))), GAP = 240, DUR = 420, LAND = .54;
    P.forEach((e, i) => { if (!i) return; const from = i % 2 ? 176 : -176, sgn = i % 2 ? -1 : 1, a = REST[i] || 0;
      setTimeout(() => { if (!busy) return; e.style.visibility = 'visible'; S.whoosh(.1 + i * .03);
        an(e, [{ transform: `rotateX(${from}deg)`, easing: 'cubic-bezier(.5,0,.85,.55)' }, { transform: `rotateX(${a + sgn * 22}deg)`, offset: LAND, easing: 'ease-out' }, { transform: `rotateX(${a - sgn * 9}deg)`, offset: .74, easing: 'ease-in-out' }, { transform: `rotateX(${a + sgn * 3}deg)`, offset: .9, easing: 'ease-in-out' }, { transform: `rotateX(${a}deg)` }], { duration: DUR, easing: 'linear' });
        setTimeout(() => { if (!busy) return; S.slap(i); S.buzz(i === P.length - 1 ? [22, 30, 30] : 18); camKick(i);
          const y0 = HS.slice(1, i).reduce((p, q) => p + q, 0); an(sh, [{ opacity: 1, height: y0 + 'px' }, { opacity: 1, height: y0 + HS[i] + 'px' }], { duration: 160, easing: 'ease-out' }) }, DUR * LAND) }, t1 + (i - 1) * GAP - (performance.now() - T0)) });
    await at(t1 + Math.max(0, P.length - 2) * GAP + (P.length > 1 ? DUR : 0) + 60); if (!busy) return; API.shown = Math.round(performance.now() - T0); if (d.list.length) S.chime(Math.min(3, P.length));
    const idle = []; P.forEach((e, i) => { if (i) idle.push(e.animate([{ transform: `rotateX(${REST[i]}deg)` }, { transform: `rotateX(${REST[i] * .55}deg)` }], { duration: 1700 + i * 380, delay: 500, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })) });
    an(ht, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 150 });
    const auto = +API.opt.auto || 0; let timer = 0;
    await new Promise(res => { nxClose = res; if (auto) { bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: auto * 1000, easing: 'linear', fill: 'forwards' }); timer = setTimeout(res, auto * 1000) } });
    clearTimeout(timer); nxClose = null; idle.forEach(a2 => a2.cancel());
    // ④ 收：下面两节折回去，字淡掉，咪把纸放下、镜头拉回原来的位置（倒着放的那条），最后接回首页的待机
    an(ht, [{ opacity: 1 }, { opacity: 0 }], { duration: 140 }); an(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
    for (let i = P.length - 1; i >= 1; i--) { const e = P[i], to = i % 2 ? 176 : -176; S.tap(); S.buzz(8);
      an(sh, [{ height: HS.slice(1, i + 1).reduce((p, q) => p + q, 0) + 'px' }, { height: HS.slice(1, i).reduce((p, q) => p + q, 0) + 'px' }], { duration: 120 });
      await an(e, [{ transform: `rotateX(${REST[i] || 0}deg)` }, { transform: `rotateX(${to}deg)` }], { duration: 120, easing: 'cubic-bezier(.5,0,.8,.6)' }); e.style.visibility = 'hidden' }
    an(sh, [{ opacity: 1 }, { opacity: 0 }], { duration: 100 }); await an(ink, [{ opacity: 1 }, { opacity: 0 }], { duration: 110 });
    S.rip(1); try { vb.currentTime = 0; const q = vb.play(); if (q && q.catch) q.catch(() => {}) } catch (e) {}
    await new Promise(res => { const t0 = performance.now(), f = () => { if (vb.currentTime > .03 || performance.now() - t0 > 400) res(); else requestAnimationFrame(f) }; f() });
    vb.style.opacity = 1; clear(vb); v.style.opacity = 0; clear(v); try { v.pause() } catch (e) {}
    await new Promise(res => { const t0 = performance.now(), f = () => { if (vb.ended || performance.now() - t0 > 1400) res(); else requestAnimationFrame(f) }; f() });
    try { if (c.cur() === 'write') hv.currentTime = 0 } catch (e) {}                 // 倒放的最后一帧就是待机的第 0 帧：让首页那条也从头放，接得上
    HT.classList.remove('sx-push'); HT.classList.add('sx-pop'); setTimeout(() => HT.classList.remove('sx-pop'), 400); await an(vb, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
    try { S.rest() } catch (e) {} ch.replaceChildren(); clear(dim, cam, sw, sh, ht, bar, v, vb); v.style.opacity = 0; vb.style.opacity = 0; n4.classList.remove('on'); end('next', T0) }

  /* ---------- ② 最近任务 · 第 5 版（试验）：不用专门的视频。把首页正在放的那条画面朝咪推近（代码放大），咪的脸停在上面，便签从它下巴那里弹出来、往下翻开 ----------
     所有场景通用：只要知道咪的脸在画面哪里（CATS：脸的中心 x、y 和头有多宽，都是占画面的比例）。没量过的场景用场景表里的位置和一个大概的宽度。
     咪照常放它的待机，不做专门的动作；咪不在画面里的时候（离开了）放第 3 版。 */
  // 第 8 版：每件事旁边贴一张小猫贴纸。名字里认得出是什么事就配对应的（写东西、打电话、出门…），认不出就从几张通用的里挑；同一屏不重复
  const STK = [[/跑|运动|健身|瑜伽|锻炼/, 'run'], [/喝水/, 'drink'], [/药/, 'pill'], [/睡|午休/, 'sleep'], [/洗|澡|护肤/, 'bath'], [/收拾|打扫|整理房|家务|洗衣/, 'tidy'], [/起床/, 'wake'], [/读|看书|阅读/, 'read'], [/画|设计/, 'paint'], [/学|背|考|课/, 'study'],
    [/一对一|聊|沟通|电话|面试|面谈|对齐/, 'talk'], [/会|纪要|汇报|报告|写|文档|方案|邮件|周报|复盘/, 'write'], [/超市|买|取|快递|出门|接|送|去/, 'go']], STK_ANY = ['cheer', 'idea', 'cool', 'stretch', 'pray'];
  const stkFor = (name, i, used) => { let k = (STK.find(r => r[0].test(name || '')) || [])[1]; if (!k || used[k]) { let h = i; for (const ch2 of String(name || '')) h = (h * 31 + ch2.charCodeAt(0)) >>> 0; for (let j = 0; j < STK_ANY.length; j++) { k = STK_ANY[(h + j) % STK_ANY.length]; if (!used[k]) break } } used[k] = 1; return k };
  const CATS = { desk: { x: .55, y: .473, w: .295 }, loft: { x: .51, y: .40, w: .14 }, kitchen: { x: .54, y: .42, w: .24 }, bath: { x: .50, y: .40, w: .23 }, chef: { x: .47, y: .375, w: .23 }, office: { x: .565, y: .41, w: .24 }, read: { x: .50, y: .44, w: .24 }, crib: { x: .45, y: .46, w: .155 } };
  async function playNextV5(arg) { if (busy) return; const c = cat(), hv = c && c.clipEl && c.clipEl(c.cur()), box = document.querySelector('.h2-vids'), post = document.querySelector('.pg-home>.h2-poster');
    if (!hv || !box || c._away) return playNextV2(arg);
    const state = String(arg || API.opt.now || 'auto').split(':')[0], T0 = begin('next'), at = ms => wait(Math.max(0, ms - (performance.now() - T0))), S = GS(), HT = document.documentElement;
    const dof = $('.n5-dof', n5), dim = $('.n5-dim', n5), cam = $('.n5-cam', n5), inn = $('.n5-in', n5), sw = $('.n2-sw', n5), sh = $('.n2-sh', n5), tp = $('.n2-tp', n5), ttl = $('.n2-tp span', n5), ch = $('.n2-ch', n5), ht = $('.n2-ht', n5), htT = $('.n2-ht span', n5), bar = $('.n2-ht i', n5);
    const fine = +API.opt.nextV >= 6, v7 = +API.opt.nextV >= 7, stk = +API.opt.nextV >= 8; n5.classList.toggle('n6', fine); n5.classList.toggle('n7', v7); n5.classList.toggle('n8', stk); const Z = [box, post].filter(Boolean); clear(dof, dim, cam, inn, sw, sh, tp, ht, bar, ...Z); [dof, dim, sh, tp, ht].forEach(e => { e.style.opacity = 0 }); ch.replaceChildren(); sh.style.height = '0px';
    // 咪的脸现在在屏幕上哪里、多大；要放大多少倍、挪多少，脸才正好停在屏幕上方正中
    const sc = (c.scenes && c.scenes()[window.__desk]) || {}, C = CATS[window.__desk] || { x: sc.x || .52, y: (sc.y || .44) - .02, w: .24 };
    const vr = hv.getBoundingClientRect(), br = box.getBoundingClientRect(), k0 = br.width / (box.offsetWidth || br.width) || 1;      // k0：整页被缩放过的话（演示外壳里），屏幕上的 1 格等于页面里的几格
    const fx = vr.left + C.x * vr.width, fy = vr.top + C.y * vr.height, hw0 = C.w * vr.width, ZM = Math.min(2.3, Math.max(1.3, W * .46 / hw0)), hw = hw0 * ZM, tx = W / 2, ty = Math.round(fine ? Math.max(H * .235, Math.min(hw * .75 + 44, H * .27)) : H * .3);
    const org = ((fx - br.left) / k0).toFixed(1) + 'px ' + ((fy - br.top) / k0).toFixed(1) + 'px', far = 'translate(0,0) scale(1)', near = `translate(${((tx - fx) / k0).toFixed(1)}px,${((ty - fy) / k0).toFixed(1)}px) scale(${ZM.toFixed(3)})`;
    Z.forEach(e => { e.style.transformOrigin = org });
    // 便签：和第 3 版一个样子（胶带 + 三节），上边挂在咪的下巴那里
    const d = pickNext(state); API.next = Object.assign({ view: 'brief', v: stk ? 8 : v7 ? 7 : fine ? 6 : 5 }, d); ttl.innerHTML = d.t;
    const rows = d.list.length ? d.list : [{ msg: d.e }], HS = [], P = [], REST = v7 ? [-6, 14, -15] : [3, -8, 8], used = {}; let par = ch;
    rows.forEach((x, i) => { const e = document.createElement('div'), len = [...(x.n || '')].reduce((a, c2) => a + (c2.charCodeAt(0) > 255 ? 1 : .56), 0);
      e.className = 'n2-p' + (i ? '' : ' top') + (i === rows.length - 1 ? ' end' : '') + (i % 2 ? ' alt' : '') + (x.msg ? ' msg' : i ? '' : ' big');
      const tm = x.msg ? '' : `<div class="n2-tm"><span>${esc(x.t)}</span>${x.rel && !v7 ? '<small>' + esc(x.rel) + '</small>' : ''}</div>`;
      const body = x.msg ? esc(x.msg) : `<i class="n2-no">${i + 1}</i><div class="n2-r">${tm}<div class="n2-n${len > (i ? 11 : 8.4) ? ' sm' : ''}">${esc(x.n)}</div></div>`;
      e.innerHTML = '<div class="n2-b"></div><div class="n2-f"><div class="n2-c' + (x.msg ? '' : ' u' + (i ? '' : ' first')) + '">' + body + '</div></div>'; if (stk && !x.msg) { const im = new Image(); im.className = 'n7-st'; im.alt = ''; im.decoding = 'async'; im.src = 'stk/' + stkFor(x.n, i, used) + '.png?v=1'; e.querySelector('.n2-f').appendChild(im) }
      par.appendChild(e); par = e; P.push(e);
      const cH = e.querySelector('.n2-c').offsetHeight; HS[i] = x.msg ? 96 : i ? Math.max(94, cH + 30) : Math.max(136, cH + 30 + 20); e.style.setProperty('--h', HS[i] + 'px') });
    const TOT = HS.reduce((a, b) => a + b, 0), FULL = 12 + 58 - 16 + TOT, Y0 = Math.round(ty + hw * (fine ? .34 : .3)), K = Math.min(fine ? .97 : 1.04, W / 390 * (fine ? .97 : 1), (H - Y0 - 62) / FULL);
    const put = (k, r) => `translate(0,${Y0}px) scale(${(K * k).toFixed(4)}) rotate(${r}deg)`; inn.style.transform = put(1, 0);
    [dof, dim].forEach(e => { e.style.setProperty('--fx', tx + 'px'); e.style.setProperty('--fy', ty + 'px') }); dof.style.setProperty('--fr', Math.round(hw * .62) + 'px');
    ht.style.setProperty('--y', Math.round(Y0 + FULL * K) + 'px'); htT.textContent = '点一下收起'; ht.classList.remove('stay');
    const camKick = k => cam.animate([{ transform: 'none' }, { transform: `translate(${k % 2 ? 2 : -2}px,4px) scale(1.012)`, offset: .25 }, { transform: `translate(${k % 2 ? -1 : 1}px,-2px)`, offset: .6 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    try { S.wake() } catch (e) {}
    // ① 碰下去：画面马上朝咪推过去，四周变虚、压暗，首页的界面淡掉
    n5.classList.add('on'); HT.classList.remove('sx-pop'); HT.classList.add('sx-push');
    Z.forEach(e => an(e, [{ transform: far }, { transform: near }], { duration: 480, easing: 'cubic-bezier(.16,.84,.3,1)' }));
    an(dof, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 80 }); an(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 60 }); S.whoosh(.2);
    // ② 胶带从咪的下巴那里弹出来（先很小，冲过头一点再落定）
    await at(210);
    an(tp, [{ opacity: 0 }, { opacity: 1 }], { duration: 90 }); an(inn, [{ transform: put(.12, -14) }, { transform: put(1.07, 3), offset: .62, easing: 'ease-out' }, { transform: put(.98, -1), offset: .82 }, { transform: put(1, 0) }], { duration: 300, easing: 'cubic-bezier(.3,.6,.4,1)' });
    await at(210 + 186); if (!busy) return; S.slap(0); S.buzz(16); camKick(0);
    // ③ 三节一节一节翻开（和第 3 版一样的翻法）
    const t1 = Math.max(performance.now() - T0 + 40, 430), GAP = 230, DUR = 420, LAND = .54;
    const sway = (amp, ms) => sw.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${amp}deg)`, offset: .22 }, { transform: `rotate(${-amp * .6}deg)`, offset: .5 }, { transform: `rotate(${amp * .28}deg)`, offset: .76 }, { transform: 'rotate(0deg)' }], { duration: ms, easing: 'ease-out' });
    P.forEach((e, i) => { const from = !i ? -88 : i % 2 ? 176 : -176, sgn = i % 2 ? -1 : 1, a = REST[i] || 0;   // 第 1 节不从胶带上面翻下来（会盖住咪的脸一下），从侧立着的位置往下落
      setTimeout(() => { if (!busy) return; e.style.visibility = 'visible'; S.whoosh(.1 + i * .03);
        an(e, [{ transform: `rotateX(${from}deg)`, easing: 'cubic-bezier(.5,0,.85,.55)' }, { transform: `rotateX(${a + sgn * 22}deg)`, offset: LAND, easing: 'ease-out' }, { transform: `rotateX(${a - sgn * 9}deg)`, offset: .74, easing: 'ease-in-out' }, { transform: `rotateX(${a + sgn * 3}deg)`, offset: .9, easing: 'ease-in-out' }, { transform: `rotateX(${a}deg)` }], { duration: DUR, easing: 'linear' });
        setTimeout(() => { if (!busy) return; S.slap(i + 1); S.buzz(i === P.length - 1 ? [22, 30, 30] : 18); camKick(i + 1); sway((i % 2 ? -1 : 1) * (1.1 + i * .5), 900);
          const st = e.querySelector('.n7-st'), sr = i % 2 ? -6 : 6; if (st) an(st, [{ opacity: 0, transform: `scale(1.8) rotate(${sr + 16}deg)` }, { opacity: 1, transform: `scale(.93) rotate(${sr - 2}deg)`, offset: .68 }, { opacity: 1, transform: `scale(1) rotate(${sr}deg)` }], { duration: 250, delay: 110, easing: 'cubic-bezier(.3,.7,.3,1)' });
          const y0 = HS.slice(0, i).reduce((p, q) => p + q, 0); an(sh, [{ opacity: 1, height: y0 + 'px' }, { opacity: 1, height: y0 + HS[i] + 'px' }], { duration: 160, easing: 'ease-out' }) }, DUR * LAND) }, t1 + i * GAP - (performance.now() - T0)) });
    await at(t1 + (P.length - 1) * GAP + DUR + 60); if (!busy) return; API.shown = Math.round(performance.now() - T0); if (d.list.length) S.chime(Math.min(3, P.length));
    const idle = [sw.animate([{ transform: 'rotate(-.55deg)' }, { transform: 'rotate(.55deg)' }], { duration: 2600, delay: 700, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })];
    P.forEach((e, i) => { if (i) idle.push(e.animate([{ transform: `rotateX(${REST[i]}deg)` }, { transform: `rotateX(${REST[i] * .55}deg)` }], { duration: 1700 + i * 380, delay: 500, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })) });
    an(ht, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 150 });
    const auto = +API.opt.auto || 0; let timer = 0;
    await new Promise(res => { nxClose = res; if (auto) { bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: auto * 1000, easing: 'linear', fill: 'forwards' }); timer = setTimeout(res, auto * 1000) } });
    clearTimeout(timer); nxClose = null; idle.forEach(a2 => a2.cancel());
    // ④ 收：三节折回去，整条缩回咪的下巴那里，画面退回原来的位置，界面淡回来
    an(ht, [{ opacity: 1 }, { opacity: 0 }], { duration: 140 });
    for (let i = P.length - 1; i >= 0; i--) { const e = P[i], to = !i ? -88 : i % 2 ? 176 : -176; S.tap(); if (i) S.buzz(8);
      an(sh, [{ height: HS.slice(0, i + 1).reduce((p, q) => p + q, 0) + 'px' }, { height: HS.slice(0, i).reduce((p, q) => p + q, 0) + 'px' }], { duration: 120 });
      await an(e, [{ transform: `rotateX(${REST[i] || 0}deg)` }, { transform: `rotateX(${to}deg)` }], { duration: i ? 120 : 150, easing: 'cubic-bezier(.5,0,.8,.6)' }); e.style.visibility = 'hidden' }
    S.rip(1); an(sh, [{ opacity: 1 }, { opacity: 0 }], { duration: 100 });
    an(inn, [{ transform: put(1, 0), opacity: 1 }, { transform: put(.1, -12), opacity: 0 }], { duration: 230, easing: 'cubic-bezier(.5,0,.8,.5)' });
    an(dof, [{ opacity: 1 }, { opacity: 0 }], { duration: 360, delay: 120 }); an(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 120 });
    await wait(150); HT.classList.remove('sx-push'); HT.classList.add('sx-pop'); setTimeout(() => HT.classList.remove('sx-pop'), 420);
    await Promise.all(Z.map(e => an(e, [{ transform: near }, { transform: far }], { duration: 440, easing: 'cubic-bezier(.4,0,.2,1)' })));
    try { S.rest() } catch (e) {} ch.replaceChildren(); clear(dof, dim, cam, inn, sw, sh, tp, ht, bar, ...Z); Z.forEach(e => { e.style.transformOrigin = '' }); n5.classList.remove('on'); end('next', T0) }

  /* ---------- ③ 去专注 ---------- */
  const MINS = 25;
  async function playFocus() { if (busy) return; const c = cat(); if (!c) return; const T0 = begin('focus'), at = ms => wait(Math.max(0, ms - (performance.now() - T0)));
    const bk = $('.fz-bk', fz), head = $('.fz-h', fz), ring = $('.fz-r', fz), arc = $('.fz-r .b', fz), sub = $('.fz-s', fz), num = $('.fz-n', fz), paw = $('.fz-r .p', fz);
    clear(bk, head, ring, arc, sub, num, paw, $('.fz-in', fz)); [bk, head, ring, sub, num, paw].forEach(e => { e.style.opacity = 0 }); fz.classList.add('on');
    // ① 灯暗下来（整屏压成专注页的底色），大字「开始专注喽」
    an(mask, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }); an(bk, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-in' }); vib(10); snd('dim');
    await at(160); an(head, [{ opacity: 0, transform: 'translateY(16px) scale(.88)' }, { opacity: 1, transform: 'translateY(-3px) scale(1.04)', offset: .6 }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.3,1)' });
    // 黑幕盖严以后，底下就先切到专注页去加载（专注页第一次进要读一会儿，过场的这两秒正好用上）
    await at(440); try { c.goTab('focus') } catch (e) {}
    // ② 一圈粉色的环画出来，环画满的那一下中间按上一枚猫爪。过场是固定的一段，不带具体的分钟数（时长能改，数字在专注页上已经有了）
    an(ring, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
    an(arc, [{ strokeDashoffset: 741.4 }, { strokeDashoffset: 0 }], { duration: 700, delay: 80, easing: 'cubic-bezier(.4,0,.2,1)' }); snd('roll', 0, 2); setTimeout(() => busy && snd('roll', 0, 5), 300);
    await at(1180); vib(14); snd('bell', .04); an(paw, [{ opacity: 0, transform: 'rotate(-12deg) scale(1.7)' }, { opacity: 1, transform: 'rotate(-12deg) scale(.92)', offset: .6 }, { opacity: 1, transform: 'rotate(-12deg) scale(1)' }], { duration: 300, easing: 'cubic-bezier(.3,.9,.3,1)' });
    an(sub, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 120, easing: 'ease-out' });
    // ③ 专注页准备好了就让它随机进一个场景、直接开始 25 分钟倒计时（和日程里点「开始专注」是同一条路）；最多等 8 秒
    await at(1900); let w = null, doc = null;
    for (let i = 0; i < 80; i++) { const f = $('iframe.fc-fold'); try { w = f && f.contentWindow; doc = f && f.getAttribute('src') && f.contentDocument } catch (e) { doc = null }
      if (doc && doc.readyState !== 'loading' && doc.getElementById('clock') && doc.querySelector('.card')) break; doc = null; await wait(100) }
    const sess = () => { try { return w.__mi.st.sess } catch (e) { return null } };
    if (doc) { await wait(250); const old = sess(); try { w.postMessage({ fold: 'task', n: '' }, '*') } catch (e) {}
      for (let i = 0; i < 30; i++) { if (doc.getElementById('app') && doc.getElementById('app').classList.contains('imm') && sess() && sess() !== old) break; await wait(100) }   // 等它进了沉浸、新的一轮开始数
      // 专注页自己的默认时长是白天 25 分钟、深夜 30 分钟；碰一下统一是 25 分钟番茄：随机到深夜场景时把这一轮改成 25 分钟
      const S0 = sess();
      if (S0 && S0.total !== MINS * 60) { S0.total = S0.left = MINS * 60; S0.endAt = Date.now() + MINS * 60000; const e2 = new Date(S0.endAt), sb = doc.querySelector('#clock .sub');
        if (sb) sb.textContent = '咪陪着你 · 预计 ' + String(e2.getHours()).padStart(2, '0') + ':' + String(e2.getMinutes()).padStart(2, '0') + ' 结束' }
      await wait(450) }
    API.focusReady = Math.round(performance.now() - T0);
    // ④ 大字、环和猫爪淡掉，黑幕化开，底下就是已经在倒计时的专注页
    an(head, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 300, easing: 'ease-in' }); an(ring, [{ opacity: 1 }, { opacity: 0, transform: 'scale(1.08)' }], { duration: 320, easing: 'ease-in' }); an(sub, [{ opacity: 1 }, { opacity: 0 }], { duration: 240 });
    await wait(260); an(mask, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-in-out' }); an(bk, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease-in-out' });
    await wait(540); clear(bk, head, ring, arc, sub, num, paw); end('focus', T0) }

  /* ---------- 接到首页上 ---------- */
  const STAR = '<svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.9l2.1 4.5 4.9.6-3.6 3.4.9 4.9L9 12.9l-4.3 2.4.9-4.9L2 7l4.9-.6z" fill="#FFD25E" stroke="#FFD25E" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  const FIXED = [['next', '最近任务'], ['focus', '去专注']];
  const DEF = ['习惯打卡：吃药', '小咪我喝水了', '背单词打卡', '习惯打卡：护肤', '我瘫着不想动，该去吃饭了', '中午12点提醒我吃饭'];
  const home = () => { const c = cat(); return c && c.page() === 'home' && !c.st().chat && !document.documentElement.classList.contains('nb-on') && !document.querySelector('.g-on') };
  async function toHome() { const c = cat(); if (!c) return false; if (home()) return true; try { window.__nb && window.__nb(false); if (c.st().chat) c.closeChat(); if (c.page() !== 'home') c.goTab('home') } catch (e) {} await wait(520); return home() }
  async function run(kind, arg) { if (busy || !cat()) return false; if (!await toHome()) return false; const c = cat();
    if (kind === 'habit') { const text = arg || DEF[0]; if (!hit(text)) return false; c.send(text, false, true); return true }   // 和点快捷指令一样：发这句话，踩到关键词就放
    if (kind === 'next') { playNext(arg); return true }
    if (kind === 'focus') { playFocus(); return true }
    return false }
  function boot() { const c = cat(); if (!c || c._sx || !c.quickList) return false; c._sx = 1; document.body.appendChild(root); size(); inkPrint(); addEventListener('resize', size);
    // 默认的几条快捷指令（用户改过就用他自己的）
    // 存在这个演示页自己的名字下面，不动同一个网站上别的首页存的那份
    const KEY = 'h2quick-nfc1';
    c.quickList = function () { if (!this._ql) { let L = null; try { L = JSON.parse(localStorage.getItem(KEY) || 'null') } catch (e) {} this._ql = Array.isArray(L) ? L.map(x => String(x)).filter(Boolean) : DEF.slice() } return this._ql };
    c.quickSave = function () { const L = Array.from(this._ov.querySelectorAll('.qe-r input')).map(x => x.value.trim()).filter(Boolean); this._ql = L; try { localStorage.setItem(KEY, JSON.stringify(L)) } catch (e) {}
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); this.quickDraw(); this.ovClose() };
    API.reset = () => { try { localStorage.removeItem(KEY) } catch (e) {} c._ql = null; c.quickDraw() };
    // 画快捷指令：踩得到关键词的前面换成星星；两条固定的（最近任务、去专注）跟在第一条后面，长按也不能改
    const qd0 = c.quickDraw.bind(c);
    c.quickDraw = function () { qd0(); const el = this._qk; if (!el) return; const L = this.quickList();
      el.querySelectorAll('.h2-q[data-i]').forEach(b => { const t = L[+b.dataset.i]; if (hit(t)) { b.classList.add('sx-star'); const s = b.querySelector('svg'); if (s) s.outerHTML = STAR } });
      const fixed = FIXED.map(([k, t]) => `<button type="button" class="h2-q sx-star" data-sx="${k}">${STAR}${t}</button>`).join(''), first = el.querySelector('.h2-q[data-i]');
      if (first) first.insertAdjacentHTML('afterend', fixed); else el.insertAdjacentHTML('afterbegin', fixed) };
    c._ql = null; c.quickDraw();
    // 长按「最近任务」半秒：出详细版（演示里配的是那组复杂的日程）。松手带出来的那一下点击不算数，不然刚出来就被收掉
    let lpT = 0, lpHeld = false, lpX = 0, lpY = 0; const lpOff = () => clearTimeout(lpT);
    document.addEventListener('pointerdown', e => { lpOff(); lpHeld = false; const b = e.target.closest && e.target.closest('.h2-q[data-sx="next"]'); if (!b) return; lpX = e.clientX; lpY = e.clientY;
      lpT = setTimeout(() => { if (busy || !home()) return; lpHeld = true; vib(12); run('next', 'busy:detail') }, 480) }, true);
    document.addEventListener('pointermove', e => { if (Math.abs(e.clientX - lpX) > 8 || Math.abs(e.clientY - lpY) > 8) lpOff() }, true);
    ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, lpOff, true));
    document.addEventListener('click', e => { if (lpHeld) { lpHeld = false; e.stopPropagation(); e.preventDefault(); return }
      const b = e.target.closest && e.target.closest('.h2-q[data-sx]'); if (!b) return; e.stopPropagation(); e.preventDefault(); if (home()) run(b.dataset.sx) }, true);
    // 发出去的话踩到关键词：放打卡画面；咪照常收消息、照常回一句
    const send0 = c.send.bind(c), resp0 = c.respond.bind(c);
    c.send = function (line, viaVoice, quick) { const h = hit(line); if (h && !busy && home()) playHabit(h); return send0(tidy(line) || line, viaVoice, quick) };
    c.respond = function (text) { const h = hit(text); if (h && !/喝水了|喝了水|喝过水|喝完水/.test(text)) { const say = (h.name || '这件事') + '打卡记上啦，老大真棒喵'; return { say, out: [{ k: 'cat', x: say }, { k: 'stk', s: 'happy' }] } } return resp0(text) };
    // 咪看完消息再回话（5 秒多），回话正好落在画面收掉以后
    try { if (!Q.get('delay')) window.hylPreview.delay = 5200 } catch (e) {}
    ['pill', 'word', 'drink', 'lift', 'read', 'life'].forEach(k => getS(k).catch(() => {}));
    API.ready = true;
    // 模拟碰一下玩偶：首页打开、视频能放了，自己放
    const nfc = Q.get('nfc'); if (nfc) { let n = 0; const go = () => { if ((c._vready || n > 60) && home()) { const [k, ...r] = nfc.split(':'); setTimeout(() => run(k, r.join(':') || undefined), 500) } else if (n++ < 80) setTimeout(go, 150) }; go() }
    return true }
  const API = window.__sx = { run, hit, KW, GEN, DEF, FIXED, opt: { auto: 8, lag: 0, now: 'auto', mute: false, nextV: 7 }, done: {}, last: null, now: '', ready: false, busy: () => busy, close: () => nxClose && nxClose() };
  let tries = 0; (function tryBoot() { if (!boot() && tries++ < 200) setTimeout(tryBoot, 100) })();
})();
