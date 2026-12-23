import { computed, reactive, ref, watch } from 'vue'
import type {
  ProjectMember,
  ProjectSplitGroup,
  SplitConfig,
  SplitMode,
} from '@/schemas/ledgerSchema'
import { stepWeightToHalfStep } from '@/core/ledgerHelpers'
import type { SplitMemberRowState } from '@/components/split/SplitMemberList.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'
import {
  buildDefaultMemberStates,
  buildSplitEmitPayload,
  buildSplitHint,
  computeDistributedPayerAmounts,
  computeMultiPayerCheck,
  evaluateQuickSplit,
  hydrateQuickSplitState,
  normalizePositiveAmount,
  normalizeTabMode,
  resolveDefaultPercents,
  resolveDefaultWeight,
  resolveEffectiveSplitMode,
  type SplitTabMode,
  type TranslateFn,
} from '@/composables/quickSplitHelpers'

export interface UseQuickSplitOptions {
  getTotalAmount: () => number
  getCurrency: () => string
  getMembers: () => readonly ProjectMember[]
  getDefaultPayerId: () => string | undefined
  getDefaultPayerIds: () => readonly string[] | undefined
  getInitialMode: () => SplitMode | undefined
  getInitialSplitConfig: () => SplitConfig | null | undefined
  getDefaultSplitWeights: () => Readonly<Record<string, number>> | undefined
  getDefaultSplitPercents: () => Readonly<Record<string, number>> | undefined
  getIsRefund: () => boolean
  getResetKey: () => number
  getLocale: () => string
  t: TranslateFn
  onUpdateSplitConfig: (value: SplitConfig | null) => void
  onUpdateSplitPreview: (value: SplitConfig | null) => void
  onValidityChange: (isValid: boolean) => void
  onErrorChange: (message: string | null) => void
}

function syncReactiveRecord<T>(
  target: Record<string, T>,
  source: Readonly<Record<string, T>>,
) {
  for (const key of Object.keys(target)) {
    if (!(key in source)) {
      delete target[key]
    }
  }
  for (const [key, value] of Object.entries(source)) {
    target[key] = value
  }
}

