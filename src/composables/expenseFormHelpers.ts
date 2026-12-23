import { fromMinorUnits, toMinorUnits } from '@/core/currency'
import { getSuggestedExchangeRate, getTodayIso } from '@/core/ledgerHelpers'
import type { ParsedQuickIntakeResult } from '@/core/quickIntakeParser'
import type {
  FeeBreakdown,
  Project,
  ProjectMember,
  SplitConfig,
  Transaction,
} from '@/schemas/ledgerSchema'

export type ExpenseExchangeRateSource =
  | 'remembered'
  | 'live'
  | 'estimated'
  | 'saved'
  | 'custom'
  | 'missing'

export type ExpenseFormErrorKind = 'amount' | 'exchangeRate' | 'split' | 'submit'

export interface ExpenseFormSnapshotInput {
  txType: 'expense' | 'refund'
  amount: number | null
  feeBreakdown: FeeBreakdown | null
  currency: string
  exchangeRate: number | null
  categoryKey: string
  note: string
  date: string
  time: string
  links: string[]
  receiptCount: number
  splitConfig: SplitConfig | null
}

export interface ResolvedExchangeRate {
  rate: number | null
  source: 'remembered' | 'live' | 'estimated' | 'missing'
}

export interface InitialExpenseFormState {
  txType: 'expense' | 'refund'
  amount: number | null
  feeBreakdown: FeeBreakdown | null
  currency: string
  exchangeRate: number | null
  exchangeRateSource: ExpenseExchangeRateSource
  ratePanelExpanded: boolean
  categoryKey: string
  note: string
  date: string
  time: string
  links: string[]
  receiptImages: string[]
  photoPanelExpanded: boolean
  dateTimePanelExpanded: boolean
  splitPreset: SplitConfig | null
  splitDraftPreview: SplitConfig | null
  splitPanelExpanded: boolean
}

export interface ProjectSwitchFormPatch {
  currency: string
  exchangeRate: number | null
  exchangeRateSource: ExpenseExchangeRateSource
  ratePanelExpanded: boolean
  splitPreset: SplitConfig | null
  splitDraftPreview: SplitConfig | null
}

export interface ContinueAddingFormPatch {
  amount: null
  feeBreakdown: null
  note: string
  time: string
  links: string[]
  receiptImages: string[]
  splitDraftPreview: null
  splitPreset: SplitConfig | null
}

export interface SplitSummaryLabels {
  multiReceiverBadge: (count: number) => string
  multiPayerBadge: (count: number) => string
  tabWeightShort: string
  tabPercentShort: string
  tabEqualShort: string
  noMemberSelectedShort: string
  allMembersTag: string
}

export interface SplitSummaryMeta {
  payers: ProjectMember[]
  payerCapsuleText: string
  isSinglePayer: boolean
  modeLabel: string
  equalPerPersonAmount: number | null
  weightPerShareAmount: number | null
  groupBadgeLabel: string | null
  shareMembers: ProjectMember[]
}

export interface ExpenseSubmitPayload {
  projectId: string
  type: 'expense' | 'refund'
  amount: number
  currency: string
  exchangeRateToBase: number
  categoryKey: string
  date: string
  time: string
  note: string
  links?: string[]
  receiptImages?: string[]
  feeBreakdown?: FeeBreakdown
  splitConfig: SplitConfig
}

export type ExpenseValidationResult =
  | {
      ok: true
      payload: ExpenseSubmitPayload
    }
  | {
      ok: false
      errorKind: Exclude<ExpenseFormErrorKind, 'submit'>
      errorKey:
        | 'validation.amountRequired'
        | 'validation.amountTooLarge'
        | 'validation.exchangeRateRequired'
        | 'split.errInvalidAmount'
      customErrorText?: string
      shouldExpandSplit?: boolean
    }

