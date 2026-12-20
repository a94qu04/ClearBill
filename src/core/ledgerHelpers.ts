const APPROX_RATE_TO_TWD: Record<string, number> = {
  TWD: 1,
  JPY: 0.21,
  USD: 32,
  KRW: 0.023,
  EUR: 34.5,
  HKD: 4.1,
  AUD: 21,
  GBP: 40.5,
  SGD: 24,
  THB: 0.93,
  CNY: 4.45,
  CAD: 23.2,
  VND: 0.00126,
  IDR: 0.002,
  PHP: 0.55,
  MYR: 7.2,
  CHF: 36.5,
  NZD: 19.2,
  MOP: 3.98,
  INR: 0.38,
}

export function getSuggestedExchangeRate(from: string, to: string): number | null {
  const f = from.trim().toUpperCase()
  const tCode = to.trim().toUpperCase()
  if (!f || !tCode) return null
  if (f === tCode) return 1
  const fromInTwd = APPROX_RATE_TO_TWD[f]
  const toInTwd = APPROX_RATE_TO_TWD[tCode]
  if (fromInTwd && toInTwd) {
    const ratio = fromInTwd / toInTwd
    const rounded =
      ratio < 0.01 ? Number(ratio.toPrecision(6)) : Number(ratio.toFixed(4))
    return Number.isFinite(rounded) && rounded > 0 ? rounded : 1
  }
  return null
}

/**
 * 依據原價套用選填之服務費 % 與刷卡手續費 %（兩者可獨立套用或依序疊加），
 * 並按目標幣別小數位數四捨五入，確保反覆切換 % 數時永遠從原價精準重算。
 */
export function applyPercentFees(
  baseAmount: number,
  serviceFeePercent: number | null,
  fxFeePercent: number | null,
  decimals = 0,
): number {
  if (!Number.isFinite(baseAmount) || baseAmount <= 0) return 0
  let total = baseAmount
  if (
    typeof serviceFeePercent === 'number' &&
    Number.isFinite(serviceFeePercent) &&
    serviceFeePercent > 0
  ) {
    total *= 1 + serviceFeePercent / 100
  }
  if (
    typeof fxFeePercent === 'number' &&
    Number.isFinite(fxFeePercent) &&
    fxFeePercent > 0
  ) {
    total *= 1 + fxFeePercent / 100
  }
  const factor = 10 ** Math.max(0, decimals)
  return Math.round(total * factor) / factor
}

/**
 * 計算兩項百分比依商業複利依序疊加後的有效總加成百分比
 * 例如：服務費 10% ＋ 泰國 VAT 7% ➔ (1.10 × 1.07 - 1) × 100 = 17.7%
 */
export function computeEffectiveCompoundFeePercent(
  serviceFeePercent: number | null,
  fxFeePercent: number | null,
): number {
  let multiplier = 1
  if (
    typeof serviceFeePercent === 'number' &&
    Number.isFinite(serviceFeePercent) &&
    serviceFeePercent > 0
  ) {
    multiplier *= 1 + serviceFeePercent / 100
  }
  if (
    typeof fxFeePercent === 'number' &&
    Number.isFinite(fxFeePercent) &&
    fxFeePercent > 0
  ) {
    multiplier *= 1 + fxFeePercent / 100
  }
  return Number(((multiplier - 1) * 100).toFixed(2))
}

/** HTML date input 4 碼年份下限與上限（強制瀏覽器將年份欄位鎖定為 4 位數） */
export const ISO_DATE_MIN = '0001-01-01'
export const ISO_DATE_MAX = '9999-12-31'

/**
 * 將日期輸入值中的年份限制為最多 4 碼（避免瀏覽器允許輸入 5~6 碼年份導致格式異常或驗證失敗）。
 * 例如 "20261-05-01" → "2026-05-01"；空字串與已符合 4 碼格式者原樣回傳。
 */
export function clampIsoDateYearToFourDigits(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const match = /^(\d{5,})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return trimmed
  const [, year = '', month = '', day = ''] = match
  return `${year.slice(0, 4)}-${month}-${day}`
}

