export type InAppBrowserKind =
  | 'line'
  | 'facebook'
  | 'instagram'
  | 'wechat'
  | 'threads'
  | 'other'

export interface InAppBrowserDetection {
  isInApp: boolean
  kind: InAppBrowserKind | null
  appName: string
}

/**
 * 偵測使用者是否正在 LINE / Facebook / Instagram / WeChat 等 App 內建瀏覽器中開啟
 * （內建瀏覽器往往阻擋 Google OAuth 彈窗、限制檔案下載，且本地儲存與 Safari/Chrome 隔離）
 */
export function detectInAppBrowser(userAgent?: string): InAppBrowserDetection {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '') ??
    ''

  if (!ua) {
    return { isInApp: false, kind: null, appName: '' }
  }

  if (/\bLine\//i.test(ua)) {
    return { isInApp: true, kind: 'line', appName: 'LINE' }
  }
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    return { isInApp: true, kind: 'facebook', appName: 'Facebook' }
  }
  if (/Instagram/i.test(ua)) {
    return { isInApp: true, kind: 'instagram', appName: 'Instagram' }
  }
  if (/MicroMessenger/i.test(ua)) {
    return { isInApp: true, kind: 'wechat', appName: 'WeChat' }
  }
  if (/Barcelona/i.test(ua)) {
    return { isInApp: true, kind: 'threads', appName: 'Threads' }
  }
  return { isInApp: false, kind: null, appName: '' }
}

export interface IosDetectionContext {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
}

/**
 * 偵測目前是否為 iOS / iPadOS 裝置（包含 iPadOS 13+ 桌面模式回報為 MacIntel 但具備多點觸控的情境）
 */
export function detectIosDevice(ctx: IosDetectionContext = {}): boolean {
  const ua =
    ctx.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '') ??
    ''
  if (!ua) return false

  if (/\b(iPhone|iPad|iPod)\b/i.test(ua)) {
    return true
  }

  const platform =
    ctx.platform ??
    (typeof navigator !== 'undefined' ? navigator.platform : '') ??
    ''
  const maxTouchPoints =
    ctx.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0) ??
    0

  const isIpadDesktopMode =
    (platform === 'MacIntel' || /\bMacintosh\b/i.test(ua)) && maxTouchPoints > 1
  return isIpadDesktopMode
}

export interface StandaloneCheckContext {
  matchMedia?: (query: string) => { matches: boolean }
  navigatorStandalone?: boolean
}

/**
 * 判斷目前是否已透過「加入主畫面」以 PWA 獨立視窗模式啟動
 */
export function isStandalonePwa(ctx: StandaloneCheckContext = {}): boolean {
  const matchMediaFn =
    ctx.matchMedia ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? (q: string) => window.matchMedia(q)
      : undefined)

  if (matchMediaFn?.('(display-mode: standalone)').matches) {
    return true
  }

  const navStandalone =
    ctx.navigatorStandalone ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { standalone?: boolean }).standalone
      : undefined)

  return navStandalone === true
}

export interface IosPwaPromptContext
  extends IosDetectionContext,
    StandaloneCheckContext {}

/**
 * 判斷是否應顯示「iOS 建議加入主畫面，避免超過 7 天資料被清除」提醒：
 * 僅在 iOS 裝置、非獨立 PWA 模式、且非社群 App 內建瀏覽器時顯示
 * （若在 LINE / FB / IG 內建瀏覽器，會優先顯示切換至外部瀏覽器的警示）
 */
export function shouldShowIosPwaInstallPrompt(
  ctx: IosPwaPromptContext = {},
): boolean {
  if (!detectIosDevice(ctx)) return false
  if (isStandalonePwa(ctx)) return false
  if (detectInAppBrowser(ctx.userAgent).isInApp) return false
  return true
}
