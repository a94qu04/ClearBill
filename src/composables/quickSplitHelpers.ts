import type {
  ProjectMember,
  SplitConfig,
  SplitMode,
  SplitPayer,
} from '@/schemas/ledgerSchema'
import {
  calculateSplit,
  SplitCalculationError,
  type SplitCalculationResult,
} from '@/core/splitCalculator'
import {
  formatCurrencyAmount,
  fromMinorUnits,
  toMinorUnits,
} from '@/core/currency'
import type { SplitMemberRowState } from '@/components/split/SplitMemberList.vue'

export type SplitTabMode = 'equal' | 'weight' | 'percentage'

export type SplitHintTone = 'info' | 'success' | 'error'

export interface SplitHint {
  tone: SplitHintTone
  text: string
}

export interface MultiPayerCheckResult {
  isValid: boolean
  paidTotal: number
  diff: number
  payers: SplitPayer[]
}

export interface SplitEvaluationState {
  result: SplitCalculationResult | null
  errorCode: string | null
  unallocatedRemainder: number
}

export interface QuickSplitHydrationOptions {
  members: readonly ProjectMember[]
  currency: string
  totalAmount: number
  initialMode?: SplitMode
  initialSplitConfig?: SplitConfig | null
  defaultPayerId?: string
  defaultPayerIds?: readonly string[]
  defaultSplitWeights?: Readonly<Record<string, number>>
  defaultSplitPercents?: Readonly<Record<string, number>>
}

export interface QuickSplitHydrationResult {
  mode: SplitTabMode
  payerId: string
  isMultiPayer: boolean
  selectedMultiPayerIds: string[]
  multiPayerAmounts: Record<string, number | null>
  autoDistributePayerIds: string[]
  hasUserEditedMultiPayer: boolean
  memberStates: Record<string, SplitMemberRowState>
}

export interface SplitEmitPayload {
  errorText: string | null
  splitPreview: SplitConfig | null
  splitConfig: SplitConfig | null
  isValid: boolean
}

export type TranslateFn = (key: string, params?: Record<string, unknown>) => string

export function normalizeTabMode(raw: SplitMode | undefined): SplitTabMode {
  if (raw === 'weight' || raw === 'percentage') return raw
  return 'equal'
}

export function normalizePositiveAmount(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount : 0
}

export function resolveEffectiveSplitMode(
  mode: SplitTabMode,
  members: readonly ProjectMember[],
  memberStateMap: Readonly<Record<string, SplitMemberRowState>>,
): SplitMode {
  if (mode !== 'equal') return mode
  const hasCustom = members.some(
    (m) => (memberStateMap[m.id]?.customAmount ?? 0) > 0,
  )
  return hasCustom ? 'custom_plus_equal' : 'equal'
}

export function resolveDefaultWeight(
  memberId: string,
  defaultIncluded: boolean,
  defaultSplitWeights?: Readonly<Record<string, number>>,
): number {
  const preset = defaultSplitWeights?.[memberId]
  if (typeof preset === 'number' && Number.isFinite(preset) && preset >= 0) {
    return preset
  }
  return defaultIncluded ? 1 : 0
}

export function initEqualPercents(members: readonly ProjectMember[]): number[] {
  const nonPoolIndices = members
    .map((m, idx) => (!m.isPool ? idx : -1))
    .filter((idx) => idx >= 0)
  const targetIndices =
    nonPoolIndices.length > 0
      ? nonPoolIndices
      : members.map((_, idx) => idx)
  const n = targetIndices.length
  const list = new Array<number>(members.length).fill(0)
  if (n <= 0) return list
  const base = Math.floor(10000 / n) / 100
  for (const idx of targetIndices) {
    list[idx] = base
  }
  const sumOthers = Number((base * (n - 1)).toFixed(2))
  list[targetIndices[0]] = Number((100 - sumOthers).toFixed(2))
  return list
}

export function resolveDefaultPercents(
  members: readonly ProjectMember[],
  defaultSplitPercents?: Readonly<Record<string, number>>,
): number[] {
  if (defaultSplitPercents) {
    const raw = members.map((m) => {
      const val = defaultSplitPercents[m.id]
      return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 0
    })
    const sum = raw.reduce((acc, v) => acc + v, 0)
    if (Math.abs(sum - 100) <= 0.05) {
      return raw
    }
  }
  return initEqualPercents(members)
}

