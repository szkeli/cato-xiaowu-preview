/* 每个习惯一张小猫图，这里写它叫什么、怎么动、配什么声音。
   排在前面的是用户用得多的（公司案例库里写了具体习惯名的 702 位用户，按设过这一类的人数占比排）。
   name 习惯名（也是日程里那一行的名字）   sub 做完以后底下那行小字   words 每一下蹦出来的字
   snd 每一下的声音，hit 在一下的几分之几处响（不写是 0.64，也就是「到位」那一瞬）；pre 每一下开头先响的声音；end 全部做完时多响一声
   beat 一下多少秒、n 做几下、tracks 各层怎么动（写法见 sticker.js 里「通用的动法」）；cut 半身的图，把画布外面裁掉；喝水和举哑铃是专门写的，没有 tracks */
// 2026-12-26 她看过第 9 版后去掉了收拾房间（tidy）、上班打卡（punch）、洗澡（bath）：数据里真正收拾屋子的只有 1.9%，洗澡 2.1%，上班打卡多是公司规定的打卡提醒、不是想坚持的习惯。
// 三张图和动法还留在下面和 cat/ 里，只是不出现在页面上。顺序按设过这个习惯的用户占比从高到低。
Sticker.order = ['word', 'write', 'paint', 'sleep', 'drink', 'read', 'lift', 'run', 'wake', 'save', 'water', 'stretch', 'skin', 'pill'];

Sticker.spec.drink = { name: '喝水', sub: '今天第 3 次 · 连续 5 天', words: ['吨', '吨', '吨'], snd: 'gulp', hit: .2, end: 'haa' };
Sticker.spec.lift = { pivot: [300, 345], foot: [230, 468], dir: 1, name: '健身', sub: '本周第 2 次 · 连续 3 周', words: ['1', '2', '3'], snd: 'clink', hit: .64, pre: 'whoosh' };

// 背单词：举着单词卡，一下一下往前亮
Sticker.spec.word = { name: '背单词', sub: '今天 30 个 · 连续 12 天', words: ['a', 'b', 'c'], snd: 'page', hit: .6, beat: .5, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [340, 440], r: { a: -2.5, h: 2 }, sx: { a: .02, h: -.015 }, sy: { a: -.035, h: .03, q: .02 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [330, 340], y: { a: 3, h: -4, u: -2 }, r: { h: -2.5 } },
  { on: ['道具', '手'], in: 'body', at: [215, 335], r: { a: 7, h: -9, u: -3 }, y: { h: -4 } },
  { on: '前景>*', in: 'body', fx: 'flash', x: { h: 4 }, y: { h: -5 } }] };

// 学习（刷题、写作业、日记、练字都用它）：笔尖在本子上唰唰地写
Sticker.spec.write = { name: '学习', sub: '今天第 1 次 · 连续 9 天', words: ['唰', '唰', '唰'], snd: 'pen', hit: .08, beat: .5, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [300, 320], sy: { s: .015 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [240, 300], r: { w: 2.5 }, y: { s: 4, u: -3 } },
  { on: ['道具-2', '手'], at: [155, 330], x: { w2: 8, s: 16 }, y: { w2: -4, s: 3 }, r: { w2: 3.5 } },
  { on: '前景>*', fx: 'flash', sig: 's', x: { s: 16 }, y: { s: 3 } }] };