export function getTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getCurrentTimeHHmm(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** 萬用日期比對：搜尋輸入中的 "-"、"/"、"."、全形符號與不補零日期全部通用 */
export function matchesDateQuery(isoDate: string, rawQuery: string): boolean {
  const normalizedQuery = rawQuery
    .trim()
    .toLowerCase()
    .replace(/[/.．／－]/g, '-')

  if (!normalizedQuery) return false

  const [y = '', m = '', d = ''] = isoDate.split('-')
  const mNoZero = m ? String(Number(m)) : ''
  const dNoZero = d ? String(Number(d)) : ''

  const variants = [
    isoDate,
    `${y}-${mNoZero}-${dNoZero}`,
    `${m}-${d}`,
    `${mNoZero}-${dNoZero}`,
    `${y}${m}${d}`,
    `${m}${d}`,
  ]

  return variants.some((variant) => variant.toLowerCase().includes(normalizedQuery))
}

const WINDOWS_RESERVED_FILENAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** 清理檔名中的不安全字元（供匯出 JSON / CSV 使用） */
export function sanitizeExportFilename(name: string): string {
  const cleaned = truncateUtf16Safely(
    name
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '-')
      .replace(/^\.+|\.+$/g, ''),
    48,
  ).replace(/\.+$/g, '')
  if (!cleaned) return 'clearbill-project'
  return WINDOWS_RESERVED_FILENAME_RE.test(cleaned) ? `_${cleaned}` : cleaned
}

/**
 * 依字形叢集（Grapheme Cluster）安全截斷字串，確保結果 UTF-16 長度不超過 maxCodeUnits，
 * 避免將複合 Emoji（如 👨‍👩‍👧‍👦）或代理對（Surrogate Pair）從中間劈斷產生破圖亂碼。
 */
export function truncateUtf16Safely(text: string, maxCodeUnits: number): string {
  if (!text || maxCodeUnits <= 0) return ''
  if (text.length <= maxCodeUnits) return text
  const graphemes = splitGraphemes(text)
  let out = ''
  for (const g of graphemes) {
    if (out.length + g.length > maxCodeUnits) break
    out += g
  }
  return out
}

/**
 * 匯率精準度正規化：極小匯率（< 0.01，如 VND→USD）採 6 位有效數字避免 .toFixed(6) 歸零，
 * 一般匯率則保留至小數點後 6 位。
 */
export function roundExchangeRatePrecision(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return Number.NaN
  return raw < 0.01 ? Number(raw.toPrecision(6)) : Number(raw.toFixed(6))
}

/**
 * 依字形叢集（Grapheme Cluster）安全拆字，避免將 Emoji（如 😀、🇯🇵、👨‍👩‍👧）劈成破圖亂碼
 */
export function splitGraphemes(text: string): string[] {
  if (!text) return []
  try {
    const IntlWithSeg = Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity?: 'grapheme' | 'word' | 'sentence' },
      ) => { segment(input: string): Iterable<{ segment: string }> }
    }
    if (typeof IntlWithSeg.Segmenter === 'function') {
      const seg = new IntlWithSeg.Segmenter(undefined, { granularity: 'grapheme' })
      return Array.from(seg.segment(text), (item) => item.segment)
    }
  } catch {
    // 降級為 code point 拆字
  }
  return Array.from(text)
}

/**
 * 取得字串第一個完整字形叢集（供頭像縮寫使用，完整支援 Emoji 與多碼點字元）
 */
export function getFirstGrapheme(text: string, fallback = '?'): string {
  const trimmed = text.trim()
  if (!trimmed) return fallback
  const first = splitGraphemes(trimmed)[0]
  return first ? first.toUpperCase() : fallback
}

/**
 * 正規化大頭貼自訂顯示文字（保留最多 2 個完整字形叢集，空字串回傳 undefined）
 */
export function normalizeAvatarText(raw?: string | null): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const normalized = truncateUtf16Safely(
    splitGraphemes(trimmed).slice(0, 2).join(''),
    16,
  )
  return normalized || undefined
}