export interface ErrorClearCheckState {
  amount: number | null
  currency: string
  exchangeRate: number | null
  needsExchangeRate: boolean
  splitValid: boolean
  splitErrorText: string | null
  displayedErrorText: string
  hasFieldChanged?: boolean
}

/** 深拷貝拆帳設定，避免編輯或複製時與原始交易物件共用參考 */
export function cloneSplitConfig(
  config: SplitConfig | undefined | null,
): SplitConfig | null {
  if (!config) return null
  return {
    payerId: config.payerId,
    payers: config.payers ? config.payers.map((p) => ({ ...p })) : undefined,
    mode: config.mode,
    shares: config.shares.map((s) => ({ ...s })),
  }
}

/** 解析幣別匯率優先序：同幣別 1 → 專案記憶 → 即時匯率 → 離線估算 → 缺少匯率 */
export function resolveExchangeRateForCurrency(params: {
  fromCurrency: string
  baseCurrency: string
  rememberedRate: number | null
  liveRate: number | null
  suggestedRate?: number | null
}): ResolvedExchangeRate {
  const from = params.fromCurrency.trim().toUpperCase()
  const base = params.baseCurrency.trim().toUpperCase()
  if (from === base) {
    return { rate: 1, source: 'estimated' }
  }
  if (params.rememberedRate !== null && Number.isFinite(params.rememberedRate) && params.rememberedRate > 0) {
    return { rate: params.rememberedRate, source: 'remembered' }
  }
  if (params.liveRate !== null && Number.isFinite(params.liveRate) && params.liveRate > 0) {
    return { rate: params.liveRate, source: 'live' }
  }
  const suggested =
    params.suggestedRate !== undefined
      ? params.suggestedRate
      : getSuggestedExchangeRate(from, base)
  if (suggested !== null && Number.isFinite(suggested) && suggested > 0) {
    return { rate: suggested, source: 'estimated' }
  }
  return { rate: null, source: 'missing' }
}