// 读书：一页一页翻过去
Sticker.spec.read = { name: '读书', sub: '今天 20 分钟 · 连续 6 天', words: ['1 页', '2 页', '3 页'], snd: 'page', hit: .3, beat: .6, tracks: [
  { on: ['身体'], name: 'body', at: [260, 435], sy: { s: .015 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [230, 330], r: { w: -2.5 }, y: { s: 2, u: -3 } },
  { on: '前景>0', at: [292, 440], sx: { f: -1.88 }, y: { a: -3 } },
  { on: '手>0>3,4,5', at: [395, 345], x: { a: -5 }, y: { a: -3 } }] };

// 早睡：盖着被子一呼一吸，z 一个个飘上去
Sticker.spec.sleep = { name: '早睡', sub: '晚安 · 连续 4 天', words: ['z', 'z', 'Z'], snd: 'snore', hit: .12, beat: .62, tracks: [
  { on: ['头', '五官', '手'], name: 'head', at: [240, 310], sx: { s: .03 }, sy: { s: .055 }, y: { s: -3 } },
  { on: '道具-2', at: [250, 497], sy: { s: .05 } },
  { on: '前景>0,1,2', fx: 'pop', d: [20, -36], step: .33 },
  { on: '前景>3', r: { w: 7 } }] };

// 收拾房间：左手扫把、右手掸子一起忙
Sticker.spec.tidy = { name: '收拾房间', sub: '本周第 3 次 · 连续 2 周', words: ['扫', '扫', '扫'], snd: 'sweep', hit: .2, beat: .5, tracks: [
  { on: ['身体', '身体-2>0>6,7'], name: 'body', at: [270, 412], r: { w: 2 }, sy: { s: -.015, q: .02 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [250, 300], r: { w: -2 }, y: { s: 2, u: -3 } },
  { on: ['身体-2>0>1,3,4,5', '手>0>1,2'], in: 'body', at: [175, 318], r: { w: 9 } },
  { on: ['身体-2>0>2,8', '手>0>0'], in: 'body', at: [352, 322], r: { w2: 7 } },
  { on: '身体-2>0>0', in: 'body', at: [372, 300], r: { w: 5 } },
  { on: '道具', x: { w: -6 }, y: { a: -8 }, r: { w: 22 } },
  { on: '前景>*', fx: 'tw' }] };

// 跑步：原地一颠一颠地跑，汗往后甩
Sticker.spec.run = { name: '跑步', sub: '本周第 2 次 · 连续 3 周', words: ['哒', '哒', '哒', '哒'], snd: 'step', hit: .5, beat: .4, n: 4, tracks: [
  { on: ['身体>0>2,3', '身体-2'], name: 'all', at: [230, 432], y: { a: -12 }, r: { w: 2.5 }, sy: { h: -.035, q: .02 } },
  { on: ['头', '五官', '道具>0>0,3,4'], name: 'head', in: 'all', at: [200, 300], y: { a: -3, h: 3 }, r: { w: -2 } },
  { on: '道具>0>1,2', in: 'head', at: [297, 172], r: { w2: 14 } },
  { on: '身体>0>1', in: 'all', at: [170, 300], r: { w: 16 } },
  { on: '身体>0>0', in: 'all', at: [282, 345], r: { w: -14 } },
  { on: '前景>3>*', fx: 'pop', d: [30, 0], step: .33, env: 'flat' },
  { on: '前景>0,1,2', fx: 'pop', d: [16, -16], step: .3 }] };

// 早起：闹钟叮铃铃地响，一爪拍下去
Sticker.spec.wake = { name: '早起', sub: '7:00 起床 · 连续 5 天', words: ['叮铃', '叮铃', '啪'], pre: 'ring', snd: 'slap', hit: .64, beat: .5, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [370, 430], r: { a: -2, h: 2 }, sy: { a: -.02, h: .02, q: .02 } },
  { on: ['头', '五官', '道具'], name: 'head', in: 'body', at: [330, 330], y: { a: -3, h: 4, u: -4 }, r: { a: -2, h: 2 } },
  { on: '手', in: 'body', x: { a: 4 }, y: { a: -22, h: 9 } },
  { on: '道具-2>0', at: [170, 445], r: { w3: 4 }, sx: { h: .06 }, sy: { h: -.08 } },
  { on: '道具-2>1,2,3,4', fx: 'flash', sig: 'a' }] };

// 画画：笔在画布上一来一回
Sticker.spec.paint = { name: '画画', sub: '今天第 1 次 · 连续 7 天', words: ['涂', '涂', '涂'], snd: 'brush', hit: .25, beat: .54, tracks: [
  { on: ['身体'], name: 'body', at: [160, 425], sy: { s: .015 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [180, 330], r: { w: -3.5 }, y: { s: 3, u: -3 } },
  { on: ['道具-2>1', '手'], at: [165, 362], r: { w: -10 }, x: { w: 4 } }] };

// 记账：硬币一枚枚掉进小猪
Sticker.spec.save = { name: '记账', sub: '今天记了 3 笔 · 连续 8 天', words: ['+1', '+1', '+1'], snd: 'coin', hit: .64, beat: .5, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [350, 430], sy: { h: -.02, q: .02 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [330, 330], y: { h: 3, u: -3 }, r: { a: -1.5 } },
  { on: ['道具', '手'], at: [165, 425], sx: { h: .05 }, sy: { h: -.07 } },
  { on: '前景>0', fx: 'pop', d: [0, 46], step: 0, env: 'flat', ph: -.36, burst: 0 },
  { on: '前景>1,2', y: { w: -5 }, r: { w: 8 } },
  { on: '前景>3,4', fx: 'tw' }] };

