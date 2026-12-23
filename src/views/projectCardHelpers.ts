export interface ProjectCardAppearance {
  cardColor?: string
  cardCoverImage?: string
}

export interface ProjectMemberLike {
  id: string
  name: string
  avatarColor?: string
  avatarText?: string
  avatarImage?: string
  isPool?: boolean
}

export interface ProjectOwnerContext<T extends ProjectMemberLike> {
  members: T[]
  defaultPayerId?: string
  syncMeta?: {
    myMemberId?: string
  }
}

export function getHumanMembers<T extends ProjectMemberLike>(proj: {
  members: T[]
}): T[] {
  const humans = proj.members.filter((m) => !m.isPool)
  return humans.length > 0 ? humans : proj.members
}

/**
 * 解析專案所有人（本裝置認領成員優先，其次為真人預設墊付人，最後回退至第一位真人成員）
 */
export function resolveProjectOwnerMemberId<T extends ProjectMemberLike>(
  proj: ProjectOwnerContext<T>,
): string | undefined {
  const humans = getHumanMembers(proj)
  if (humans.length === 0) return undefined
  const humanIds = new Set(humans.map((m) => m.id))
  const myMemberId = proj.syncMeta?.myMemberId
  if (myMemberId && humanIds.has(myMemberId)) {
    return myMemberId
  }
  if (proj.defaultPayerId && humanIds.has(proj.defaultPayerId)) {
    return proj.defaultPayerId
  }
  return humans[0]?.id
}

/**
 * 將真人成員依「專案所有人置頂第一位」排序，供首頁與專案主卡頭像列統一顯示
 */
export function getOrderedHumanMembersForCard<T extends ProjectMemberLike>(
  proj: ProjectOwnerContext<T>,
): { members: T[]; ownerId: string | undefined } {
  const humans = getHumanMembers(proj)
  const ownerId = resolveProjectOwnerMemberId(proj)
  if (!ownerId) {
    return { members: humans, ownerId: undefined }
  }
  const ownerIdx = humans.findIndex((m) => m.id === ownerId)
  if (ownerIdx <= 0) {
    return { members: humans, ownerId }
  }
  const owner = humans[ownerIdx]
  const rest = humans.filter((_, idx) => idx !== ownerIdx)
  return { members: [owner, ...rest], ownerId }
}

/**
 * 格式化專案時間區段（YYYY-MM-DD → 精簡 YYYY/MM/DD 區間顯示）
 */
export function formatProjectDateRange(
  startDate?: string,
  endDate?: string,
): string {
  const start = startDate?.trim() || ''
  const end = endDate?.trim() || ''
  if (!start && !end) return ''
  const formatFull = (iso: string) => iso.replace(/-/g, '/')
  if (start && end) {
    if (start === end) return formatFull(start)
    if (start.slice(0, 4) === end.slice(0, 4)) {
      return `${formatFull(start)} – ${end.slice(5).replace(/-/g, '/')}`
    }
    return `${formatFull(start)} – ${formatFull(end)}`
  }
  if (start) return `${formatFull(start)} –`
  return `– ${formatFull(end)}`
}