export function computeDistributedPayerAmounts(
  members: readonly ProjectMember[],
  targetPayerIds: readonly string[],
  total: number,
  currency: string,
): Record<string, number | null> {
  const result: Record<string, number | null> = {}
  for (const member of members) {
    result[member.id] = null
  }
  if (targetPayerIds.length <= 1) return result
  if (!Number.isFinite(total) || total <= 0) return result
  const totalUnits = toMinorUnits(total, currency)
  if (totalUnits <= 0) return result

  const baseUnits = Math.floor(totalUnits / targetPayerIds.length)
  const remainder = totalUnits - baseUnits * targetPayerIds.length
  targetPayerIds.forEach((id, idx) => {
    const units = baseUnits + (idx < remainder ? 1 : 0)
    result[id] = fromMinorUnits(units, currency)
  })
  return result
}

export function buildDefaultMemberStates(
  members: readonly ProjectMember[],
  defaultSplitWeights?: Readonly<Record<string, number>>,
  defaultSplitPercents?: Readonly<Record<string, number>>,
): Record<string, SplitMemberRowState> {
  const defaultPercents = resolveDefaultPercents(members, defaultSplitPercents)
  const hasNonPoolMember = members.some((m) => !m.isPool)
  const states: Record<string, SplitMemberRowState> = {}

  members.forEach((member, idx) => {
    // 公費袋虛擬成員預設不參與分攤消費（只當墊付人／收款池），若真需要仍可手動勾選
    const defaultIncluded = hasNonPoolMember ? !member.isPool : true
    states[member.id] = {
      customAmount: null,
      isIncludedInRemainder: defaultIncluded,
      weight: resolveDefaultWeight(member.id, defaultIncluded, defaultSplitWeights),
      percent: defaultPercents[idx] ?? 0,
    }
  })

  return states
}

