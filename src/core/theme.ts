export const APP_THEMES = ['light', 'dark', 'cute', 'glass'] as const

export type AppTheme = (typeof APP_THEMES)[number]

export const THEME_STORAGE_KEY = 'clearbill_theme'

const THEME_META_COLORS: Record<AppTheme, string> = {
  light: '#F2F2F7',
  dark: '#090B10',
  cute: '#FDF6E9',
  glass: '#DCE8F7',
}

/** 容錯解析 localStorage 或外部傳入的主題值 */
export function normalizeAppTheme(raw: unknown): AppTheme | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().toLowerCase()
  if ((APP_THEMES as readonly string[]).includes(trimmed)) {
    return trimmed as AppTheme
  }
  return null
}

/** 依據已儲存偏好與系統深色偏好決定初始主題 */
export function resolveInitialTheme(
  saved: unknown,
  prefersDark: boolean,
): AppTheme {
  const normalized = normalizeAppTheme(saved)
  if (normalized) return normalized
  return prefersDark ? 'dark' : 'light'
}

/** 判斷是否為深色系主題（用於 Tailwind dark: 變體與圖示對比） */
export function isDarkTheme(theme: AppTheme): boolean {
  return theme === 'dark'
}

/** 取得瀏覽器狀態列 theme-color */
export function getThemeMetaColor(theme: AppTheme): string {
  return THEME_META_COLORS[theme]
}

/** 解析 3 碼或 6 碼 Hex 色碼為 RGB 物件 */
export function parseHexColor(
  hex: string,
): { r: number; g: number; b: number } | null {
  const raw = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return {
      r: parseInt(raw[0] + raw[0], 16),
      g: parseInt(raw[1] + raw[1], 16),
      b: parseInt(raw[2] + raw[2], 16),
    }
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
    }
  }
  return null
}

/** 計算感知亮度（0–255），無法解析時回傳中性值 128 */
export function getHexLuminance(hex: string): number {
  const rgb = parseHexColor(hex)
  if (!rgb) return 128
  return (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000
}

/** 判斷是否為淺色背景（適合搭配深色文字／圖示） */
export function isLightHexColor(hex: string, threshold = 205): boolean {
  return getHexLuminance(hex) >= threshold
}

/**
 * 判斷是否為「預設純白／極淺中性色」（如支出預設 #ffffff）。
 * 深色模式下不應將純白混入卡片底色導致泛白；可愛風下可回退採用分類色呈現粉彩質感。
 */
export function isNeutralWhiteTint(hex: string): boolean {
  const rgb = parseHexColor(hex)
  if (!rgb) return false
  const maxChannel = Math.max(rgb.r, rgb.g, rgb.b)
  const minChannel = Math.min(rgb.r, rgb.g, rgb.b)
  return minChannel >= 240 && maxChannel - minChannel <= 12
}
