import { computed, ref, watch } from 'vue'
import type { Project, ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import type { SettleUpResult } from '@/core/settleUpEngine'
import type { SettlementRateSource } from '@/core/settlementRateResolver'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'

export type SettleRateMode = 'per_tx' | 'live' | 'custom'

export interface OriginalRateSummaryItem {
  currency: string
  text: string
}

export interface SettleRateStoreBridge {
  getAvailableCurrencies: () => readonly string[]
  getLiveRatesFetchedAt: () => number | null
  getIsRefreshingLiveRates: () => boolean
  getProjectSettlementRateMode: (project: Project) => SettleRateMode
  getProjectCustomRatesForTarget: (
    project: Project,
    targetCurrency: string,
  ) => Record<string, number> | undefined
  getLiveExchangeRate: (from: string, to: string) => number | null
  getEffectiveExchangeRate: (from: string, to: string) => number | null
  getEffectiveExchangeRateWithSource: (
    from: string,
    to: string,
  ) => { rate: number | null; source: SettlementRateSource }
  refreshExchangeRates: (force: boolean) => Promise<unknown>
  updateProjectSettlementCurrency: (
    projectId: string,
    currency: string,
  ) => Promise<unknown>
  updateProjectSettlementRateConfig: (
    projectId: string,
    mode: SettleRateMode,
    customRates?: Record<string, number>,
  ) => Promise<unknown>
}

export interface UseSettleRatePanelOptions {
  getProject: () => Project
  getSettleUp: () => SettleUpResult
  getBaseSettleUp: () => SettleUpResult | null
  getExpenses: () => Transaction[]
  getRawExpenses: () => Transaction[]
  getSettlements: () => Transaction[]
  getSettlementCurrency: () => string
  getIsCrossCurrencySettlement: () => boolean
  getBaseToSettlementRate: () => number | null
  getSelectedStatsMemberIds: () => string[] | undefined
  getLocale: () => string
  t: (key: string, params?: Record<string, unknown>) => string
  store: SettleRateStoreBridge
  onToast: (message: string) => void
  onUpdateSelectedStatsMemberIds: (ids: string[]) => void
}

/**
 * 過濾出參與消費結構統計之真人成員（若全為公費則回退全成員）
 */
export function computeHumanStatsMembers(
  members: readonly ProjectMember[],
): ProjectMember[] {
  const humans = members.filter((m) => !m.isPool)
  return humans.length > 0 ? humans : [...members]
}

/**
 * 計算點擊單一成員圓圈後的新選取名單（全選狀態下點一人會切為只看該成員）
 */
export function computeNextSelectedStatsMemberIds(
  humanMemberIds: readonly string[],
  currentSelectedIds: ReadonlySet<string>,
  targetMemberId: string,
): string[] {
  const isAllSelected =
    humanMemberIds.length === 0 ||
    humanMemberIds.every((id) => currentSelectedIds.has(id))
  if (isAllSelected) {
    return [targetMemberId]
  }
  const next = new Set(currentSelectedIds)
  if (next.has(targetMemberId)) {
    next.delete(targetMemberId)
  } else {
    next.add(targetMemberId)
  }
  return Array.from(next)
}

/**
 * 依選取成員計算顯示之總支出金額
 */
export function computeDisplayedTotalSpend(
  settleUp: SettleUpResult | null | undefined,
  selectedMemberIds: ReadonlySet<string>,
  isAllSelected: boolean,
): number | null {
  if (!settleUp) return null
  if (isAllSelected) {
    return settleUp.totalProjectExpense
  }
  if (selectedMemberIds.size === 0) return 0
  return settleUp.balances
    .filter((b) => selectedMemberIds.has(b.memberId))
    .reduce((acc, b) => acc + b.totalExpense, 0)
}

/**
 * 彙總各外幣於原始交易中實際記錄的匯率範圍（供「各筆原匯率」模式呈現）
 */
export function computeOriginalRatesSummary(
  rawExpenses: readonly Transaction[],
  settlements: readonly Transaction[],
  projectBaseCurrency: string,
): OriginalRateSummaryItem[] {
  const base = projectBaseCurrency.trim().toUpperCase()
  const byCur = new Map<string, number[]>()
  for (const tx of [...rawExpenses, ...settlements]) {
    if (tx.isDeleted) continue
    const cur = tx.currency.trim().toUpperCase()
    if (!cur || cur === base) continue
    const r = tx.exchangeRateToBase
    if (Number.isFinite(r) && r > 0) {
      const list = byCur.get(cur)
      if (list) list.push(r)
      else byCur.set(cur, [r])
    }
  }
  const result: OriginalRateSummaryItem[] = []
  for (const [cur, rates] of byCur.entries()) {
    const min = Math.min(...rates)
    const max = Math.max(...rates)
    const text =
      Math.abs(max - min) < 0.00001
        ? `1 ${cur} = ${min} ${base}`
        : `1 ${cur} = ${min} ~ ${max} ${base}`
    result.push({ currency: cur, text })
  }
  return result
}

/**
 * 產生自訂結算匯率草稿（savedBucket > live > 僅同幣別時之 rawExpenses > effectiveRate）
 */
export function buildCustomSettleRateDrafts(params: {
  foreignCurrencies: readonly string[]
  settlementCurrency: string
  projectBaseCurrency: string
  savedBucket?: Record<string, number>
  rawExpenses: readonly Transaction[]
  getLiveRate: (from: string, to: string) => number | null
  getEffectiveRate: (from: string, to: string) => number | null
}): Record<string, string> {
  const target = params.settlementCurrency
  const base = params.projectBaseCurrency.trim().toUpperCase()
  const next: Record<string, string> = {}
  for (const cur of params.foreignCurrencies) {
    const saved = params.savedBucket?.[cur]
    const live = params.getLiveRate(cur, target)
    // 僅當結帳幣別等同記帳主幣別時，才從「原始未覆寫交易」取回原記帳匯率，避免讀取覆寫副本
    const fallbackTx =
      target === base
        ? params.rawExpenses.find(
            (tx) =>
              tx.currency.trim().toUpperCase() === cur &&
              tx.exchangeRateToBase > 0,
          )?.exchangeRateToBase
        : undefined
    const val =
      saved ?? live ?? fallbackTx ?? params.getEffectiveRate(cur, target)
    next[cur] = val !== undefined && val !== null ? String(val) : ''
  }
  return next
}

/**
 * 解析並驗證自訂結算匯率草稿（strict=true 時任一外幣無效即阻擋）
 */
export function parseCustomSettleRateDrafts(
  foreignCurrencies: readonly string[],
  drafts: Record<string, string>,
  strict: boolean,
):
  | { ok: true; rates: Record<string, number> }
  | { ok: false; invalidCurrency: string } {
  const parsedMap: Record<string, number> = {}
  for (const cur of foreignCurrencies) {
    const raw = drafts[cur]
    const val =
      raw !== undefined && String(raw).trim() !== '' ? Number(raw) : Number.NaN
    if (!Number.isFinite(val) || val <= 0) {
      if (strict) {
        return { ok: false, invalidCurrency: cur }
      }
      continue
    }
    parsedMap[cur] = val
  }
  return { ok: true, rates: parsedMap }
}

/**
 * 結算頁頂部總支出統計、結帳幣別切換與三模式匯率抽屜狀態管理
 */
export function useSettleRatePanel(options: UseSettleRatePanelOptions) {
  const rateSettingsExpanded = ref(false)
  const customSettleRateDrafts = ref<Record<string, string>>({})

  const currentRateMode = computed<SettleRateMode>(() =>
    options.store.getProjectSettlementRateMode(options.getProject()),
  )

  const currentRateModeLabel = computed(() => {
    if (currentRateMode.value === 'live') return options.t('rates.modeLive')
    if (currentRateMode.value === 'custom') return options.t('rates.modeCustom')
    return options.t('rates.modePerTx')
  })

  const currentRateBasisDescription = computed(() => {
    if (currentRateMode.value === 'live') {
      return options.t('rates.basisLive')
    }
    if (currentRateMode.value === 'custom') {
      return options.t('rates.basisCustom')
    }
    if (options.getIsCrossCurrencySettlement()) {
      const rate = options.getBaseToSettlementRate()
      if (rate !== null) {
        return options.t('rates.basisPerTxCrossBase', {
          base: options.getProject().baseCurrency,
          rate,
          target: options.getSettlementCurrency(),
        })
      }
      return options.t('rates.basisPerTxCrossBaseMissing', {
        base: options.getProject().baseCurrency,
        target: options.getSettlementCurrency(),
      })
    }
    return options.t('rates.basisPerTxSameBase')
  })

  const settlementCurrencyChoices = computed<string[]>(() => {
    const set = new Set<string>(options.store.getAvailableCurrencies())
    set.add(options.getProject().baseCurrency.trim().toUpperCase())
    set.add(options.getSettlementCurrency())
    for (const tx of options.getExpenses()) {
      if (tx.currency) set.add(tx.currency.trim().toUpperCase())
    }
    return Array.from(set)
  })

  const foreignCurrenciesInProject = computed<string[]>(() => {
    const target = options.getSettlementCurrency()
    const set = new Set<string>()
    for (const tx of [...options.getExpenses(), ...options.getSettlements()]) {
      const cur = tx.currency.trim().toUpperCase()
      if (cur && cur !== target) set.add(cur)
    }
    return Array.from(set)
  })

  const originalRatesSummary = computed<OriginalRateSummaryItem[]>(() =>
    computeOriginalRatesSummary(
      options.getRawExpenses(),
      options.getSettlements(),
      options.getProject().baseCurrency,
    ),
  )

  const formattedLiveRatesFetchedAt = computed(() => {
    const ts = options.store.getLiveRatesFetchedAt()
    if (!ts) return ''
    try {
      return new Intl.DateTimeFormat(options.getLocale(), {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  })

  const humanMembers = computed(() =>
    computeHumanStatsMembers(options.getProject().members),
  )

  const selectedMemberIdSet = computed<Set<string>>(() => {
    const selected = options.getSelectedStatsMemberIds()
    if (!selected) {
      return new Set(humanMembers.value.map((m) => m.id))
    }
    return new Set(selected)
  })

  const isAllStatsMembersSelected = computed(() => {
    if (humanMembers.value.length === 0) return true
    return humanMembers.value.every((m) => selectedMemberIdSet.value.has(m.id))
  })

  const displayedTotalSpend = computed<number>(
    () =>
      computeDisplayedTotalSpend(
        options.getSettleUp(),
        selectedMemberIdSet.value,
        isAllStatsMembersSelected.value,
      ) ?? 0,
  )

  const displayedBaseTotalSpend = computed<number | null>(() =>
    computeDisplayedTotalSpend(
      options.getBaseSettleUp(),
      selectedMemberIdSet.value,
      isAllStatsMembersSelected.value,
    ),
  )

  const rateModeOptions = computed<SegmentedTabOption<SettleRateMode>[]>(() => [
    { value: 'per_tx', label: options.t('rates.modePerTx') },
    { value: 'live', label: options.t('rates.modeLive') },
    { value: 'custom', label: options.t('rates.modeCustom') },
  ])

  function syncSettleRateDrafts() {
    const project = options.getProject()
    const target = options.getSettlementCurrency()
    customSettleRateDrafts.value = buildCustomSettleRateDrafts({
      foreignCurrencies: foreignCurrenciesInProject.value,
      settlementCurrency: target,
      projectBaseCurrency: project.baseCurrency,
      savedBucket: options.store.getProjectCustomRatesForTarget(
        project,
        target,
      ),
      rawExpenses: options.getRawExpenses(),
      getLiveRate: options.store.getLiveExchangeRate,
      getEffectiveRate: options.store.getEffectiveExchangeRate,
    })
  }

  // 宣告於 currentRateMode 與 foreignCurrenciesInProject 之後以避免 TDZ 例外
  watch(
    () => [
      options.getProject().id,
      options.getSettlementCurrency(),
      options.getProject().baseCurrency,
      currentRateMode.value,
      JSON.stringify(
        options.store.getProjectCustomRatesForTarget(
          options.getProject(),
          options.getSettlementCurrency(),
        ) ?? {},
      ),
      foreignCurrenciesInProject.value.join(','),
    ],
    () => {
      syncSettleRateDrafts()
    },
    { immediate: true },
  )

  function toggleStatsMember(memberId: string) {
    const nextIds = computeNextSelectedStatsMemberIds(
      humanMembers.value.map((m) => m.id),
      selectedMemberIdSet.value,
      memberId,
    )
    options.onUpdateSelectedStatsMemberIds(nextIds)
  }

  function toggleSelectAllStatsMembers() {
    if (isAllStatsMembersSelected.value) {
      options.onUpdateSelectedStatsMemberIds([])
    } else {
      options.onUpdateSelectedStatsMemberIds(
        humanMembers.value.map((m) => m.id),
      )
    }
  }

  function updateCustomRateDraft(currency: string, value: string) {
    customSettleRateDrafts.value = {
      ...customSettleRateDrafts.value,
      [currency]: value,
    }
  }

  async function handleChangeSettlementCurrency(nextCurrency: string) {
    if (!nextCurrency || nextCurrency === options.getSettlementCurrency()) {
      return
    }
    if (!options.store.getLiveRatesFetchedAt()) {
      void options.store.refreshExchangeRates(false)
    }
    await options.store.updateProjectSettlementCurrency(
      options.getProject().id,
      nextCurrency,
    )
    options.onToast(
      options.t('rates.settlementCurrencyChangedToast', {
        currency: nextCurrency,
      }),
    )
  }

  async function handleSelectSettleRateMode(mode: SettleRateMode) {
    if (mode === 'live' && !options.store.getLiveRatesFetchedAt()) {
      await options.store.refreshExchangeRates(false)
    }
    if (mode === 'custom') {
      const parsed = parseCustomSettleRateDrafts(
        foreignCurrenciesInProject.value,
        customSettleRateDrafts.value,
        false,
      )
      await options.store.updateProjectSettlementRateConfig(
        options.getProject().id,
        'custom',
        parsed.ok ? parsed.rates : {},
      )
    } else {
      await options.store.updateProjectSettlementRateConfig(
        options.getProject().id,
        mode,
      )
    }
  }

  async function handleSaveCustomSettleRates(): Promise<boolean> {
    const parsed = parseCustomSettleRateDrafts(
      foreignCurrenciesInProject.value,
      customSettleRateDrafts.value,
      true,
    )
    if (!parsed.ok) {
      options.onToast(options.t('validation.exchangeRateRequired'))
      return false
    }
    await options.store.updateProjectSettlementRateConfig(
      options.getProject().id,
      'custom',
      parsed.rates,
    )
    options.onToast(options.t('rates.settleCustomAppliedToast'))
    return true
  }

  function getCustomLiveReferenceRate(cur: string): number | null {
    const target = options.getSettlementCurrency()
    return (
      options.store.getLiveExchangeRate(cur, target) ??
      options.store.getEffectiveExchangeRateWithSource(cur, target).rate
    )
  }

  function getLiveEffectiveRateWithSource(cur: string): {
    rate: number | null
    source: SettlementRateSource
  } {
    return options.store.getEffectiveExchangeRateWithSource(
      cur,
      options.getSettlementCurrency(),
    )
  }

  async function handleFillLiveToCustomSettleRate(cur: string) {
    const target = options.getSettlementCurrency()
    let live = options.store.getLiveExchangeRate(cur, target)
    if (live === null) {
      await options.store.refreshExchangeRates(true)
      live = options.store.getLiveExchangeRate(cur, target)
    }
    if (live === null) {
      options.onToast(options.t('project.liveRateUnavailableToast'))
      return
    }
    updateCustomRateDraft(cur, String(live))
    await handleSaveCustomSettleRates()
  }

  async function handleRefreshRatesInSettle() {
    const res = await options.store.refreshExchangeRates(true)
    if (res) {
      options.onToast(options.t('rates.refreshedToast'))
    } else {
      options.onToast(options.t('project.liveRateUnavailableToast'))
    }
  }

  return {
    rateSettingsExpanded,
    customSettleRateDrafts,
    currentRateMode,
    currentRateModeLabel,
    currentRateBasisDescription,
    settlementCurrencyChoices,
    foreignCurrenciesInProject,
    originalRatesSummary,
    formattedLiveRatesFetchedAt,
    humanMembers,
    selectedMemberIdSet,
    isAllStatsMembersSelected,
    displayedTotalSpend,
    displayedBaseTotalSpend,
    rateModeOptions,
    syncSettleRateDrafts,
    toggleStatsMember,
    toggleSelectAllStatsMembers,
    updateCustomRateDraft,
    handleChangeSettlementCurrency,
    handleSelectSettleRateMode,
    handleSaveCustomSettleRates,
    getCustomLiveReferenceRate,
    getLiveEffectiveRateWithSource,
    handleFillLiveToCustomSettleRate,
    handleRefreshRatesInSettle,
  }
}
