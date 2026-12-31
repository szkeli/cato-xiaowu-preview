// 小屋网页预览用的假数据：不连任何真实服务，所有接口都在浏览器里回答。
// 数据是编的（日程、习惯、玩偶），只为了让每个画面都能点出来。
// 素材地址 ASSETS 由导出脚本换成实际位置；本机预览时由 server 的 files 映射到 mock 旁边的 素材当前/。

const ASSETS = globalThis.__CABIN_ASSETS__ ?? 'https://preview.local/cabin-assets'
const LOCAL_ASSETS = globalThis.__CABIN_ASSETS_DIR__ ?? '素材当前/'

const params = new URLSearchParams(globalThis.location?.search ?? '')
const pick = (name, fallback) => params.get(name) ?? fallback

// 大画面用哪一套样子：?look=black（默认，黑幕 + 字形 B 的标题）或 old（小程序线上的样子）。组件从本地存储里读。
// 习惯打卡的思路：?ck=stamp（默认，盖章）或 bless（小咪祝福：浅粉大字直接在黑幕上，不盖章；旧链接里的 plain 也是它）
try { globalThis.localStorage?.setItem('wxstorage:cabin:preview-checkin', JSON.stringify({ v: ['bless', 'plain'].includes(pick('ck', 'stamp')) ? pick('ck', 'stamp') : 'stamp' })) } catch {}
// 喝水视频（雀 12-31 的另一种思路）：?ckv=1 时喝水打卡放一段小视频，别的习惯照 ck 那一套
try { globalThis.localStorage?.setItem('wxstorage:cabin:preview-checkin-video', JSON.stringify({ v: pick('ckv', '0') === '1' ? '1' : '0' })) } catch {}
try { globalThis.localStorage?.setItem('wxstorage:cabin:preview-look', JSON.stringify({ v: pick('look', 'black') === 'old' ? 'old' : 'black' })) } catch {}
// 最近任务的排版：?rt=row（默认，一件一排）或 stack（时间在上、任务在下，原来的排法）
try { globalThis.localStorage?.setItem('wxstorage:cabin:preview-recent', JSON.stringify({ v: ['stack', 'bold'].includes(pick('rt', 'row')) ? pick('rt', 'row') : 'row' })) } catch {}
// 最近任务的任务名太长时：?lt=wrap（默认，最多两行）或 dots（一行 + 省略号）
try { globalThis.localStorage?.setItem('wxstorage:cabin:preview-recent-long', JSON.stringify({ v: pick('lt', 'wrap') === 'dots' ? 'dots' : 'wrap' })) } catch {}

let seq = 100
const id = (prefix) => `${prefix}_${(seq += 1)}`
const now = () => new Date()
const iso = (date = now()) => date.toISOString()
const body = (request) => (typeof request.data === 'string' ? JSON.parse(request.data || '{}') : request.data ?? {})
const lastPart = (url, back = 0) => new URL(url).pathname.split('/').filter(Boolean).at(-1 - back)

// ---------- 习惯 ----------

// 黑幕版通用的 10 张（别的习惯随机播）
const COMMON_ART = ['done', 'popper', 'trophy', 'gong', 'thumb', 'sparkler', 'dance', 'kick', 'flower', 'cheer']

