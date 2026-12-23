<script setup lang="ts">
import { computed, reactive, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  CheckCircle2,
  Info,
  RotateCcw,
} from 'lucide-vue-next'
import type {
  ProjectMember,
  ProjectSplitGroup,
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
import { stepWeightToHalfStep } from '@/core/ledgerHelpers'
import MemberPillPicker from '@/components/split/MemberPillPicker.vue'
import MultiPayerEditor from '@/components/split/MultiPayerEditor.vue'
import SplitGroupToolbar from '@/components/split/SplitGroupToolbar.vue'
import SplitMemberList, {
  type SplitMemberRowState,
} from '@/components/split/SplitMemberList.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'

interface Props {
  totalAmount: number
  currency: string
  members: ProjectMember[]
  splitGroups?: ProjectSplitGroup[]
  defaultPayerId?: string
  defaultPayerIds?: string[]
  initialMode?: SplitMode
  initialSplitConfig?: SplitConfig | null
  defaultSplitWeights?: Record<string, number>
  defaultSplitPercents?: Record<string, number>
  showPayerSection?: boolean
  showSplitSection?: boolean
  isRefund?: boolean
  resetKey?: number
}

const props = withDefaults(defineProps<Props>(), {
  splitGroups: () => [],
  defaultPayerId: undefined,
  defaultPayerIds: undefined,
  initialMode: 'equal',
  initialSplitConfig: null,
  defaultSplitWeights: undefined,
  defaultSplitPercents: undefined,
  showPayerSection: true,
  showSplitSection: true,
  isRefund: false,
  resetKey: 0,
})

const emit = defineEmits<{
  (e: 'update:splitConfig', value: SplitConfig | null): void
  (e: 'update:splitPreview', value: SplitConfig | null): void
  (e: 'validityChange', isValid: boolean): void
  (e: 'errorChange', message: string | null): void
  (e: 'saveSplitGroup', payload: { name: string; memberIds: string[] }): void
  (e: 'removeSplitGroup', groupId: string): void
  (e: 'toast', message: string): void
}>()

const { t, locale } = useI18n()
const slots = useSlots()

type SplitTabMode = 'equal' | 'weight' | 'percentage'

function normalizeTabMode(raw: SplitMode | undefined): SplitTabMode {
  if (raw === 'weight' || raw === 'percentage') return raw
  return 'equal'
}

const mode = ref<SplitTabMode>(normalizeTabMode(props.initialMode))
const payerId = ref<string>(props.defaultPayerId || props.members[0]?.id || '')
const isMultiPayer = ref(false)
const selectedMultiPayerIds = ref<string[]>([])
const multiPayerAmounts = reactive<Record<string, number | null>>({})
const autoDistributePayerIds = ref<string[]>([])
const hasUserEditedMultiPayer = ref(false)

function distributeTotalToDefaultPayers(total: number) {
  const targets = autoDistributePayerIds.value
  if (targets.length <= 1) return
  for (const member of props.members) {
    multiPayerAmounts[member.id] = null
  }
  if (!Number.isFinite(total) || total <= 0) return
  const totalUnits = toMinorUnits(total, props.currency)
  if (totalUnits <= 0) return
  const baseUnits = Math.floor(totalUnits / targets.length)
  const remainder = totalUnits - baseUnits * targets.length
  targets.forEach((id, idx) => {
    const units = baseUnits + (idx < remainder ? 1 : 0)
    multiPayerAmounts[id] = fromMinorUnits(units, props.currency)
  })
}

const memberStateMap = reactive<Record<string, SplitMemberRowState>>({})

const hasHeaderSlots = computed(
  () => Boolean(slots['payer-header'] || slots['split-header']),
)

/** 實際計算與儲存之拆帳模式：在「平均分攤」頁籤有填指定額時自動轉為 custom_plus_equal */
const effectiveSplitMode = computed<SplitMode>(() => {
  if (mode.value !== 'equal') return mode.value
  const hasCustom = props.members.some(
    (m) => (memberStateMap[m.id]?.customAmount ?? 0) > 0,
  )
  return hasCustom ? 'custom_plus_equal' : 'equal'
})

function resolveDefaultWeight(memberId: string, defaultIncluded: boolean): number {
  const preset = props.defaultSplitWeights?.[memberId]
  if (typeof preset === 'number' && Number.isFinite(preset) && preset >= 0) {
    return preset
  }
  return defaultIncluded ? 1 : 0
}

function resolveDefaultPercents(): number[] {
  const presetMap = props.defaultSplitPercents
  if (presetMap) {
    const raw = props.members.map((m) => {
      const val = presetMap[m.id]
      return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 0
    })
    const sum = raw.reduce((acc, v) => acc + v, 0)
    if (Math.abs(sum - 100) <= 0.05) {
      return raw
    }
  }
  return initEqualPercents()
}

function initEqualPercents(): number[] {
  const nonPoolIndices = props.members
    .map((m, idx) => (!m.isPool ? idx : -1))
    .filter((idx) => idx >= 0)
  const targetIndices =
    nonPoolIndices.length > 0
      ? nonPoolIndices
      : props.members.map((_, idx) => idx)
  const n = targetIndices.length
  const list = new Array<number>(props.members.length).fill(0)
  if (n <= 0) return list
  const base = Math.floor(10000 / n) / 100
  for (const idx of targetIndices) {
    list[idx] = base
  }
  const sumOthers = Number((base * (n - 1)).toFixed(2))
  list[targetIndices[0]] = Number((100 - sumOthers).toFixed(2))
  return list
}

function applyPresetFromConfig(config: SplitConfig | null | undefined) {
  const validIds = new Set(props.members.map((m) => m.id))
  for (const existingId of Object.keys(memberStateMap)) {
    if (!validIds.has(existingId)) {
      delete memberStateMap[existingId]
    }
  }
  for (const existingId of Object.keys(multiPayerAmounts)) {
    if (!validIds.has(existingId)) {
      delete multiPayerAmounts[existingId]
    }
  }

  for (const member of props.members) {
    multiPayerAmounts[member.id] = null
  }

  const defaultPercents = resolveDefaultPercents()
  const hasNonPoolMember = props.members.some((m) => !m.isPool)

  if (config) {
    autoDistributePayerIds.value = []
    hasUserEditedMultiPayer.value = true
    mode.value = normalizeTabMode(config.mode)
    payerId.value = validIds.has(config.payerId)
      ? config.payerId
      : props.defaultPayerId || props.members[0]?.id || ''

    // 還原單人或多人墊付設定
    const activePayers = (config.payers ?? []).filter(
      (p) => p.amount > 0 && validIds.has(p.memberId),
    )
    if (activePayers.length > 1) {
      isMultiPayer.value = true
      selectedMultiPayerIds.value = activePayers.map((p) => p.memberId)
      for (const p of activePayers) {
        multiPayerAmounts[p.memberId] = p.amount
      }
    } else {
      isMultiPayer.value = false
      if (activePayers.length === 1) {
        payerId.value = activePayers[0].memberId
        multiPayerAmounts[activePayers[0].memberId] = activePayers[0].amount
      }
      selectedMultiPayerIds.value = payerId.value ? [payerId.value] : []
    }

    const shareMap = new Map(config.shares.map((s) => [s.memberId, s]))

    props.members.forEach((member, idx) => {
      const savedShare = shareMap.get(member.id)
      if (!savedShare) {
        memberStateMap[member.id] = {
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
        memberStateMap[member.id] = {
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
        memberStateMap[member.id] = {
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
        memberStateMap[member.id] = {
          customAmount:
            savedShare.customAmount && savedShare.customAmount > 0
              ? savedShare.customAmount
              : null,
          isIncludedInRemainder: savedShare.isIncludedInRemainder ?? false,
          weight: savedShare.isIncludedInRemainder ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      } else if (config.mode === 'custom_plus_equal') {
        memberStateMap[member.id] = {
          customAmount: savedShare.finalAmount > 0 ? savedShare.finalAmount : null,
          isIncludedInRemainder: false,
          weight: savedShare.finalAmount > 0 ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      } else {
        memberStateMap[member.id] = {
          customAmount: null,
          isIncludedInRemainder: savedShare.finalAmount > 0,
          weight: savedShare.finalAmount > 0 ? 1 : 0,
          percent: defaultPercents[idx] ?? 0,
        }
      }
    })
    return
  }

  mode.value = normalizeTabMode(props.initialMode)
  const validDefaultPayerIds = (props.defaultPayerIds ?? []).filter((id) =>
    validIds.has(id),
  )
  const resolvedDefaultPayerIds =
    validDefaultPayerIds.length > 0
      ? Array.from(new Set(validDefaultPayerIds))
      : props.defaultPayerId && validIds.has(props.defaultPayerId)
        ? [props.defaultPayerId]
        : props.members[0]?.id
          ? [props.members[0].id]
          : []

  if (resolvedDefaultPayerIds.length > 1) {
    isMultiPayer.value = true
    payerId.value = resolvedDefaultPayerIds[0]
    selectedMultiPayerIds.value = [...resolvedDefaultPayerIds]
    autoDistributePayerIds.value = resolvedDefaultPayerIds
    hasUserEditedMultiPayer.value = false
    distributeTotalToDefaultPayers(
      Number.isFinite(props.totalAmount) && props.totalAmount > 0
        ? props.totalAmount
        : 0,
    )
  } else {
    isMultiPayer.value = false
    autoDistributePayerIds.value = []
    hasUserEditedMultiPayer.value = false
    payerId.value = resolvedDefaultPayerIds[0] ?? ''
    selectedMultiPayerIds.value = payerId.value ? [payerId.value] : []
  }

  props.members.forEach((member, idx) => {
    // 公費袋虛擬成員預設不參與分攤消費（只當墊付人／收款池），若真需要仍可手動勾選
    const defaultIncluded = hasNonPoolMember ? !member.isPool : true
    const defaultW = resolveDefaultWeight(member.id, defaultIncluded)
    memberStateMap[member.id] = {
      customAmount: null,
      isIncludedInRemainder: defaultIncluded,
      weight: defaultW,
      percent: defaultPercents[idx] ?? 0,
    }
  })
}

// 僅於成員 ID 結構真正異動、preset 切換或外部重設時才重套拆帳預設；避免儲存／刪除子群組更新專案物件時洗掉使用者剛勾選的成員
const memberIdsSignature = computed(() =>
  props.members.map((m) => m.id).join(','),
)

watch(
  () =>
    [
      memberIdsSignature.value,
      props.initialSplitConfig,
      props.resetKey,
    ] as const,
  ([, nextConfig]) => {
    applyPresetFromConfig(nextConfig)
  },
  { immediate: true, deep: true },
)

const normalizedTotal = computed(() =>
  Number.isFinite(props.totalAmount) && props.totalAmount > 0
    ? props.totalAmount
    : 0,
)

watch(
  () => [normalizedTotal.value, props.currency] as const,
  ([nextTotal]) => {
    if (
      isMultiPayer.value &&
      !hasUserEditedMultiPayer.value &&
      autoDistributePayerIds.value.length > 1
    ) {
      distributeTotalToDefaultPayers(nextTotal)
    }
  },
)

function handleUpdateSelectedMultiPayerIds(ids: string[]) {
  hasUserEditedMultiPayer.value = true
  selectedMultiPayerIds.value = ids
}

function handleUpdateMultiPayerAmount(payload: {
  memberId: string
  amount: number | null
}) {
  hasUserEditedMultiPayer.value = true
  multiPayerAmounts[payload.memberId] = payload.amount
}

function resetAllSharesToEqual() {
  const defaultPercents = resolveDefaultPercents()
  const hasNonPoolMember = props.members.some((m) => !m.isPool)
  props.members.forEach((member, idx) => {
    const defaultIncluded = hasNonPoolMember ? !member.isPool : true
    memberStateMap[member.id] = {
      customAmount: null,
      isIncludedInRemainder: defaultIncluded,
      weight: resolveDefaultWeight(member.id, defaultIncluded),
      percent: defaultPercents[idx] ?? 0,
    }
  })
}

const nonPoolMembers = computed(() =>
  props.members.filter((m) => !m.isPool),
)

const selectedSplitMemberIds = computed<string[]>(() =>
  props.members
    .filter((m) => {
      const st = memberStateMap[m.id]
      if (!st) return false
      if (mode.value === 'weight') return st.weight > 0
      if (mode.value === 'percentage') return (st.percent ?? 0) > 0
      return st.isIncludedInRemainder || (st.customAmount ?? 0) > 0
    })
    .map((m) => m.id),
)

const displayedSplitMembers = computed<ProjectMember[]>(() => {
  if (mode.value !== 'equal') return props.members
  const selectedSet = new Set(selectedSplitMemberIds.value)
  return props.members.filter((m) => selectedSet.has(m.id))
})

function toggleSplitMember(memberId: string) {
  const st = memberStateMap[memberId]
  if (!st) return
  if (selectedSplitMemberIds.value.includes(memberId)) {
    st.isIncludedInRemainder = false
    st.customAmount = null
  } else {
    st.isIncludedInRemainder = true
  }
}

function applyMemberSelection(targetIds: Set<string>) {
  if (mode.value === 'weight') {
    for (const m of props.members) {
      const st = memberStateMap[m.id]
      if (!st) continue
      const on = targetIds.has(m.id)
      st.weight = on ? (st.weight > 0 ? st.weight : 1) : 0
      st.isIncludedInRemainder = on
    }
    return
  }
  if (mode.value === 'percentage') {
    const chosen = props.members.filter((m) => targetIds.has(m.id))
    const n = chosen.length
    const base = n > 0 ? Math.floor(10000 / n) / 100 : 0
    const firstPct = n > 0 ? Number((100 - Number((base * (n - 1)).toFixed(2))).toFixed(2)) : 0
    let seenFirst = false
    for (const m of props.members) {
      const st = memberStateMap[m.id]
      if (!st) continue
      if (targetIds.has(m.id)) {
        st.percent = !seenFirst ? firstPct : base
        seenFirst = true
        st.isIncludedInRemainder = true
      } else {
        st.percent = 0
        st.isIncludedInRemainder = false
      }
    }
    return
  }
  for (const m of props.members) {
    const st = memberStateMap[m.id]
    if (!st) continue
    const included = targetIds.has(m.id)
    st.isIncludedInRemainder = included
    if (!included) {
      st.customAmount = null
    }
  }
}

function selectAllMembers() {
  const pool = nonPoolMembers.value.length > 0 ? nonPoolMembers.value : props.members
  applyMemberSelection(new Set(pool.map((m) => m.id)))
}

function selectNoneMembers() {
  applyMemberSelection(new Set())
}

function applySplitGroup(group: ProjectSplitGroup) {
  applyMemberSelection(new Set(group.memberIds))
}

function handleUpdateMemberCustomAmount(payload: {
  memberId: string
  amount: number | null
}) {
  const st = memberStateMap[payload.memberId]
  if (st) st.customAmount = payload.amount
}

function handleUpdateMemberWeight(payload: { memberId: string; weight: number }) {
  const st = memberStateMap[payload.memberId]
  if (!st) return
  st.weight = payload.weight
  st.isIncludedInRemainder = payload.weight > 0
}

function handleUpdateMemberPercent(payload: {
  memberId: string
  percent: number | null
}) {
  const st = memberStateMap[payload.memberId]
  if (st) st.percent = payload.percent
}

function handleToggleMemberRemainder(payload: {
  memberId: string
  checked: boolean
}) {
  const st = memberStateMap[payload.memberId]
  if (st) st.isIncludedInRemainder = payload.checked
}

function stepMemberWeight(memberId: string, delta: number) {
  const state = memberStateMap[memberId]
  if (!state) return
  const next = stepWeightToHalfStep(Number(state.weight), delta)
  state.weight = next
  state.isIncludedInRemainder = next > 0
}

function handleSwitchMode(nextMode: SplitTabMode) {
  mode.value = nextMode
  if (nextMode === 'equal') {
    const anyChecked = props.members.some(
      (m) => memberStateMap[m.id]?.isIncludedInRemainder,
    )
    if (!anyChecked) {
      const hasNonPool = props.members.some((m) => !m.isPool)
      for (const member of props.members) {
        if (memberStateMap[member.id]) {
          memberStateMap[member.id].isIncludedInRemainder = hasNonPool
            ? !member.isPool
            : true
        }
      }
    }
  } else if (nextMode === 'weight') {
    const totalW = props.members.reduce((sum, m) => {
      const w = Number(memberStateMap[m.id]?.weight)
      return sum + (Number.isFinite(w) && w > 0 ? w : 0)
    }, 0)
    if (totalW <= 0) {
      const hasNonPool = props.members.some((m) => !m.isPool)
      for (const member of props.members) {
        if (memberStateMap[member.id]) {
          const w = resolveDefaultWeight(member.id, hasNonPool ? !member.isPool : true)
          memberStateMap[member.id].weight = w
          memberStateMap[member.id].isIncludedInRemainder = w > 0
        }
      }
    }
  } else if (nextMode === 'percentage') {
    const totalPct = props.members.reduce(
      (sum, m) => sum + (memberStateMap[m.id]?.percent ?? 0),
      0,
    )
    if (totalPct <= 0) {
      const defaultPercents = resolveDefaultPercents()
      props.members.forEach((member, idx) => {
        if (memberStateMap[member.id]) {
          memberStateMap[member.id].percent = defaultPercents[idx] ?? 0
        }
      })
    }
  }
}

const multiPayerCheck = computed(() => {
  if (!isMultiPayer.value) {
    return {
      isValid: Boolean(payerId.value),
      paidTotal: normalizedTotal.value,
      diff: 0,
      payers: [] as SplitPayer[],
    }
  }

  const totalUnits = toMinorUnits(normalizedTotal.value, props.currency)
  let paidUnits = 0
  const payers: SplitPayer[] = []

  for (const member of props.members) {
    const raw = multiPayerAmounts[member.id] ?? 0
    if (raw > 0) {
      const units = toMinorUnits(raw, props.currency)
      paidUnits += units
      payers.push({
        memberId: member.id,
        amount: fromMinorUnits(units, props.currency),
      })
    }
  }

  const diffUnits = totalUnits - paidUnits
  return {
    isValid: totalUnits > 0 && diffUnits === 0 && payers.length > 0,
    paidTotal: fromMinorUnits(paidUnits, props.currency),
    diff: fromMinorUnits(diffUnits, props.currency),
    payers,
  }
})

interface EvaluationState {
  result: SplitCalculationResult | null
  errorCode: string | null
  unallocatedRemainder: number
}

const evaluation = computed<EvaluationState>(() => {
  if (props.members.length === 0) {
    return { result: null, errorCode: null, unallocatedRemainder: 0 }
  }

  const inputs = props.members.map((member) => {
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
  if (mode.value === 'percentage' && inputs.some((m) => m.percent > 100)) {
    return {
      result: null,
      errorCode: 'ERR_PERCENT_TOTAL_INVALID',
      unallocatedRemainder: 0,
    }
  }

  const calcMode = effectiveSplitMode.value
  try {
    const result = calculateSplit({
      totalAmount: normalizedTotal.value,
      currency: props.currency,
      mode: calcMode,
      members: inputs,
    })
    return { result, errorCode: null, unallocatedRemainder: 0 }
  } catch (error) {
    if (error instanceof SplitCalculationError) {
      const customSum =
        calcMode === 'custom_plus_equal'
          ? inputs.reduce((acc, m) => acc + m.customAmount, 0)
          : 0
      return {
        result: null,
        errorCode: error.code,
        unallocatedRemainder: Math.max(0, normalizedTotal.value - customSum),
      }
    }
    return {
      result: null,
      errorCode: 'ERR_INVALID_TOTAL_AMOUNT',
      unallocatedRemainder: 0,
    }
  }
})

const currentPercentTotal = computed(() =>
  Number(
    props.members
      .reduce((acc, m) => acc + Math.max(0, Number(memberStateMap[m.id]?.percent ?? 0)), 0)
      .toFixed(2),
  ),
)

const shareByMemberId = computed<Record<string, number>>(() => {
  const map: Record<string, number> = {}
  if (!evaluation.value.result) return map
  for (const share of evaluation.value.result.shares) {
    map[share.memberId] = share.finalAmount
  }
  return map
})

function fmt(amount: number): string {
  return formatCurrencyAmount(amount, props.currency, locale.value)
}

const dynamicHint = computed<{
  tone: 'info' | 'success' | 'error'
  text: string
} | null>(() => {
  if (normalizedTotal.value <= 0) {
    return null
  }

  if (isMultiPayer.value && !multiPayerCheck.value.isValid) {
    if (multiPayerCheck.value.diff > 0) {
      return {
        tone: 'error',
        text: t(
          props.isRefund ? 'split.errMultiReceiverShort' : 'split.errMultiPayerShort',
          {
            diff: fmt(multiPayerCheck.value.diff),
          },
        ),
      }
    }
    return {
      tone: 'error',
      text: t(
        props.isRefund ? 'split.errMultiReceiverExceed' : 'split.errMultiPayerExceed',
        {
          diff: fmt(Math.abs(multiPayerCheck.value.diff)),
        },
      ),
    }
  }

  if (evaluation.value.errorCode === 'ERR_CUSTOM_EXCEEDS_TOTAL') {
    return {
      tone: 'error',
      text: t('split.errCustomExceedsTotal'),
    }
  }

  if (evaluation.value.errorCode === 'ERR_UNALLOCATED_REMAINDER') {
    return {
      tone: 'error',
      text: t('split.errUnallocatedRemainder', {
        remainder: fmt(evaluation.value.unallocatedRemainder),
      }),
    }
  }

  if (evaluation.value.errorCode === 'ERR_INVALID_WEIGHTS') {
    return {
      tone: 'error',
      text: t('split.errInvalidWeights'),
    }
  }

  if (evaluation.value.errorCode === 'ERR_PERCENT_TOTAL_INVALID') {
    return {
      tone: 'error',
      text: t('split.errPercentTotal', { total: currentPercentTotal.value }),
    }
  }

  if (evaluation.value.errorCode) {
    return {
      tone: 'error',
      text: t('split.errInvalidAmount'),
    }
  }

  const res = evaluation.value.result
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
})

watch(
  [evaluation, payerId, isMultiPayer, multiPayerCheck, mode, normalizedTotal, dynamicHint],
  () => {
    const res = evaluation.value.result
    const payerReady = isMultiPayer.value
      ? multiPayerCheck.value.isValid
      : Boolean(payerId.value)

    emit(
      'errorChange',
      dynamicHint.value?.tone === 'error' ? dynamicHint.value.text : null,
    )

    if (!res || !payerReady || normalizedTotal.value <= 0) {
      const draftPrimaryPayerId = isMultiPayer.value
        ? multiPayerCheck.value.payers[0]?.memberId || payerId.value
        : payerId.value
      const draftConfig: SplitConfig | null =
        props.members.length > 0 && draftPrimaryPayerId
          ? {
              payerId: draftPrimaryPayerId,
              payers:
                isMultiPayer.value && multiPayerCheck.value.payers.length > 0
                  ? multiPayerCheck.value.payers
                  : undefined,
              mode: effectiveSplitMode.value,
              shares: props.members.map((member) => {
                const st = memberStateMap[member.id]
                return {
                  memberId: member.id,
                  finalAmount: 0,
                  customAmount:
                    st?.customAmount && st.customAmount > 0 ? st.customAmount : 0,
                  isIncludedInRemainder: st?.isIncludedInRemainder ?? false,
                  ...(mode.value === 'weight'
                    ? { weight: st?.weight ?? 0 }
                    : {}),
                  ...(mode.value === 'percentage'
                    ? { percent: st?.percent ?? 0 }
                    : {}),
                }
              }),
            }
          : null
      emit('update:splitPreview', draftConfig)
      emit('update:splitConfig', null)
      emit('validityChange', false)
      return
    }

    const primaryPayerId = isMultiPayer.value
      ? multiPayerCheck.value.payers[0].memberId
      : payerId.value

    const config: SplitConfig = {
      payerId: primaryPayerId,
      payers: isMultiPayer.value ? multiPayerCheck.value.payers : undefined,
      mode: effectiveSplitMode.value,
      shares: res.shares.map((share) => ({
        memberId: share.memberId,
        finalAmount: share.finalAmount,
        customAmount: share.customAmount,
        isIncludedInRemainder: share.isIncludedInRemainder,
        ...(share.weight !== undefined ? { weight: share.weight } : {}),
        ...(share.percent !== undefined ? { percent: share.percent } : {}),
      })),
    }
    emit('update:splitPreview', config)
    emit('update:splitConfig', config)
    emit('validityChange', true)
  },
  { immediate: true },
)
const splitTabOptions = computed<
  SegmentedTabOption<'equal' | 'weight' | 'percentage'>[]
>(() => [
  { value: 'equal', label: t('split.tabEqualShort') },
  { value: 'weight', label: t('split.tabWeightShort') },
  { value: 'percentage', label: t('split.tabPercentShort') },
])
</script>

<template>
  <section
    :class="
      hasHeaderSlots
        ? 'divide-y divide-slate-100 dark:divide-white/10'
        : 'rounded-2xl border border-slate-200 bg-white p-4 transition-colors dark:border-slate-800 dark:bg-slate-900'
    "
  >
    <div>
      <slot name="payer-header" />
      <div
        v-show="showPayerSection"
        :class="
          hasHeaderSlots
            ? slots['payer-header']
              ? 'border-t border-slate-100 px-3.5 py-3 dark:border-white/10'
              : 'px-3.5 py-3'
            : 'mb-3.5'
        "
      >
        <MultiPayerEditor
          :members="members"
          :currency="currency"
          :total-amount="normalizedTotal"
          :paid-total="multiPayerCheck.paidTotal"
          :payer-id="payerId"
          :is-multi-payer="isMultiPayer"
          :selected-payer-ids="selectedMultiPayerIds"
          :multi-payer-amounts="multiPayerAmounts"
          :is-refund="isRefund"
          @update:payer-id="payerId = $event"
          @update:is-multi-payer="isMultiPayer = $event"
          @update:selected-payer-ids="handleUpdateSelectedMultiPayerIds"
          @update:member-amount="handleUpdateMultiPayerAmount"
        />
        <slot name="payer-footer" />
      </div>
    </div>

    <div>
      <slot name="split-header" />
      <div
        v-show="showSplitSection"
        :class="
          hasHeaderSlots
            ? 'border-t border-slate-100 px-3.5 py-3 dark:border-white/10'
            : ''
        "
      >
        <!-- 三模式頁籤切換：平均分攤（整合指定額＋均攤） / 按份數比例 / 按百分比(%) -->
        <div class="mb-3 flex items-center gap-1.5">
          <SegmentedTabs
            :model-value="mode"
            :options="splitTabOptions"
            size="sm"
            class="flex-1"
            @update:model-value="handleSwitchMode"
          />

          <BaseButton
            v-if="mode !== 'equal' || effectiveSplitMode === 'custom_plus_equal'"
            variant="secondary"
            size="sm"
            icon-only
            :title="t('split.resetShares')"
            :aria-label="t('split.resetShares')"
            @click="resetAllSharesToEqual"
          >
            <RotateCcw class="h-3.5 w-3.5" />
          </BaseButton>
        </div>

        <!-- 動態白話提示橫幅（未輸入金額時隱藏不佔位） -->
        <div
          v-if="dynamicHint"
          class="mb-3 flex items-start gap-2 rounded-xl px-3 py-2 text-xs leading-relaxed"
          :class="{
            'border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300':
              dynamicHint.tone === 'info',
            'border border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200':
              dynamicHint.tone === 'success',
            'border border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200':
              dynamicHint.tone === 'error',
          }"
        >
          <Info
            v-if="dynamicHint.tone === 'info'"
            class="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
          />
          <CheckCircle2
            v-else-if="dynamicHint.tone === 'success'"
            class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <AlertCircle
            v-else
            class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
          />
          <p>{{ dynamicHint.text }}</p>
        </div>

        <SplitGroupToolbar
          v-if="members.length >= 2"
          :members="members"
          :non-pool-count="nonPoolMembers.length"
          :selected-member-ids="selectedSplitMemberIds"
          :split-groups="splitGroups"
          @select-all="selectAllMembers"
          @select-none="selectNoneMembers"
          @apply-group="applySplitGroup"
          @save-group="emit('saveSplitGroup', $event)"
          @remove-group="emit('removeSplitGroup', $event)"
        />

        <MemberPillPicker
          v-if="mode === 'equal'"
          :members="members"
          :selected-ids="selectedSplitMemberIds"
          :show-header="false"
          collapsible
          prioritize-selected
          class="mb-2.5"
          @toggle="toggleSplitMember"
        />

        <SplitMemberList
          v-if="displayedSplitMembers.length > 0"
          :members="displayedSplitMembers"
          :mode="effectiveSplitMode"
          :currency="currency"
          :member-state-map="memberStateMap"
          :share-by-member-id="shareByMemberId"
          @update-custom-amount="handleUpdateMemberCustomAmount"
          @step-weight="stepMemberWeight($event.memberId, $event.delta)"
          @update-weight="handleUpdateMemberWeight"
          @weight-adjusted="emit('toast', t('split.weightSnappedToast', { value: $event }))"
          @update-percent="handleUpdateMemberPercent"
          @toggle-remainder="handleToggleMemberRemainder"
        />
      </div>
    </div>
  </section>
</template>
