// 设备尺寸、启动参数和共享状态。
const p = new URLSearchParams(location.search)
const [w, h] = (p.get('size') ?? '393x852').split('x').map(Number)
const notch = h / w > 1.9
const num = (k, d) => (p.has(k) ? Number(p.get(k)) : d)

export const cfg = {
  width: w,
  height: h,
  // 默认按 iPhone 14 Pro；没有刘海的小屏机型用 20 高的状态栏。
  statusBar: num('statusBar', notch ? 59 : 20),
  safeBottom: num('safeBottom', notch ? 34 : 0),
  keyboard: num('keyboard', 0),
  chrome: p.get('chrome') !== '0',
  notch,
  scene: num('scene', undefined),
  webview: p.get('webview') ?? 'placeholder',
  theme: p.get('theme') ?? 'light',
}
cfg.capsule = { top: cfg.statusBar + 4, height: 32, width: 87, right: cfg.width - 7, left: cfg.width - 94, bottom: cfg.statusBar + 36 }
cfg.navHeight = cfg.statusBar + 40
cfg.tabHeight = 49

/** 运行期共享：app 配置、mock、页面栈等，由 main.js 填充。 */
export const state = {
  app: null,
  appJson: {},
  mock: {},
  files: new Set(),
  filesLower: new Map(),
  launch: null,
  enter: null,
  currentPage: () => null,
}
