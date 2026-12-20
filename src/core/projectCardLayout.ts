export const HOME_PROJECT_CARD_LAYOUTS = [
  '1x1',
  '1x2',
  '2x1',
  '2x2',
  '1xn',
  '2xn',
] as const

export type HomeProjectCardLayout = (typeof HOME_PROJECT_CARD_LAYOUTS)[number]

export const DEFAULT_HOME_PROJECT_CARD_LAYOUT: HomeProjectCardLayout = '2x1'

export const HOME_CARD_LAYOUT_STORAGE_KEY = 'clearbill_home_card_layout'

export interface HomeProjectCardLayoutMeta {
  id: HomeProjectCardLayout
  /** 每列顯示張數（1 欄或 2 欄） */
  columns: 1 | 2
  /** 最多顯示列數（null 表示顯示全部） */
  rows: 1 | 2 | null
  /** 最多顯示張數（null 表示不限張數） */
  maxItems: number | null
  /** 顯示用規格標籤（如 1×1、2×n） */
  label: string
}

const LAYOUT_META_MAP: Record<HomeProjectCardLayout, HomeProjectCardLayoutMeta> =
  {
    '1x1': { id: '1x1', columns: 1, rows: 1, maxItems: 1, label: '1×1' },
    '1x2': { id: '1x2', columns: 1, rows: 2, maxItems: 2, label: '1×2' },
    '2x1': { id: '2x1', columns: 2, rows: 1, maxItems: 2, label: '2×1' },
    '2x2': { id: '2x2', columns: 2, rows: 2, maxItems: 4, label: '2×2' },
    '1xn': { id: '1xn', columns: 1, rows: null, maxItems: null, label: '1×n' },
    '2xn': { id: '2xn', columns: 2, rows: null, maxItems: null, label: '2×n' },
  }

export const HOME_PROJECT_CARD_LAYOUT_OPTIONS: readonly HomeProjectCardLayoutMeta[] =
  HOME_PROJECT_CARD_LAYOUTS.map((id) => LAYOUT_META_MAP[id])

/** 容錯解析 localStorage 或外部傳入的專案小卡顯示模式（支援 x / * / ×） */
export function normalizeHomeProjectCardLayout(
  raw: unknown,
): HomeProjectCardLayout | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.trim().toLowerCase().replace(/[*×]/g, 'x')
  if ((HOME_PROJECT_CARD_LAYOUTS as readonly string[]).includes(normalized)) {
    return normalized as HomeProjectCardLayout
  }
  return null
}

/** 依據已儲存值回傳合法的專案小卡顯示模式，無效時回退預設 2x1 */
export function resolveHomeProjectCardLayout(
  saved: unknown,
): HomeProjectCardLayout {
  return (
    normalizeHomeProjectCardLayout(saved) ?? DEFAULT_HOME_PROJECT_CARD_LAYOUT
  )
}

/** 取得指定顯示模式的欄數、列數、上限與標籤 */
export function getHomeProjectCardLayoutMeta(
  layout: HomeProjectCardLayout,
): HomeProjectCardLayoutMeta {
  return LAYOUT_META_MAP[layout]
}

/** 依顯示模式計算首頁應呈現的專案小卡、是否顯示虛線新增框與隱藏數量 */
export function sliceVisibleHomeProjects<T>(
  projects: readonly T[],
  layout: HomeProjectCardLayout,
): {
  visibleProjects: T[]
  showAddCard: boolean
  hiddenCount: number
} {
  const { maxItems } = LAYOUT_META_MAP[layout]
  if (maxItems === null) {
    return {
      visibleProjects: [...projects],
      showAddCard: true,
      hiddenCount: 0,
    }
  }
  const visibleProjects = projects.slice(0, maxItems)
  return {
    visibleProjects,
    showAddCard: projects.length < maxItems,
    hiddenCount: Math.max(0, projects.length - visibleProjects.length),
  }
}