export function hydrateQuickSplitState(
  options: QuickSplitHydrationOptions,
): QuickSplitHydrationResult {
  const {
    members,
    currency,
    totalAmount,
    initialMode,
    initialSplitConfig: config,
    defaultPayerId,
    defaultPayerIds,
    defaultSplitWeights,
    defaultSplitPercents,
  } = options

  const validIds = new Set(members.map((m) => m.id))
  const multiPayerAmounts: Record<string, number | null> = {}
  for (const member of members) {
    multiPayerAmounts[member.id] = null
  }

  const defaultPercents = resolveDefaultPercents(members, defaultSplitPercents)

  if (config) {
    const mode = normalizeTabMode(config.mode)
    let payerId = validIds.has(config.payerId)
      ? config.payerId
      : defaultPayerId || members[0]?.id || ''

    const activePayers = (config.payers ?? []).filter(
      (p) => p.amount > 0 && validIds.has(p.memberId),
    )

    let isMultiPayer = false
    let selectedMultiPayerIds: string[] = []
    if (activePayers.length > 1) {
      isMultiPayer = true
      selectedMultiPayerIds = activePayers.map((p) => p.memberId)
      for (const p of activePayers) {
        multiPayerAmounts[p.memberId] = p.amount
      }
    } else {
      isMultiPayer = false
      if (activePayers.length === 1) {
        payerId = activePayers[0].memberId
        multiPayerAmounts[activePayers[0].memberId] = activePayers[0].amount
      }
      selectedMultiPayerIds = payerId ? [payerId] : []
    }

    const shareMap = new Map(config.shares.map((s) => [s.memberId, s]))
    const memberStates: Record<string, SplitMemberRowState> = {}

    members.forEach((member, idx) => {
      const savedShare = shareMap.get(member.id)
      if (!savedShare) {
        memberStates[member.id] = {
          customAmount: null,
          isIncludedInRemainder: false,
          weight: 0,
          percent: 0,
        }
        return
      }

      if (config.mode === 'weight') {
        const w =
          savedShare.weight !== undefined
            ? savedShare.weight
            : savedShare.finalAmount > 0
              ? 1
              : 0
        memberStates[member.id] = {
          customAmount: null,
          isIncludedInRemainder: w > 0,
          weight: w,
          percent: defaultPercents[idx] ?? 0,
        }
        return
      }

      if (config.mode === 'percentage') {
        const pct =
          savedShare.percent !== undefined
            ? savedShare.percent
            : defaultPercents[idx] ?? 0
        memberStates[member.id] = {
          customAmount: null,
          isIncludedInRemainder: pct > 0,
          weight: pct > 0 ? 1 : 0,
          percent: pct,
        }
        return
      }

      // 優先使用保存下來的原始輸入狀態，100% 精準還原修改前資料
      if (
        savedShare.customAmount !== undefined ||
        savedShare.isIncludedInRemainder !== undefined
      ) {
        memberStates[member.id] = {
          customAmount:
            savedShare.customAmount && savedShare.customAmount > 0
              ? savedShare.customAmount
              : null,
          isIncludedInRemainder: savedShare.isIncludedInRemainder ?? false,
          weight: savedShare.isIncludedInRemainder ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      } else if (config.mode === 'custom_plus_equal') {
        memberStates[member.id] = {
          customAmount: savedShare.finalAmount > 0 ? savedShare.finalAmount : null,
          isIncludedInRemainder: false,
          weight: savedShare.finalAmount > 0 ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      } else {
        memberStates[member.id] = {
          customAmount: null,
          isIncludedInRemainder: savedShare.finalAmount > 0,
          weight: savedShare.finalAmount > 0 ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      }
    })

    return {
      mode,
      payerId,
      isMultiPayer,
      selectedMultiPayerIds,
      multiPayerAmounts,
      autoDistributePayerIds: [],
      hasUserEditedMultiPayer: true,
      memberStates,
    }
  }

  const mode = normalizeTabMode(initialMode)
  const validDefaultPayerIds = (defaultPayerIds ?? []).filter((id) =>
    validIds.has(id),
  )
  const resolvedDefaultPayerIds =
    validDefaultPayerIds.length > 0
      ? Array.from(new Set(validDefaultPayerIds))
      : defaultPayerId && validIds.has(defaultPayerId)
        ? [defaultPayerId]
        : members[0]?.id
          ? [members[0].id]
          : []

  let isMultiPayer = false
  let payerId = ''
  let selectedMultiPayerIds: string[] = []
  let autoDistributePayerIds: string[] = []
  let resolvedMultiPayerAmounts = multiPayerAmounts

  if (resolvedDefaultPayerIds.length > 1) {
    isMultiPayer = true
    payerId = resolvedDefaultPayerIds[0]
    selectedMultiPayerIds = [...resolvedDefaultPayerIds]
    autoDistributePayerIds = resolvedDefaultPayerIds
    resolvedMultiPayerAmounts = computeDistributedPayerAmounts(
      members,
      resolvedDefaultPayerIds,
      normalizePositiveAmount(totalAmount),
      currency,
    )
  } else {
    isMultiPayer = false
    autoDistributePayerIds = []
    payerId = resolvedDefaultPayerIds[0] ?? ''
    selectedMultiPayerIds = payerId ? [payerId] : []
  }

  return {
    mode,
    payerId,
    isMultiPayer,
    selectedMultiPayerIds,
    multiPayerAmounts: resolvedMultiPayerAmounts,
    autoDistributePayerIds,
    hasUserEditedMultiPayer: false,
    memberStates: buildDefaultMemberStates(
      members,
      defaultSplitWeights,
      defaultSplitPercents,
    ),
  }
}

export function computeMultiPayerCheck(options: {
  isMultiPayer: boolean
  payerId: string
  normalizedTotal: number
  currency: string
  members: readonly ProjectMember[]
  multiPayerAmounts: Readonly<Record<string, number | null>>
}): MultiPayerCheckResult {
  const {
    isMultiPayer,
    payerId,
    normalizedTotal,
    currency,
    members,
    multiPayerAmounts,
  } = options

  if (!isMultiPayer) {
    return {
      isValid: Boolean(payerId),
      paidTotal: normalizedTotal,
      diff: 0,
      payers: [],
    }
  }

  const totalUnits = toMinorUnits(normalizedTotal, currency)
  let paidUnits = 0
  const payers: SplitPayer[] = []

  for (const member of members) {
    const raw = multiPayerAmounts[member.id] ?? 0
    if (raw > 0) {
      const units = toMinorUnits(raw, currency)
      paidUnits += units
      payers.push({
        memberId: member.id,
        amount: fromMinorUnits(units, currency),
      })
    }
  }

  const diffUnits = totalUnits - paidUnits
  return {
    isValid: totalUnits > 0 && diffUnits === 0 && payers.length > 0,
    paidTotal: fromMinorUnits(paidUnits, currency),
    diff: fromMinorUnits(diffUnits, currency),
    payers,
  }
}

export function evaluateQuickSplit(options: {
  members: readonly ProjectMember[]
  memberStateMap: Readonly<Record<string, SplitMemberRowState>>
  mode: SplitTabMode
  effectiveSplitMode: SplitMode
  normalizedTotal: number
  currency: string
}): SplitEvaluationState {
  const {
    members,
    memberStateMap,
    mode,
    effectiveSplitMode,
    normalizedTotal,
    currency,
  } = options

  if (members.length === 0) {
    return { result: null, errorCode: null, unallocatedRemainder: 0 }
  }

  const inputs = members.map((member) => {
    const state = memberStateMap[member.id] ?? {
      customAmount: null,
      isIncludedInRemainder: true,
      weight: 1,
      percent: 0,
    }
    return {
      memberId: member.id,
      customAmount:
        state.customAmount !== null && state.customAmount > 0
          ? state.customAmount
          : 0,
      isIncludedInRemainder: state.isIncludedInRemainder,
      weight: Number.isFinite(state.weight) && state.weight >= 0 ? state.weight : 0,
      percent:
        state.percent !== null && Number.isFinite(state.percent) && state.percent >= 0
          ? state.percent
          : 0,
    }
  })

  // 若百分比模式有單人超過 100%，直接回報百分比總和錯誤，避免落入 ZodError 誤顯示「請輸入有效金額」
  if (mode === 'percentage' && inputs.some((m) => m.percent > 100)) {
    return {
      result: null,
      errorCode: 'ERR_PERCENT_TOTAL_INVALID',
      unallocatedRemainder: 0,
    }
  }

  try {
    const result = calculateSplit({
      totalAmount: normalizedTotal,
      currency,
      mode: effectiveSplitMode,
      members: inputs,
    })
    return { result, errorCode: null, unallocatedRemainder: 0 }
  } catch (error) {
    if (error instanceof SplitCalculationError) {
      const customSum =
        effectiveSplitMode === 'custom_plus_equal'
          ? inputs.reduce((acc, m) => acc + m.customAmount, 0)
          : 0
      return {
        result: null,
        errorCode: error.code,
        unallocatedRemainder: Math.max(0, normalizedTotal - customSum),
      }
    }
    return {
      result: null,
      errorCode: 'ERR_INVALID_TOTAL_AMOUNT',
      unallocatedRemainder: 0,
    }
  }
}

export function buildSplitHint(options: {
  normalizedTotal: number
  isMultiPayer: boolean
  multiPayerCheck: MultiPayerCheckResult
  evaluation: SplitEvaluationState
  currentPercentTotal: number
  isRefund: boolean
  currency: string
  locale: string
  t: TranslateFn
}): SplitHint | null {
  const {
    normalizedTotal,
    isMultiPayer,
    multiPayerCheck,
    evaluation,
    currentPercentTotal,
    isRefund,
    currency,
    locale,
    t,
  } = options

  if (normalizedTotal <= 0) {
    return null
  }

  const fmt = (amount: number) => formatCurrencyAmount(amount, currency, locale)

  if (isMultiPayer && !multiPayerCheck.isValid) {
    if (multiPayerCheck.diff > 0) {
      return {
        tone: 'error',
        text: t(
          isRefund ? 'split.errMultiReceiverShort' : 'split.errMultiPayerShort',
          { diff: fmt(multiPayerCheck.diff) },
        ),
      }
    }
    return {
      tone: 'error',
      text: t(
        isRefund ? 'split.errMultiReceiverExceed' : 'split.errMultiPayerExceed',
        { diff: fmt(Math.abs(multiPayerCheck.diff)) },
      ),
    }
  }

  if (evaluation.errorCode === 'ERR_CUSTOM_EXCEEDS_TOTAL') {
    return {
      tone: 'error',
      text: t('split.errCustomExceedsTotal'),
    }
  }

  if (evaluation.errorCode === 'ERR_UNALLOCATED_REMAINDER') {
    return {
      tone: 'error',
      text: t('split.errUnallocatedRemainder', {
        remainder: fmt(evaluation.unallocatedRemainder),
      }),
    }
  }

  if (evaluation.errorCode === 'ERR_INVALID_WEIGHTS') {
    return {
      tone: 'error',
      text: t('split.errInvalidWeights'),
    }
  }

  if (evaluation.errorCode === 'ERR_PERCENT_TOTAL_INVALID') {
    return {
      tone: 'error',
      text: t('split.errPercentTotal', { total: currentPercentTotal }),
    }
  }

  if (evaluation.errorCode) {
    return {
      tone: 'error',
      text: t('split.errInvalidAmount'),
    }
  }

  const res = evaluation.result
  if (!res) {
    return null
  }

  if (res.mode === 'equal') {
    return {
      tone: 'success',
      text: t('split.hintEqual', {
        total: fmt(res.totalAmount),
        count: res.remainderMemberCount,
        perPerson: fmt(res.remainderBasePerMember),
      }),
    }
  }

  if (res.mode === 'weight') {
    return {
      tone: 'success',
      text: t('split.hintWeight', {
        total: fmt(res.totalAmount),
        totalWeight: res.totalWeight ?? 0,
        perWeight: fmt(res.remainderBasePerMember),
      }),
    }
  }

  if (res.mode === 'percentage') {
    return {
      tone: 'success',
      text: t('split.hintPercent', {
        total: fmt(res.totalAmount),
      }),
    }
  }

  if (res.remainderPool === 0) {
    return {
      tone: 'success',
      text: t('split.hintCustomExact', {
        total: fmt(res.totalAmount),
      }),
    }
  }

  return {
    tone: 'success',
    text: t('split.hintCustomRemaining', {
      customTotal: fmt(res.customTotal),
      remainder: fmt(res.remainderPool),
      count: res.remainderMemberCount,
      perPerson: fmt(res.remainderBasePerMember),
    }),
  }
}

export function buildSplitEmitPayload(options: {
  members: readonly ProjectMember[]
  memberStateMap: Readonly<Record<string, SplitMemberRowState>>
  mode: SplitTabMode
  effectiveSplitMode: SplitMode
  normalizedTotal: number
  payerId: string
  isMultiPayer: boolean
  multiPayerCheck: MultiPayerCheckResult
  evaluation: SplitEvaluationState
  dynamicHint: SplitHint | null
}): SplitEmitPayload {
  const {
    members,
    memberStateMap,
    mode,
    effectiveSplitMode,
    normalizedTotal,
    payerId,
    isMultiPayer,
    multiPayerCheck,
    evaluation,
    dynamicHint,
  } = options

  const res = evaluation.result
  const payerReady = isMultiPayer
    ? multiPayerCheck.isValid
    : Boolean(payerId)
  const errorText = dynamicHint?.tone === 'error' ? dynamicHint.text : null

  if (!res || !payerReady || normalizedTotal <= 0) {
    const draftPrimaryPayerId = isMultiPayer
      ? multiPayerCheck.payers[0]?.memberId || payerId
      : payerId
    const draftConfig: SplitConfig | null =
      members.length > 0 && draftPrimaryPayerId
        ? {
            payerId: draftPrimaryPayerId,
            payers:
              isMultiPayer && multiPayerCheck.payers.length > 0
                ? multiPayerCheck.payers
                : undefined,
            mode: effectiveSplitMode,
            shares: members.map((member) => {
              const st = memberStateMap[member.id]
              return {
                memberId: member.id,
                finalAmount: 0,
                customAmount:
                  st?.customAmount && st.customAmount > 0 ? st.customAmount : 0,
                isIncludedInRemainder: st?.isIncludedInRemainder ?? false,
                ...(mode === 'weight' ? { weight: st?.weight ?? 0 } : {}),
                ...(mode === 'percentage' ? { percent: st?.percent ?? 0 } : {}),
              }
            }),
          }
        : null

    return {
      errorText,
      splitPreview: draftConfig,
      splitConfig: null,
      isValid: false,
    }
  }

  const primaryPayerId = isMultiPayer
    ? multiPayerCheck.payers[0]?.memberId || payerId
    : payerId

  const config: SplitConfig = {
    payerId: primaryPayerId,
    payers: isMultiPayer ? multiPayerCheck.payers : undefined,
    mode: effectiveSplitMode,
    shares: res.shares.map((share) => ({
      memberId: share.memberId,
      finalAmount: share.finalAmount,
      customAmount: share.customAmount,
      isIncludedInRemainder: share.isIncludedInRemainder,
      ...(share.weight !== undefined ? { weight: share.weight } : {}),
      ...(share.percent !== undefined ? { percent: share.percent } : {}),
    })),
  }

  return {
    errorText,
    splitPreview: config,
    splitConfig: config,
    isValid: true,
  }
}