const habits = [
  { recordId: 'h_water', title: '喝水', kind: 'habit', progress: { current: 3, target: 8, unit: '杯', completed: false } },
  { recordId: 'h_medicine', title: '吃维生素', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_words', title: '背单词', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_sport', title: '运动 30 分钟', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_poop', title: '拉粑粑', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_read', title: '睡前阅读', kind: 'recurring', progress: null },
  { recordId: 'h_sleep', title: '早睡', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_skin', title: '护肤', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
  { recordId: 'h_money', title: '记账', kind: 'habit', progress: { current: 0, target: 1, unit: null, completed: false } },
]

// ---------- 指令 ----------

const shortcuts = [
  { id: 's_habit', kind: 'habit', text: '习惯打卡', recordId: null, invalidReason: null, progress: null },
  { id: 's_recent', kind: 'recent_tasks', text: '最近任务', recordId: null },
  { id: 's_focus', kind: 'go_focus', text: '去专注', recordId: null },
  // 网页版里新加的：任务拆解（小程序线上没有）
  { id: 's_break', kind: 'text', text: '帮我把搬家拆一下', recordId: null },
  { id: 's_t1', kind: 'text', text: '10 分钟后提醒我喝水', recordId: null },
  { id: 's_t2', kind: 'text', text: '今天还剩什么安排', recordId: null },
  { id: 's_t3', kind: 'text', text: '我准备开始做事了', recordId: null },
]
let shortcutsVisible = true

function withProgress(shortcut) {
  if (shortcut.kind !== 'habit') return shortcut
  const habit = habits.find((item) => item.recordId === shortcut.recordId)
  return { ...shortcut, invalidReason: shortcut.recordId && !habit ? 'missing' : null, progress: habit?.progress ?? null }
}

// ---------- 最近任务 ----------

function clock(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** ?tasks=3（默认）、0、1、2、tomorrow（今天的都做完了）、mixed（今天和明天都有） */
function recentTasks() {
  const kind = pick('tasks', '3')
  // 傍晚以后和清早打开，就当现在是手机框上写的 9:41：不然示例会排到凌晨去
  const hour = new Date().getHours()
  const demoNow = hour >= 8 && hour < 18 ? Date.now() : new Date().setHours(9, 41, 0, 0)
  const at = (minutes) => new Date(Math.ceil((demoNow + minutes * 60_000) / 300_000) * 300_000)
  const today = (title, minutes, index) => {
    const start = at(minutes)
    return { recordId: `t_${index}`, title, startAt: iso(start), timeText: clock(start), minutesLeft: Math.round((start - demoNow) / 60_000) }
  }
  const later = (title, time, index) => ({ recordId: `t_${index}`, title, startAt: null, timeText: `明天 ${time}`, minutesLeft: null })
  const all = [today('交周报', 40, 1), today('和设计对一下详情页', 150, 2), today('取快递', 260, 3)]
  if (kind === 'memo') {
    return [
      { ...today('陪妈妈去医院复查', 40, 1), memo: '带上医保卡和检查单，先到三楼取号，记得问药还要吃多久' },
      { ...today('买周末露营要用的东西', 150, 2), memo: '露营灯、防潮垫、一次性餐具，再买两大瓶水和一点水果' },
      { ...today('收拾换季的衣服', 260, 3), memo: '厚外套送去干洗，毛衣叠好放进收纳箱，不穿的挑出来捐掉' },
    ]
  }
  if (kind === 'long') {
    return [
      { ...today('带爸妈去医院做体检，顺便把上次的药一起开好', 40, 1), memo: '带上医保卡和检查单，先到三楼取号，记得问药还要吃多久' },
      { ...today('去超市买周末露营要用的东西和路上吃的零食', 150, 2), memo: '露营灯、防潮垫、一次性餐具，再买两大瓶水和一点水果' },
      { ...today('收拾换季的衣服，把冬天的厚外套送去干洗', 260, 3), memo: '毛衣叠好放进收纳箱，不穿的挑出来捐掉' },
    ]
  }
  if (kind === 'five') {
    return [
      today('交周报', 40, 1),
      { ...today('陪妈妈去医院复查', 110, 2), memo: '带上医保卡和检查单，先到三楼取号' },
      today('去超市买周末露营要用的东西和路上吃的零食', 200, 3),
      today('取快递', 290, 4),
      { ...today('收拾换季的衣服', 350, 5), memo: '厚外套送去干洗，不穿的挑出来捐掉' },
    ]
  }
  if (kind === 'tomorrow') return [later('晨会', '09:30', 1), later('给妈妈打电话', '12:30', 2)]
  if (kind === 'mixed') return [all[0], later('晨会', '09:30', 2), later('体检', '14:00', 3)]
  return all.slice(0, Math.max(0, Math.min(3, Number(kind) || 0)))
}

// ---------- 专注 ----------

let preset = { mode: 'pomodoro', focusMinutes: 25, restMinutes: 5, label: '', labelId: null, sceneKey: null }
const labels = [{ id: 'l_work', name: '工作' }, { id: 'l_study', name: '学习' }, { id: 'l_read', name: '阅读' }]
let session = null

function attempt(phase) {
  return {
    phase,
    startedAt: iso(),
    pausedAt: null,
    pausedSeconds: 0,
    effectiveSeconds: 0,
    focusMinutesSnapshot: session.focusMinutes,
    restMinutesSnapshot: session.restMinutes,
  }
}

function elapsed(current) {
  const end = current.pausedAt ? Date.parse(current.pausedAt) : Date.now()
  return Math.max(0, Math.round((end - Date.parse(current.startedAt)) / 1000) - current.pausedSeconds)
}

function begin(phase) {
  session.currentAttempt = attempt(phase)
  session.currentAttemptId = id('a')
  session.status = phase === 'focus' ? 'running' : 'resting'
  const minutes = phase === 'focus' ? session.focusMinutes : session.restMinutes
  session.autoTransitionAt = session.mode === 'pomodoro' || phase === 'rest' ? iso(new Date(Date.now() + minutes * 60_000)) : null
}

function settle() {
  const current = session.currentAttempt
  if (!current || current.phase !== 'focus') return 0
  const seconds = elapsed(current)
  current.effectiveSeconds = seconds
  session.totalFocusSeconds += seconds
  return seconds
}

function startSession(draft) {
  session = {
    id: id('f'),
    recordId: draft.recordId ?? null,
    recordAssociationCandidateId: null,
    labelId: draft.labelId ?? null,
    titleSnapshot: draft.label || '专注',
    linkedRecordTitle: null,
    linkedRecordAvailable: false,
    linkedRecordCompleted: false,
    linkedRecordAssociated: false,
    linkedRecordState: 'none',
    mode: draft.mode,
    status: 'running',
    stateVersion: 0,
    resultType: null,
    focusMinutes: draft.focusMinutes,
    restMinutes: draft.restMinutes,
    currentAttemptId: null,
    totalFocusSeconds: 0,
    successfulFocusAttempts: 0,
    completionSource: null,
    messagesUnlockedAt: null,
    startedAt: iso(),
    autoTransitionAt: null,
    resultAt: null,
    updatedAt: iso(),
    currentAttempt: null,
  }
  begin('focus')
  return session
}

function actOnSession(action, input) {
  if (!session) return { status: 404, data: { error: 'focus_session_not_found' } }
  const current = session.currentAttempt
  if (action === 'pause' && current && !current.pausedAt) {
    current.pausedAt = iso()
    session.status = 'paused'
  } else if (action === 'resume' && current?.pausedAt) {
    current.pausedSeconds += Math.round((Date.now() - Date.parse(current.pausedAt)) / 1000)
    current.pausedAt = null
    session.status = current.phase === 'focus' ? 'running' : 'resting'
    if (session.autoTransitionAt) {
      const minutes = current.phase === 'focus' ? session.focusMinutes : session.restMinutes
      session.autoTransitionAt = iso(new Date(Date.parse(current.startedAt) + (minutes * 60 + current.pausedSeconds) * 1000))
    }
  } else if (action === 'complete-phase') {
    if (current?.phase === 'focus') {
      settle()
      session.successfulFocusAttempts += 1
      if (session.mode === 'pomodoro') begin('rest')
      else finish('stopwatch_success', 'stopwatch_limit')
    } else finish('rest_finished', 'rest_timeout')
  } else if (action === 'continue') {
    session.resultType = null
    session.resultAt = null
    begin('focus')
  } else if (action === 'end') {
    const seconds = settle()
    const enough = session.mode === 'stopwatch' ? seconds >= 60 : seconds >= session.focusMinutes * 60
    if (enough) session.successfulFocusAttempts += 1
    const kept = session.successfulFocusAttempts > 0
    finish(`${session.mode}_${kept ? 'success' : 'failed'}`, 'manual')
  } else if (action === 'close') {
    session.status = 'closed'
  } else if (action === 'details') {
    if (input.label !== undefined) session.titleSnapshot = input.label || '专注'
    if (input.labelId !== undefined) session.labelId = input.labelId
  }
  session.stateVersion += 1
  session.updatedAt = iso()
  const result = { session: structuredClone(session) }
  if (session.status === 'closed') session = null
  return result
}

function finish(resultType, source) {
  session.status = 'result'
  session.resultType = resultType
  session.completionSource = source
  session.resultAt = iso()
  session.autoTransitionAt = null
}

// ---------- 玩偶 ----------

const plushes = [
  { id: 'p_chef', skuCode: 'MAGIC', name: '咪味魔法', sceneKey: 'chef', codeTail: '7K2Q', boundAt: '2026-12-20T08:00:00.000Z', shortcutId: 's_habit' },
  { id: 'p_bath', skuCode: 'BATH', name: '元气出浴', sceneKey: 'bath', codeTail: 'M4XD', boundAt: '2026-12-24T08:00:00.000Z', shortcutId: null },
]

let defaultScene = pick('home', 'desk')

function bootstrap() {
  return {
    uiVersion: 'cabin',
    assetsBaseUrl: ASSETS,
    voiceEnabled: true,
    realtimeVoiceEnabled: false,
    nfcTriggerEnabled: true,
    serviceStatus: 'active',
    serviceExpireAt: '2027-03-31T15:59:59.000Z',
    reach: 'reachable',
    defaultScene,
    unlockedScenes: ['desk', 'loft', 'bath', 'office', 'chef', 'read', 'crib', 'kitchen'],
    shortcuts: shortcuts.map(withProgress),
    shortcutsVisible,
    omamoriUnlocked: true,
  }
}

function trigger(request) {
  const input = body(request)
  const shortcut = shortcuts.find((item) => item.id === input.shortcutId) ?? shortcuts.find((item) => item.id === plushes[0].shortcutId)
  if (!shortcut) return { kind: 'error', status: 'rejected', reason: 'shortcut_missing', message: '这条指令不在了' }
  const split = shortcut.kind === 'text' && /把[「“"']?(.+?)[」”"']?(?:这件事)?拆/.exec(shortcut.text)
  if (split) return { kind: 'breakdown', status: 'done', title: split[1], steps: ['先站起来', '把要用的东西拿到手边', `只做 2 分钟「${split[1]}」`] }
  if (shortcut.kind === 'text') return { kind: 'text', status: 'accepted', reach: 'reachable' }
  if (shortcut.kind === 'recent_tasks') return { kind: 'recent_tasks', status: 'done', tasks: recentTasks() }
  if (shortcut.kind === 'go_focus') return { kind: 'go_focus', status: 'done', preset }
  if (shortcut.kind === 'omamori') return { kind: 'omamori', status: 'done' }
  const habit = habits.find((item) => item.recordId === shortcut.recordId)
  if (!habit) return { kind: 'habit', status: shortcut.recordId ? 'missing' : 'need_pick', title: null, progress: null, shortcutId: shortcut.id }
  if (habit.progress?.completed) return { kind: 'habit', status: 'already_done', title: habit.title, progress: habit.progress, shortcutId: shortcut.id }
  if (habit.progress) {
    habit.progress.current = Math.min(habit.progress.target, habit.progress.current + 1)
    habit.progress.completed = habit.progress.current >= habit.progress.target
  }
  return { kind: 'habit', status: 'done', title: habit.title, progress: habit.progress, shortcutId: shortcut.id }
}

const lastResults = new Map()

/** 本机预览从 server 的 /__file 读，导出的静态网页直接按地址读。放不了 AV1 的浏览器（多数 iPhone）换成 HEVC。 */
async function loadManifest() {
  const local = /^https:\/\/preview\.local\//.test(ASSETS)
  const response = await fetch(local ? `/__file?path=${encodeURIComponent(`${LOCAL_ASSETS}manifest.json`)}` : `${ASSETS}/manifest.json`, { cache: 'no-store' })
  const manifest = await response.json()
  const probe = document.createElement('video')
  const av1 = probe.canPlayType('video/mp4; codecs="av01.0.08M.10"') !== ''
  if (!av1) for (const scene of manifest.scenes) scene.video = scene.video.replace('/av1/', '/hevc/')
  // 黑幕版：换成 12-31 重做的 2D 动态表情包。五个定稿的类别各一张，别的习惯从 10 张通用的里随机挑
  if (pick('look', 'black') !== 'old' && manifest.checkIn) {
    // 表情包的白边：?line=1（默认，有白边）或 0（去掉白边的那一套，动作完全一样）
    const art = (name) => `checkin/${pick('line', '1') === '0' ? 'v2-noline' : 'v2'}/${name}.webp`
    Object.assign(manifest.checkIn, {
      water: [art('water')], poop: [art('poop')], medicine: [art('medicine')], sport: [art('sport')], study: [art('study')],
      common: COMMON_ART.map(art),
    })
    if (!local) for (const name of ['water', 'poop', 'medicine', 'sport', 'study']) new Image().src = `${ASSETS}/${art(name)}`   // 先拉下来，碰一下时不用等
  }
  return manifest
}

export default {
  page: 'pages/cabin/index',
  login: { code: 'preview' },
  files: /^https:\/\/preview\.local\//.test(ASSETS) ? { [`${ASSETS}/`]: LOCAL_ASSETS } : {},
  request: {
    [`GET ${ASSETS}/manifest.json`]: { data: loadManifest },
    'POST /api/auth/wechat/miniprogram/session': { authenticated: true, token: 'preview', expiresAt: '2099-01-01T00:00:00.000Z', uiVersion: 'cabin' },
    'POST /api/client/webview-ticket': { ticket: 'preview', expiresIn: 300 },

    'GET /api/cabin/bootstrap': { data: bootstrap },
    'PUT /api/cabin/scene': { data: (request) => { defaultScene = body(request).sceneKey; return {} } },
    'POST /api/cabin/trigger': {
      delay: 260,
      data: (request) => { const result = trigger(request); lastResults.set(body(request).requestId, result); return result },
    },
    'GET /api/cabin/trigger/*': { data: (request) => lastResults.get(lastPart(request.url)) ?? { kind: 'text', status: 'accepted', reach: 'reachable' } },
    'POST /api/cabin/voice': { delay: 900, data: { kind: 'text', status: 'accepted', reach: 'reachable' } },
    'GET /api/cabin/habits': { data: () => habits },

    'POST /api/cabin/shortcuts': {
      data: (request) => {
        const input = body(request)
        const shortcut = { id: id('s'), kind: input.kind, text: input.text ?? '', recordId: input.recordId ?? null }
        shortcuts.push(shortcut)
        return withProgress(shortcut)
      },
    },
    'PUT /api/cabin/shortcuts-visible': { data: (request) => { shortcutsVisible = Boolean(body(request).visible); return {} } },
    'PUT /api/cabin/shortcuts/*/plushes': {
      data: (request) => {
        const shortcutId = lastPart(request.url, 1)
        const chosen = new Set(body(request).plushIds ?? [])
        for (const plush of plushes) {
          if (chosen.has(plush.id)) plush.shortcutId = shortcutId
          else if (plush.shortcutId === shortcutId) plush.shortcutId = null
        }
        return plushes
      },
    },
    'PUT /api/cabin/shortcuts/*': {
      data: (request) => {
        const shortcut = shortcuts.find((item) => item.id === lastPart(request.url))
        const input = body(request)
        if (shortcut) Object.assign(shortcut, { kind: input.kind ?? shortcut.kind, text: input.text ?? shortcut.text, recordId: input.recordId ?? null })
        return withProgress(shortcut ?? {})
      },
    },
    'DELETE /api/cabin/shortcuts/*': {
      data: (request) => {
        const index = shortcuts.findIndex((item) => item.id === lastPart(request.url))
        if (index >= 0) shortcuts.splice(index, 1)
        return {}
      },
    },
    'GET /api/cabin/plushes': { data: () => plushes },
    'GET /api/cabin/focus-settings': { data: () => preset },
    'PUT /api/cabin/focus-settings': { data: (request) => { preset = { ...preset, ...body(request) }; return {} } },

    'GET /api/focus/entry': {
      data: () => (session
        ? { target: 'focus', session }
        : { target: 'focus_empty', label: preset.label, labelId: preset.labelId ?? undefined, mode: preset.mode, focusMinutes: preset.focusMinutes, restMinutes: preset.restMinutes }),
    },
    'GET /api/focus/active': { data: () => ({ session }) },
    'GET /api/focus/labels': { data: () => ({ labels }) },
    'GET /api/focus/candidates': { data: () => ({ candidates: [] }) },
    'POST /api/focus/conflicts/preview': { data: () => ({ conflicts: [] }) },
    'POST /api/focus/sessions/start': { data: (request) => ({ session: startSession(body(request)) }) },
    'POST /api/focus/sessions/*': { data: (request) => actOnSession(lastPart(request.url), body(request)) },
    'PUT /api/focus/sessions/*': { data: (request) => actOnSession(lastPart(request.url), body(request)) },

    'POST /api/nfc/resolve': { data: () => ({ state: 'mine', plush: plushes[0] }) },
    'POST /api/nfc/revealed': {},
    'POST /api/nfc/claim': {
      data: () => ({ ok: true, plush: plushes[0], grantedDays: 90, serviceExpireAt: '2027-03-31T15:59:59.000Z', newlyUnlocked: true, assetsBaseUrl: ASSETS }),
    },
  },
}