/** 建立記帳表單四大模式（編輯／複製／快速入帳預填／新增）的初始欄位狀態 */
export function buildInitialExpenseFormState(params: {
  project: Project
  editingTx: Transaction | null
  duplicateTx: Transaction | null
  prefill: ParsedQuickIntakeResult | null
  initialTxType: 'expense' | 'refund'
  defaultCategoryKey: string
  lastProjectCurrency: string
  lastProjectSplitConfig: SplitConfig | null
  resolveRate: (fromCurrency: string, baseCurrency: string) => ResolvedExchangeRate
  todayIso?: string
}): InitialExpenseFormState {
  const today = params.todayIso ?? getTodayIso()
  const { project, editingTx, duplicateTx, prefill } = params

  if (editingTx) {
    const receiptImages = editingTx.receiptImages ? [...editingTx.receiptImages] : []
    return {
      txType: editingTx.type === 'refund' ? 'refund' : 'expense',
      amount: editingTx.amount,
      feeBreakdown: editingTx.feeBreakdown ? { ...editingTx.feeBreakdown } : null,
      currency: editingTx.currency,
      exchangeRate: editingTx.exchangeRateToBase ?? 1,
      exchangeRateSource: 'saved',
      ratePanelExpanded: false,
      categoryKey: editingTx.categoryKey,
      note: editingTx.note ?? '',
      date: editingTx.date,
      time: editingTx.time || '00:00',
      links: editingTx.links ? [...editingTx.links] : [],
      receiptImages,
      photoPanelExpanded: receiptImages.length > 0,
      dateTimePanelExpanded: false,
      splitPreset: cloneSplitConfig(editingTx.splitConfig),
      splitDraftPreview: null,
      splitPanelExpanded: false,
    }
  }

  if (duplicateTx) {
    const resolved = params.resolveRate(duplicateTx.currency, project.baseCurrency)
    return {
      txType: duplicateTx.type === 'refund' ? 'refund' : 'expense',
      amount: duplicateTx.amount,
      feeBreakdown: duplicateTx.feeBreakdown ? { ...duplicateTx.feeBreakdown } : null,
      currency: duplicateTx.currency,
      exchangeRate:
        duplicateTx.currency === project.baseCurrency
          ? 1
          : duplicateTx.exchangeRateToBase || resolved.rate,
      exchangeRateSource: 'saved',
      ratePanelExpanded: false,
      categoryKey: duplicateTx.categoryKey,
      note: duplicateTx.note ?? '',
      date: today,
      time: '',
      links: [],
      receiptImages: [],
      photoPanelExpanded: false,
      dateTimePanelExpanded: false,
      splitPreset: cloneSplitConfig(duplicateTx.splitConfig),
      splitDraftPreview: null,
      splitPanelExpanded: false,
    }
  }

  if (prefill) {
    const prefillCurrency =
      prefill.currency?.trim().toUpperCase() || project.baseCurrency
    const resolved = params.resolveRate(prefillCurrency, project.baseCurrency)
    return {
      txType: 'expense',
      amount: prefill.amount,
      feeBreakdown: null,
      currency: prefillCurrency,
      exchangeRate: resolved.rate,
      exchangeRateSource: resolved.source,
      ratePanelExpanded: resolved.source === 'missing',
      categoryKey: params.defaultCategoryKey,
      note: prefill.merchant || prefill.sanitizedNote || '',
      date: prefill.date || today,
      time: prefill.time && prefill.time !== '00:00' ? prefill.time : '',
      links: prefill.links ? [...prefill.links] : [],
      receiptImages: [],
      photoPanelExpanded: false,
      dateTimePanelExpanded: false,
      splitPreset: cloneSplitConfig(prefill.defaultSplitConfig),
      splitDraftPreview: null,
      splitPanelExpanded: false,
    }
  }

  const lastCur = params.lastProjectCurrency || project.baseCurrency
  const resolved = params.resolveRate(lastCur, project.baseCurrency)
  return {
    txType: params.initialTxType === 'refund' ? 'refund' : 'expense',
    amount: null,
    feeBreakdown: null,
    currency: lastCur,
    exchangeRate: resolved.rate,
    exchangeRateSource: resolved.source,
    ratePanelExpanded: resolved.source === 'missing',
    categoryKey: params.defaultCategoryKey,
    note: '',
    date: today,
    time: '',
    links: [],
    receiptImages: [],
    photoPanelExpanded: false,
    dateTimePanelExpanded: false,
    splitPreset: cloneSplitConfig(params.lastProjectSplitConfig),
    splitDraftPreview: null,
    splitPanelExpanded: false,
  }
}

/** 彈窗開啟中切換目標專案時，保留已填草稿並更新新專案幣別匯率與記憶拆帳配置 */
export function buildProjectSwitchFormPatch(params: {
  project: Project
  currentAmount: number | null
  currentCurrency: string
  nextProjectLastCurrency: string
  nextProjectLastSplitConfig: SplitConfig | null
  resolveRate: (fromCurrency: string, baseCurrency: string) => ResolvedExchangeRate
}): ProjectSwitchFormPatch {
  const nextCurrency =
    (params.currentAmount ?? 0) <= 0
      ? params.nextProjectLastCurrency || params.project.baseCurrency
      : params.currentCurrency
  const resolved = params.resolveRate(nextCurrency, params.project.baseCurrency)
  return {
    currency: nextCurrency,
    exchangeRate: resolved.rate,
    exchangeRateSource: resolved.source,
    ratePanelExpanded: resolved.source === 'missing',
    splitDraftPreview: null,
    splitPreset: cloneSplitConfig(params.nextProjectLastSplitConfig),
  }
}

/** 存並續記後的表單重置狀態（保留幣別、匯率、分類、日期與上次拆帳配置） */
export function buildContinueAddingFormPatch(
  lastProjectSplitConfig: SplitConfig | null,
): ContinueAddingFormPatch {
  return {
    amount: null,
    feeBreakdown: null,
    note: '',
    time: '',
    links: [],
    receiptImages: [],
    splitDraftPreview: null,
    splitPreset: cloneSplitConfig(lastProjectSplitConfig),
  }
}