/**
 * 取得大頭貼顯示文字：若有自訂顯示文字則取最多 2 個字形叢集，否則回退名稱首字
 */
export function getAvatarDisplayText(
  name: string,
  customText?: string | null,
  fallback = '?',
): string {
  const normalized = normalizeAvatarText(customText)
  if (normalized) return normalized
  return getFirstGrapheme(name, fallback)
}

/**
 * 產生排序後的幣別下拉選單清單與標記文字：
 * 1. 記帳幣別固定列第一項並標記
 * 2. 結帳幣別（若與記帳幣別不同）固定列第二項並標記
 * 3. 其餘保留目前選中幣別與常用幣別清單
 */
export function buildOrderedCurrencyOptions(params: {
  baseCurrency: string
  settlementCurrency: string
  availableCurrencies: string[]
  extraCurrencies?: Array<string | null | undefined>
  tags: {
    base: string
    settlement: string
    both: string
  }
}): { currencies: string[]; labels: Record<string, string> } {
  const baseCur = params.baseCurrency.trim().toUpperCase()
  const settleCur = params.settlementCurrency.trim().toUpperCase() || baseCur
  const currencies: string[] = []

  const pushUnique = (code: string | null | undefined) => {
    if (!code) return
    const normalized = code.trim().toUpperCase()
    if (normalized && !currencies.includes(normalized)) {
      currencies.push(normalized)
    }
  }

  pushUnique(baseCur)
  pushUnique(settleCur)
  for (const extra of params.extraCurrencies ?? []) {
    pushUnique(extra)
  }
  for (const code of params.availableCurrencies) {
    pushUnique(code)
  }

  const labels: Record<string, string> = {}
  for (const code of currencies) {
    if (code === baseCur && code === settleCur) {
      labels[code] = `${code} · ${params.tags.both}`
    } else if (code === baseCur) {
      labels[code] = `${code} · ${params.tags.base}`
    } else if (code === settleCur) {
      labels[code] = `${code} · ${params.tags.settlement}`
    } else {
      labels[code] = code
    }
  }

  return { currencies, labels }
}

/** 依目前日期產生緊湊標題列日期膠囊文字（今年省去年份避免標題列擁擠） */
export function formatCompactHeaderDate(
  isoDate: string,
  todayIso: string,
  todayLabel: string,
  time?: string,
): string {
  const trimmedTime = time?.trim() && time.trim() !== '00:00' ? time.trim() : ''
  if (!isoDate || isoDate === todayIso) {
    return trimmedTime ? `${todayLabel} ${trimmedTime}` : todayLabel
  }
  const todayYear = todayIso.slice(0, 4)
  const parts = isoDate.split('-')
  const dateLabel =
    parts.length === 3 && parts[0] === todayYear
      ? `${parts[1]}/${parts[2]}`
      : isoDate.replace(/-/g, '/')
  return trimmedTime ? `${dateLabel} ${trimmedTime}` : dateLabel
}

/**
 * 將份數權重修正為最接近的 0.5 倍數（大於等於 0），並回報是否經過修正。
 */
export function snapWeightToHalfStep(raw: number): {
  value: number
  adjusted: boolean
} {
  if (!Number.isFinite(raw) || raw < 0) {
    return { value: 0, adjusted: Number.isFinite(raw) && raw < 0 }
  }
  const doubled = raw * 2
  const roundedDoubled = Math.round(doubled)
  const snapped = Math.max(0, roundedDoubled / 2)
  const adjusted = Math.abs(doubled - roundedDoubled) > 1e-6
  return { value: snapped, adjusted }
}

/**
 * 份數按 +/- 按鈕步進後，修正為最接近的 0.5 倍數（大於等於 0）。
 */
export function stepWeightToHalfStep(current: number, delta: number): number {
  const safe = Number.isFinite(current) && current >= 0 ? current : 0
  const nextRaw = safe + delta
  if (nextRaw <= 0) return 0
  return Math.max(0, Math.round(nextRaw * 2) / 2)
}
