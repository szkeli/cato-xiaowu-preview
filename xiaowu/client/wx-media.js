// 音频播放、背景音频、录音。
import { state } from './config.js'

const AUDIO_EVENTS = ['Canplay', 'Play', 'Pause', 'Stop', 'Ended', 'TimeUpdate', 'Error', 'Waiting', 'Seeking', 'Seeked', 'Prev', 'Next']

/** 用静音 WAV 当录音结果，时长与实际按住时间一致，可以直接回放。 */
function silentWav(ms) {
  const rate = 8000
  const n = Math.max(1, Math.round(rate * ms / 1000))
  const v = new DataView(new ArrayBuffer(44 + n))
  const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  text(0, 'RIFF'); v.setUint32(4, 36 + n, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); text(36, 'data'); v.setUint32(40, n, true)
  new Uint8Array(v.buffer, 44).fill(128)
  return v.buffer
}

export function createMedia({ resolve, asyncApi, Fail, fs, ask, fire, safe }) {
  const live = new Set()

  function audio(background) {
    const a = new Audio()
    const on = Object.fromEntries(AUDIO_EVENTS.map((e) => [e, new Set()]))
    let src = ''
    let stopped = true
    let dead = false
    const bind = (t, name) => a.addEventListener(t, () => fire(on[name], {}))
    bind('canplay', 'Canplay'); bind('play', 'Play'); bind('ended', 'Ended'); bind('timeupdate', 'TimeUpdate'); bind('waiting', 'Waiting'); bind('seeking', 'Seeking'); bind('seeked', 'Seeked')
    a.addEventListener('pause', () => { if (!a.ended && !stopped) fire(on.Pause, {}) })
    a.addEventListener('error', () => { if (!src) return; console.warn(`[audio] 播放失败：${src}`); fire(on.Error, { errCode: 10001, errMsg: a.error?.message ?? 'play audio fail' }) })
    const play = () => {
      if (dead) { console.warn('[audio] 已经 destroy，不能再播放'); return }
      if (!src) { fire(on.Error, { errCode: -1, errMsg: 'src is empty' }); return }
      if (stopped && ctx.startTime) a.currentTime = ctx.startTime
      stopped = false
      a.play().catch((e) => { if (e.name !== 'AbortError' && e.name !== 'NotSupportedError') console.warn(`[audio] ${e.message}`) })
    }
    const ctx = {
      startTime: 0, autoplay: false, obeyMuteSwitch: true, title: '', epname: '', singer: '', coverImgUrl: '', webUrl: '', protocol: 'http', referrerPolicy: '',
      play, pause: () => a.pause(),
      stop: () => { stopped = true; a.pause(); a.currentTime = 0; fire(on.Stop, {}) },
      seek: (t) => { a.currentTime = t },
      destroy: () => { dead = true; stopped = true; a.pause(); a.removeAttribute('src'); src = ''; live.delete(ctx) },
    }
    const prop = (k, get, set) => Object.defineProperty(ctx, k, { get, set: set ?? (() => {}), enumerable: true })
    prop('src', () => src, (v) => {
      src = v ?? ''
      stopped = true
      if (!src) { a.removeAttribute('src'); return }
      a.src = resolve(src)
      if (background && !ctx.title) console.warn('[backgroundAudio] 真机要求先设置 title 再设置 src')
      if (background || ctx.autoplay) play()
    })
    prop('volume', () => a.volume, (v) => { a.volume = Math.min(1, Math.max(0, v)) })
    prop('loop', () => a.loop, (v) => { a.loop = Boolean(v) })
    prop('playbackRate', () => a.playbackRate, (v) => { a.playbackRate = v })
    prop('duration', () => a.duration || 0)
    prop('currentTime', () => a.currentTime, (v) => { a.currentTime = v })
    prop('paused', () => a.paused)
    prop('buffered', () => (a.buffered.length ? a.buffered.end(a.buffered.length - 1) : 0))
    for (const e of AUDIO_EVENTS) {
      ctx[`on${e}`] = (f) => { on[e].add(f) }
      ctx[`off${e}`] = (f) => { if (f) on[e].delete(f); else on[e].clear() }
    }
    live.add(ctx)
    return ctx
  }

  // ---- 录音：mock.recorder.result = success | fail | deny | interrupt ----
  const REC = ['Start', 'Stop', 'Pause', 'Resume', 'Error', 'FrameRecorded', 'InterruptionBegin', 'InterruptionEnd']
  const cbs = Object.fromEntries(REC.map((e) => [e, null]))
  const emit = (e, d = {}) => { console.info(`[recorder] on${e}${Object.keys(d).length ? ` ${JSON.stringify(d)}` : ''}`); safe(cbs[e], d) }
  const rec = { on: false, paused: false, start: 0, used: 0, timers: [] }
  const conf = () => ({ result: 'success', ...state.mock.recorder })
  const clear = () => { rec.timers.forEach(clearTimeout); rec.timers = [] }
  const elapsed = () => rec.used + (rec.paused ? 0 : performance.now() - rec.start)
  const limit = () => { clear(); rec.timers.push(setTimeout(finish, Math.max(0, rec.max - elapsed()))) }

  async function finish() {
    if (!rec.on) return
    const duration = Math.round(elapsed())
    rec.on = false
    clear()
    let data = silentWav(duration)
    let ext = 'wav'
    const file = conf().file
    if (file) { data = await (await fetch(`/__file?path=${encodeURIComponent(file)}`)).arrayBuffer(); ext = file.split('.').pop() }
    emit('Stop', { tempFilePath: fs.temp(data, ext), duration, fileSize: data.byteLength })
  }

  const interrupt = () => {
    if (!rec.on || rec.paused) return
    emit('InterruptionBegin')
    rec.used = elapsed()
    rec.paused = true
    clear()
    emit('Pause')
  }

  const manager = {
    start(o = {}) {
      setTimeout(async () => {
        const c = conf()
        if (rec.on) { emit('Error', { errMsg: 'operateRecorder:fail recorder is recording or paused' }); return }
        try { if (c.result === 'deny') throw new Fail('auth deny'); await ask('scope.record') } catch { emit('Error', { errMsg: 'operateRecorder:fail auth deny' }); return }
        if (c.result === 'fail') { emit('Error', { errMsg: `operateRecorder:fail ${c.message ?? 'start record fail'}` }); return }
        Object.assign(rec, { on: true, paused: false, used: 0, start: performance.now(), max: Math.min(600000, o.duration ?? 60000) })
        limit()
        emit('Start')
        if (c.result === 'interrupt') {
          setTimeout(() => {
            interrupt()
            if (c.resumeAfter !== undefined) setTimeout(() => emit('InterruptionEnd'), c.resumeAfter)
          }, c.after ?? 500)
        }
      }, conf().startDelay ?? 60)
    },
    stop() {
      if (!rec.on) { setTimeout(() => emit('Error', { errMsg: 'operateRecorder:fail recorder not start' })); return }
      setTimeout(finish, 30)
    },
    pause() { if (rec.on && !rec.paused) { rec.used = elapsed(); rec.paused = true; clear(); emit('Pause') } },
    resume() { if (rec.on && rec.paused) { rec.paused = false; rec.start = performance.now(); limit(); emit('Resume') } },
  }
  for (const e of REC) manager[`on${e}`] = (f) => { cbs[e] = f }

  let bg
  return {
    createInnerAudioContext: () => audio(false),
    getBackgroundAudioManager: () => (bg ??= audio(true)),
    getRecorderManager: () => manager,
    getAvailableAudioSources: asyncApi('getAvailableAudioSources', () => ({ audioSources: ['auto', 'buildInMic'] })),
    /** 供 __preview 使用，不属于 wx。 */
    __audio: { live, recorder: { interrupt, interruptionEnd: () => emit('InterruptionEnd'), state: rec } },
  }
}