/** 計算收合拆帳面板時顯示的結構化摘要（墊付人、模式、每人／每份金額、群組或成員清單） */
export function computeSplitSummaryMeta(params: {
  project: Project | null
  txType: 'expense' | 'refund'
  amount: number | null
  currency: string
  splitConfig: SplitConfig | null
  splitDraftPreview: SplitConfig | null
  splitPreset: SplitConfig | null
  labels: SplitSummaryLabels
}): SplitSummaryMeta {
  const { project, txType, amount, currency, labels } = params
  if (!project) {
    return {
      payers: [],
      payerCapsuleText: '',
      isSinglePayer: true,
      modeLabel: '',
      equalPerPersonAmount: null,
      weightPerShareAmount: null,
      groupBadgeLabel: null,
      shareMembers: [],
    }
  }

  const members = project.members
  const memberById = new Map(members.map((m) => [m.id, m]))
  const cfg = params.splitConfig ?? params.splitDraftPreview ?? params.splitPreset

  let payers: ProjectMember[] = []
  if (cfg?.payers && cfg.payers.length > 0) {
    const activePayers = cfg.payers.filter((p) => p.amount > 0)
    const sourcePayers = activePayers.length > 0 ? activePayers : cfg.payers
    payers = sourcePayers
      .map((p) => memberById.get(p.memberId))
      .filter((m): m is ProjectMember => Boolean(m))
  }
  if (payers.length === 0) {
    if (!cfg && project.defaultPayerIds && project.defaultPayerIds.length > 0) {
      payers = project.defaultPayerIds
        .map((id) => memberById.get(id))
        .filter((m): m is ProjectMember => Boolean(m))
    }
    if (payers.length === 0) {
      const singlePayer =
        (cfg ? memberById.get(cfg.payerId) : undefined) ??
        (project.defaultPayerId ? memberById.get(project.defaultPayerId) : undefined) ??
        members[0]
      if (singlePayer) payers = [singlePayer]
    }
  }

  const isSinglePayer = payers.length <= 1
  const payerCapsuleText =
    payers.length > 1
      ? txType === 'refund'
        ? labels.multiReceiverBadge(payers.length)
        : labels.multiPayerBadge(payers.length)
      : (payers[0]?.name ?? '')

  let shareMembers: ProjectMember[] = []
  if (cfg) {
    const positiveShares = cfg.shares.filter((s) => s.finalAmount > 0)
    const activeShares =
      positiveShares.length > 0
        ? positiveShares
        : cfg.shares.filter((s) => {
            if (cfg.mode === 'weight') return (s.weight ?? 0) > 0
            if (cfg.mode === 'percentage') return (s.percent ?? 0) > 0
            return (s.customAmount ?? 0) > 0 || s.isIncludedInRemainder === true
          })
    shareMembers = activeShares
      .map((s) => memberById.get(s.memberId))
      .filter((m): m is ProjectMember => Boolean(m))
  }
  if (!cfg && shareMembers.length === 0) {
    const nonPool = members.filter((m) => !m.isPool)
    shareMembers = nonPool.length > 0 ? nonPool : members
  }

  const resolvedMode = cfg?.mode ?? project.defaultSplitMode
  const modeLabel =
    resolvedMode === 'weight'
      ? labels.tabWeightShort
      : resolvedMode === 'percentage'
        ? labels.tabPercentShort
        : labels.tabEqualShort

  let equalPerPersonAmount: number | null = null
  let weightPerShareAmount: number | null = null
  const currentAmt = amount ?? 0
  if (
    (resolvedMode === 'equal' || resolvedMode === 'custom_plus_equal') &&
    currentAmt > 0 &&
    shareMembers.length > 0
  ) {
    if (cfg && cfg.shares.length > 0) {
      const remainderShares = cfg.shares.filter(
        (s) =>
          s.isIncludedInRemainder &&
          !(s.customAmount && s.customAmount > 0) &&
          s.finalAmount > 0,
      )
      if (remainderShares.length > 0) {
        equalPerPersonAmount = remainderShares[0].finalAmount
      } else {
        const firstPositive = cfg.shares.find((s) => s.finalAmount > 0)
        if (firstPositive) {
          equalPerPersonAmount = firstPositive.finalAmount
        }
      }
    } else {
      equalPerPersonAmount = currentAmt / shareMembers.length
    }
  } else if (resolvedMode === 'weight' && currentAmt > 0) {
    let rawTotalWeight = 0
    if (cfg && cfg.shares.length > 0) {
      rawTotalWeight = cfg.shares.reduce((sum, s) => {
        const w = s.weight !== undefined ? s.weight : s.finalAmount > 0 ? 1 : 0
        return sum + (Number.isFinite(w) && w > 0 ? w : 0)
      }, 0)
    } else {
      const hasNonPoolMember = members.some((m) => !m.isPool)
      rawTotalWeight = members.reduce((sum, m) => {
        const preset = project.defaultSplitWeights?.[m.id]
        const w =
          typeof preset === 'number' && Number.isFinite(preset) && preset >= 0
            ? preset
            : (hasNonPoolMember ? !m.isPool : true)
              ? 1
              : 0
        return sum + (w > 0 ? w : 0)
      }, 0)
    }
    if (rawTotalWeight > 0) {
      const totalWeight =
        rawTotalWeight < 0.0001
          ? Number(rawTotalWeight.toPrecision(4))
          : Number(rawTotalWeight.toFixed(4))
      const totalUnits = toMinorUnits(currentAmt, currency)
      const perUnitBase = Math.floor(totalUnits / totalWeight)
      weightPerShareAmount = fromMinorUnits(perUnitBase, currency)
    }
  }

  const selectedIdSet = new Set(shareMembers.map((m) => m.id))
  let groupBadgeLabel: string | null = null
  const splitGroups = project.splitGroups ?? []
  const matchedGroup = splitGroups.find((grp) => {
    const validIds = grp.memberIds.filter((id) => memberById.has(id))
    return (
      validIds.length > 0 &&
      validIds.length === selectedIdSet.size &&
      validIds.every((id) => selectedIdSet.has(id))
    )
  })
  if (shareMembers.length === 0) {
    groupBadgeLabel = labels.noMemberSelectedShort
  } else if (matchedGroup) {
    groupBadgeLabel = matchedGroup.name
  } else {
    const humanMembers = members.filter((m) => !m.isPool)
    const allTargets = humanMembers.length > 0 ? humanMembers : members
    if (
      allTargets.length > 0 &&
      allTargets.length === selectedIdSet.size &&
      allTargets.every((m) => selectedIdSet.has(m.id))
    ) {
      groupBadgeLabel = labels.allMembersTag
    }
  }

  return {
    payers,
    payerCapsuleText,
    isSinglePayer,
    modeLabel,
    equalPerPersonAmount,
    weightPerShareAmount,
    groupBadgeLabel,
    shareMembers,
  }
}