// 洗澡：两只爪搓泡泡，肥皂泡往上飘
Sticker.spec.bath = { name: '洗澡', sub: '洗香香 · 连续 6 天', words: ['搓', '搓', '搓'], snd: 'bubble', hit: .2, beat: .5, cut: 1, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [250, 500], sy: { s: .012 } },
  { on: ['头', '五官', '道具>0,1,2'], name: 'head', in: 'body', at: [250, 340], r: { w: 2.2 }, y: { s: 2, u: -3 } },
  { on: '手>0>0', x: { w: -9 }, y: { w2: -4 } },
  { on: '手>0>1', x: { w: 9 }, y: { w2: -4 } },
  { on: '道具>3,4,5,6,7,8,9,10,11,12', sx: { s: .1, u: .06 }, sy: { s: .1, u: .06 } },
  { on: '前景>0,1,2,3,4,5', fx: 'pop', d: [0, -34], step: .17, env: 'flat' },
  { on: '前景>6', y: { s: -7 } }] };

// 吃药：胶囊往嘴里一送，咕咚咽下去
Sticker.spec.pill = { name: '吃药', sub: '今天第 2 次 · 连续 14 天', words: ['啊', '呜', '咕咚'], snd: 'pill', hit: .64, end: 'gulp', beat: .5, cut: 1, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [330, 500], sy: { a: -.012, h: .015, q: .02 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [280, 400], y: { a: -3, h: 4, u: -4 }, r: { a: 2, h: -2 } },
  { on: ['手', '道具>3'], in: 'body', x: { a: 12, h: -7 }, y: { a: 9, h: -6 } },
  { on: '道具>2', y: { a: -9 }, r: { w: 25 } },
  { on: '道具>0', at: [92, 497], r: { h: -2.5 } }] };

// 拉伸：整只往上抻，一下比一下舒服
Sticker.spec.stretch = { name: '拉伸', sub: '今天第 1 次 · 连续 3 天', words: ['嗯~', '嗯~', '哈~'], snd: 'stretch', hit: .15, beat: .62, cut: 1, tracks: [
  { on: ['身体', '手'], name: 'body', at: [250, 470], sx: { s: -.03 }, sy: { s: .07, u: .02 }, r: { s: 2.5 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [230, 420], r: { s: -3 }, y: { s: -3 } },
  { on: '前景>*', in: 'body', fx: 'flash', sig: 's', x: { s: 5 }, y: { s: -6 } }] };

// 浇花：壶一歪，水珠落下去，小花精神起来
Sticker.spec.water = { name: '浇花', sub: '本周第 2 次 · 连续 4 周', words: ['哗', '哗', '哗'], snd: 'water', hit: .15, beat: .54, tracks: [
  { on: ['身体'], name: 'body', at: [370, 376], sy: { s: .015 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [320, 230], r: { s: -3 }, y: { s: 2, u: -3 } },
  { on: ['身体-2', '手'], in: 'body', at: [385, 275], r: { s: -7 } },
  { on: '前景>*', fx: 'pop', d: [-4, 34], step: .25, env: 'flat' },
  { on: '道具', at: [183, 488], sy: { s: .05, u: .07 }, r: { w: 3 } }] };

// 上班打卡（签到、下班打卡也用它）：大爪往打卡机上一按，滴——
Sticker.spec.punch = { name: '上班打卡', sub: '09:00 准时 · 连续 5 天', words: ['滴', '滴', '滴'], snd: 'beep', hit: .64, beat: .5, tracks: [
  { on: ['身体', '身体-2'], name: 'body', at: [350, 443], sy: { a: -.02, h: .02, q: .02 }, r: { a: 1.5, h: -1.5 } },
  { on: ['头', '五官'], name: 'head', in: 'body', at: [360, 330], y: { a: -3, h: 4, u: -4 }, r: { h: -2 } },
  { on: '手', in: 'body', at: [300, 340], x: { a: 14, h: -8 }, y: { a: -10, h: 6 }, sx: { h: .05 }, sy: { h: .05 } },
  { on: '道具', name: 'box', at: [150, 445], r: { h: -2.5 }, sy: { h: -.02 } },
  { on: '道具>0>4', sx: { h: .22, u: .1 }, sy: { h: .22, u: .1 } },
  { on: '前景>*', fx: 'flash', x: { h: -4 }, y: { h: -4 } }] };

// 护肤：两只爪轻轻拍脸
Sticker.spec.skin = { name: '护肤', sub: '今晚的也做了 · 连续 10 天', words: ['拍', '拍', '拍'], snd: 'pat', hit: .64, beat: .46, cut: 1, tracks: [
  { on: ['身体'], name: 'body', at: [230, 500], sy: { s: .012 } },
  { on: ['头', '五官', '道具>0,1,2,3,4'], name: 'head', in: 'body', at: [250, 400], r: { w: 2 }, sx: { h: -.03 }, sy: { h: .015 }, y: { u: -3 } },
  { on: '手>0,1', in: 'head', x: { a: -17, h: 6 }, y: { a: 4 } },
  { on: '手>2,3', in: 'head', x: { a: 17, h: -6 }, y: { a: -4 } },
  { on: '前景>*', fx: 'tw' }] };