export function useQuickSplit(options: UseQuickSplitOptions) {
  // 1. 基礎響應式狀態（宣告在所有 computed 與 watch 之前，避免 TDZ）
  const mode = ref<SplitTabMode>(normalizeTabMode(options.getInitialMode()))
  const payerId = ref<string>(
    options.getDefaultPayerId() || options.getMembers()[0]?.id || '',
  )
  const isMultiPayer = ref(false)
  const selectedMultiPayerIds = ref<string[]>([])
  const multiPayerAmounts = reactive<Record<string, number | null>>({})
  const autoDistributePayerIds = ref<string[]>([])
  const hasUserEditedMultiPayer = ref(false)
  const memberStateMap = reactive<Record<string, SplitMemberRowState>>({})

  // 2. 衍生 Computed
  const normalizedTotal = computed(() =>
    normalizePositiveAmount(options.getTotalAmount()),
  )

  // 僅於成員 ID 結構真正異動、preset 切換或外部重設時才重套拆帳預設；避免儲存／刪除子群組更新專案物件時洗掉使用者剛勾選的成員
  const memberIdsSignature = computed(() =>
    options
      .getMembers()
      .map((m) => m.id)
      .join(','),
  )

  const nonPoolMembers = computed(() =>
    options.getMembers().filter((m) => !m.isPool),
  )

  /** 實際計算與儲存之拆帳模式：在「平均分攤」頁籤有填指定額時自動轉為 custom_plus_equal */
  const effectiveSplitMode = computed<SplitMode>(() =>
    resolveEffectiveSplitMode(mode.value, options.getMembers(), memberStateMap),
  )

  const selectedSplitMemberIds = computed<string[]>(() =>
    options
      .getMembers()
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
    const members = options.getMembers()
    if (mode.value !== 'equal') return [...members]
    const selectedSet = new Set(selectedSplitMemberIds.value)
    return members.filter((m) => selectedSet.has(m.id))
  })

  const multiPayerCheck = computed(() =>
    computeMultiPayerCheck({
      isMultiPayer: isMultiPayer.value,
      payerId: payerId.value,
      normalizedTotal: normalizedTotal.value,
      currency: options.getCurrency(),
      members: options.getMembers(),
      multiPayerAmounts,
    }),
  )

  const evaluation = computed(() =>
    evaluateQuickSplit({
      members: options.getMembers(),
      memberStateMap,
      mode: mode.value,
      effectiveSplitMode: effectiveSplitMode.value,
      normalizedTotal: normalizedTotal.value,
      currency: options.getCurrency(),
    }),
  )

  const currentPercentTotal = computed(() =>
    Number(
      options
        .getMembers()
        .reduce(
          (acc, m) => acc + Math.max(0, Number(memberStateMap[m.id]?.percent ?? 0)),
          0,
        )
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

  const dynamicHint = computed(() =>
    buildSplitHint({
      normalizedTotal: normalizedTotal.value,
      isMultiPayer: isMultiPayer.value,
      multiPayerCheck: multiPayerCheck.value,
      evaluation: evaluation.value,
      currentPercentTotal: currentPercentTotal.value,
      isRefund: options.getIsRefund(),
      currency: options.getCurrency(),
      locale: options.getLocale(),
      t: options.t,
    }),
  )

  const splitTabOptions = computed<SegmentedTabOption<SplitTabMode>[]>(() => [
    { value: 'equal', label: options.t('split.tabEqualShort') },
    { value: 'weight', label: options.t('split.tabWeightShort') },
    { value: 'percentage', label: options.t('split.tabPercentShort') },
  ])

  const showResetButton = computed(
    () => mode.value !== 'equal' || effectiveSplitMode.value === 'custom_plus_equal',
  )

  // 3. 互動與狀態操作函式
  function distributeTotalToDefaultPayers(total: number) {
    const targets = autoDistributePayerIds.value
    if (targets.length <= 1) return
    const nextAmounts = computeDistributedPayerAmounts(
      options.getMembers(),
      targets,
      total,
      options.getCurrency(),
    )
    syncReactiveRecord(multiPayerAmounts, nextAmounts)
  }

  function applyPresetFromConfig(config: SplitConfig | null | undefined) {
    const hydrated = hydrateQuickSplitState({
      members: options.getMembers(),
      currency: options.getCurrency(),
      totalAmount: options.getTotalAmount(),
      initialMode: options.getInitialMode(),
      initialSplitConfig: config,
      defaultPayerId: options.getDefaultPayerId(),
      defaultPayerIds: options.getDefaultPayerIds(),
      defaultSplitWeights: options.getDefaultSplitWeights(),
      defaultSplitPercents: options.getDefaultSplitPercents(),
    })

    mode.value = hydrated.mode
    payerId.value = hydrated.payerId
    isMultiPayer.value = hydrated.isMultiPayer
    selectedMultiPayerIds.value = hydrated.selectedMultiPayerIds
    autoDistributePayerIds.value = hydrated.autoDistributePayerIds
    hasUserEditedMultiPayer.value = hydrated.hasUserEditedMultiPayer
    syncReactiveRecord(multiPayerAmounts, hydrated.multiPayerAmounts)
    syncReactiveRecord(memberStateMap, hydrated.memberStates)
  }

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
    const nextStates = buildDefaultMemberStates(
      options.getMembers(),
      options.getDefaultSplitWeights(),
      options.getDefaultSplitPercents(),
    )
    syncReactiveRecord(memberStateMap, nextStates)
  }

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
    const members = options.getMembers()
    if (mode.value === 'weight') {
      for (const m of members) {
        const st = memberStateMap[m.id]
        if (!st) continue
        const on = targetIds.has(m.id)
        st.weight = on ? (st.weight > 0 ? st.weight : 1) : 0
        st.isIncludedInRemainder = on
      }
      return
    }
    if (mode.value === 'percentage') {
      const chosen = members.filter((m) => targetIds.has(m.id))
      const n = chosen.length
      const base = n > 0 ? Math.floor(10000 / n) / 100 : 0
      const firstPct =
        n > 0 ? Number((100 - Number((base * (n - 1)).toFixed(2))).toFixed(2)) : 0
      let seenFirst = false
      for (const m of members) {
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
    for (const m of members) {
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
    const pool =
      nonPoolMembers.value.length > 0 ? nonPoolMembers.value : options.getMembers()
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
    const members = options.getMembers()
    mode.value = nextMode
    if (nextMode === 'equal') {
      const anyChecked = members.some(
        (m) => memberStateMap[m.id]?.isIncludedInRemainder,
      )
      if (!anyChecked) {
        const hasNonPool = members.some((m) => !m.isPool)
        for (const member of members) {
          if (memberStateMap[member.id]) {
            memberStateMap[member.id].isIncludedInRemainder = hasNonPool
              ? !member.isPool
              : true
          }
        }
      }
    } else if (nextMode === 'weight') {
      const totalW = members.reduce((sum, m) => {
        const w = Number(memberStateMap[m.id]?.weight)
        return sum + (Number.isFinite(w) && w > 0 ? w : 0)
      }, 0)
      if (totalW <= 0) {
        const hasNonPool = members.some((m) => !m.isPool)
        const weightsPreset = options.getDefaultSplitWeights()
        for (const member of members) {
          if (memberStateMap[member.id]) {
            const w = resolveDefaultWeight(
              member.id,
              hasNonPool ? !member.isPool : true,
              weightsPreset,
            )
            memberStateMap[member.id].weight = w
            memberStateMap[member.id].isIncludedInRemainder = w > 0
          }
        }
      }
    } else if (nextMode === 'percentage') {
      const totalPct = members.reduce(
        (sum, m) => sum + (memberStateMap[m.id]?.percent ?? 0),
        0,
      )
      if (totalPct <= 0) {
        const defaultPercents = resolveDefaultPercents(
          members,
          options.getDefaultSplitPercents(),
        )
        members.forEach((member, idx) => {
          if (memberStateMap[member.id]) {
            memberStateMap[member.id].percent = defaultPercents[idx] ?? 0
          }
        })
      }
    }
  }

  // 4. Watch 生命週期（統一置於所有 computed 與函式之後，確保 immediate 觸發無 TDZ）
  watch(
    () =>
      [
        memberIdsSignature.value,
        options.getInitialSplitConfig(),
        options.getResetKey(),
      ] as const,
    ([, nextConfig]) => {
      applyPresetFromConfig(nextConfig)
    },
    { immediate: true, deep: true },
  )

  watch(
    () => [normalizedTotal.value, options.getCurrency()] as const,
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

  watch(
    [
      evaluation,
      payerId,
      isMultiPayer,
      multiPayerCheck,
      mode,
      normalizedTotal,
      dynamicHint,
    ],
    () => {
      const payload = buildSplitEmitPayload({
        members: options.getMembers(),
        memberStateMap,
        mode: mode.value,
        effectiveSplitMode: effectiveSplitMode.value,
        normalizedTotal: normalizedTotal.value,
        payerId: payerId.value,
        isMultiPayer: isMultiPayer.value,
        multiPayerCheck: multiPayerCheck.value,
        evaluation: evaluation.value,
        dynamicHint: dynamicHint.value,
      })

      options.onErrorChange(payload.errorText)
      options.onUpdateSplitPreview(payload.splitPreview)
      options.onUpdateSplitConfig(payload.splitConfig)
      options.onValidityChange(payload.isValid)
    },
    { immediate: true },
  )

  return {
    mode,
    payerId,
    isMultiPayer,
    selectedMultiPayerIds,
    multiPayerAmounts,
    memberStateMap,
    normalizedTotal,
    nonPoolMembers,
    effectiveSplitMode,
    selectedSplitMemberIds,
    displayedSplitMembers,
    multiPayerCheck,
    evaluation,
    currentPercentTotal,
    shareByMemberId,
    dynamicHint,
    splitTabOptions,
    showResetButton,
    handleUpdateSelectedMultiPayerIds,
    handleUpdateMultiPayerAmount,
    resetAllSharesToEqual,
    toggleSplitMember,
    selectAllMembers,
    selectNoneMembers,
    applySplitGroup,
    handleUpdateMemberCustomAmount,
    handleUpdateMemberWeight,
    handleUpdateMemberPercent,
    handleToggleMemberRemainder,
    stepMemberWeight,
    handleSwitchMode,
  }
}