/** 驗證記帳表單欄位並組裝對齊幣別最小單位精度的送出 payload */
export function validateAndBuildExpensePayload(params: {
  projectId: string
  txType: 'expense' | 'refund'
  amount: number | null
  currency: string
  needsExchangeRate: boolean
  exchangeRate: number | null
  categoryKey: string
  date: string
  time: string
  note: string
  links: string[]
  receiptImages: string[]
  feeBreakdown: FeeBreakdown | null
  splitValid: boolean
  splitConfig: SplitConfig | null
  splitErrorText: string | null
  todayIso?: string
}): ExpenseValidationResult {
  const rawNumericAmount = params.amount ?? 0
  if (!Number.isFinite(rawNumericAmount) || rawNumericAmount <= 0) {
    return {
      ok: false,
      errorKind: 'amount',
      errorKey: 'validation.amountRequired',
    }
  }
  if (rawNumericAmount > 1e12) {
    return {
      ok: false,
      errorKind: 'amount',
      errorKey: 'validation.amountTooLarge',
    }
  }
  const numericAmount = fromMinorUnits(
    toMinorUnits(rawNumericAmount, params.currency),
    params.currency,
  )
  if (numericAmount <= 0) {
    return {
      ok: false,
      errorKind: 'amount',
      errorKey: 'validation.amountRequired',
    }
  }

  const rate = params.needsExchangeRate ? (params.exchangeRate ?? 0) : 1
  if (
    params.needsExchangeRate &&
    (!Number.isFinite(rate) || rate <= 0 || rate > 1e9)
  ) {
    return {
      ok: false,
      errorKind: 'exchangeRate',
      errorKey: 'validation.exchangeRateRequired',
    }
  }

  if (!params.splitValid || !params.splitConfig) {
    return {
      ok: false,
      errorKind: 'split',
      errorKey: 'split.errInvalidAmount',
      customErrorText: params.splitErrorText || undefined,
      shouldExpandSplit: true,
    }
  }

  return {
    ok: true,
    payload: {
      projectId: params.projectId,
      type: params.txType,
      amount: numericAmount,
      currency: params.currency,
      exchangeRateToBase: rate,
      categoryKey: params.categoryKey,
      date: params.date || params.todayIso || getTodayIso(),
      time: params.time.trim() || '00:00',
      note: params.note,
      links: params.links.length > 0 ? [...params.links] : undefined,
      receiptImages:
        params.receiptImages.length > 0 ? [...params.receiptImages] : undefined,
      feeBreakdown: params.feeBreakdown ? { ...params.feeBreakdown } : undefined,
      splitConfig: params.splitConfig,
    },
  }
}