export function getProjectCardStyle(
  proj: ProjectCardAppearance,
): Record<string, string> | undefined {
  if (proj.cardCoverImage) {
    return {
      backgroundImage: `url(${proj.cardCoverImage})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  if (proj.cardColor) {
    return {
      backgroundColor: proj.cardColor,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.22) 100%)',
    }
  }
  return undefined
}

export function hasCustomProjectCardBg(proj: ProjectCardAppearance): boolean {
  return Boolean(proj.cardCoverImage || proj.cardColor)
}

/** 判斷 6 碼 Hex 色票是否為高亮度淺色，供圖示底色文字反色使用 */
export function isLightHexColor(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}

/** 專案小卡與專案內橫幅共用之封面底色漸層樣式（有封面圖時回傳 undefined） */
export function getProjectCardCoverBgStyle(
  coverImage?: string,
  cardColor?: string,
): Record<string, string> | undefined {
  if (coverImage) return undefined
  if (cardColor) {
    return {
      backgroundColor: cardColor,
      backgroundImage:
        'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(16,24,36,0.45) 100%)',
    }
  }
  return undefined
}

/**
 * 依目前裝置視窗寬度計算「首頁 1×1 單欄小卡」、「首頁 2×1 雙欄小卡」與「專案內頂部主卡」實際呈現寬度（px），
 * 供外觀預覽精準還原當前裝置之真實比例。
 */
export function computeDevicePreviewCardWidths(viewportWidth: number): {
  homeCard1x1Width: number
  homeCard2x1Width: number
  homeCardWidth: number
  projectHeroWidth: number
} {
  const safeViewport = Math.max(320, Math.round(viewportWidth))
  if (safeViewport < 768) {
    // 手機：首頁專案區為全寬，1×1 為單欄全寬、2×1 為 2 欄 (gap 10px)，專案內頁為全寬
    const contentW = Math.max(280, Math.min(576, safeViewport) - 32)
    const homeCard1x1Width = Math.round(contentW)
    const homeCard2x1Width = Math.max(135, Math.round((contentW - 10) / 2))
    return {
      homeCard1x1Width,
      homeCard2x1Width,
      homeCardWidth: homeCard2x1Width,
      projectHeroWidth: Math.round(contentW),
    }
  }
  if (safeViewport < 1024) {
    // 平板：首頁專案區為全寬，1×1 為單欄全寬、2×1 為 2 欄 (gap 10px)，專案內頁為全寬
    const contentW = Math.min(768, safeViewport) - 32
    const homeCard1x1Width = Math.round(contentW)
    const homeCard2x1Width = Math.max(135, Math.round((contentW - 10) / 2))
    return {
      homeCard1x1Width,
      homeCard2x1Width,
      homeCardWidth: homeCard1x1Width,
      projectHeroWidth: Math.round(contentW),
    }
  }
  // 桌機：首頁專案區為 12 欄中之 5 欄 (gap 20px)，1×1 為單欄、2×1 為 2 欄 (gap 10px)，專案內頁為 max-w-5xl 全寬
  const contentW = Math.min(1024, safeViewport) - 32
  const homeSectionW = Math.round(((contentW - 20) * 5) / 12)
  const homeCard2x1Width = Math.max(135, Math.round((homeSectionW - 10) / 2))
  return {
    homeCard1x1Width: homeSectionW,
    homeCard2x1Width,
    homeCardWidth: homeSectionW,
    projectHeroWidth: Math.round(contentW),
  }
}

export const PROJECT_CARD_COVER_HEIGHT_MULTIPLIER = 2
export const DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX = 88

/**
 * 計算專案小卡與專案內標題之封面圖片高度（統一為「累計支出＋金額顯示」欄位高度的兩倍）
 */
export function computeProjectCardCoverHeight(
  expenseStatHeight: number,
  fallback = DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX,
): number {
  if (!Number.isFinite(expenseStatHeight) || expenseStatHeight <= 0) {
    return fallback
  }
  return Math.round(expenseStatHeight * PROJECT_CARD_COVER_HEIGHT_MULTIPLIER)
}

export interface ProjectCardStatLayoutMetrics {
  /** 統計區塊容器可用寬度（px） */
  containerWidth: number
  /** 並排時兩張統計小卡之間距（px） */
  gap: number
  /** 累計支出小卡完整顯示（不截斷、不遮住）所需最小寬度（px） */
  expenseStatNeededWidth: number
  /** 公費餘額小卡完整顯示（不截斷、不遮住）所需最小寬度（px） */
  poolStatNeededWidth: number
  /** 次像素安全緩衝（預設 2px） */
  safetyBuffer?: number
}

/**
 * 判斷專案小卡的「累計支出」與「公費餘額」是否能在目前寬度下並排顯示且互不遮擋／截斷。
 * 並排採等寬雙欄，每欄可用寬度為 (containerWidth - gap) / 2。
 */
export function canProjectCardStatsFitSideBySide(
  metrics: ProjectCardStatLayoutMetrics,
): boolean {
  const {
    containerWidth,
    gap,
    expenseStatNeededWidth,
    poolStatNeededWidth,
    safetyBuffer = 2,
  } = metrics
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return false
  if (
    !Number.isFinite(expenseStatNeededWidth) ||
    !Number.isFinite(poolStatNeededWidth) ||
    expenseStatNeededWidth <= 0 ||
    poolStatNeededWidth <= 0
  ) {
    return false
  }
  const safeGap = Number.isFinite(gap) && gap > 0 ? gap : 0
  const safeBuffer = Number.isFinite(safetyBuffer) && safetyBuffer > 0 ? safetyBuffer : 0
  const halfColumnWidth = (containerWidth - safeGap) / 2
  return (
    expenseStatNeededWidth + safeBuffer <= halfColumnWidth &&
    poolStatNeededWidth + safeBuffer <= halfColumnWidth
  )
}