/** 判斷使用者修正表單欄位後，是否應自動清除彈窗底部的舊錯誤提示文字 */
export function shouldClearExpenseFormError(
  errorKind: ExpenseFormErrorKind | null,
  state: ErrorClearCheckState,
): boolean {
  if (!errorKind || !state.displayedErrorText) return false

  if (errorKind === 'split') {
    // 切回單人墊付或補齊差額使分帳恢復有效，或分帳錯誤訊息已消失／變更為其他狀態時，立即清除舊紅字
    if (state.splitValid) return true
    if (!state.splitErrorText) return true
    if (state.splitErrorText !== state.displayedErrorText) return true
    return false
  }

  if (errorKind === 'amount') {
    const raw = state.amount ?? 0
    if (Number.isFinite(raw) && raw > 0 && raw <= 1e12) {
      const normalized = fromMinorUnits(
        toMinorUnits(raw, state.currency),
        state.currency,
      )
      if (normalized > 0) return true
    }
    return false
  }

  if (errorKind === 'exchangeRate') {
    if (!state.needsExchangeRate) return true
    const rate = state.exchangeRate ?? 0
    return Number.isFinite(rate) && rate > 0 && rate <= 1e9
  }

  // 送出失敗（submit）於使用者編輯任一關鍵欄位後清除
  return Boolean(state.hasFieldChanged)
}

/** 序列化記帳表單快照，供未儲存離開（isDirty）比對 */
export function serializeExpenseFormSnapshot(
  state: ExpenseFormSnapshotInput,
): string {
  return JSON.stringify({
    txType: state.txType,
    amount: state.amount ?? null,
    feeBreakdown: state.feeBreakdown ?? null,
    currency: state.currency,
    exchangeRate: state.exchangeRate ?? null,
    categoryKey: state.categoryKey,
    note: state.note.trim(),
    date: state.date,
    time: state.time,
    links: state.links,
    receiptCount: state.receiptCount,
    splitConfig: state.splitConfig,
  })
}
