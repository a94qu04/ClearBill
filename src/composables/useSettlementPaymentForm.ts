import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { fromMinorUnits, toMinorUnits } from '@/core/currency'
import { buildOrderedCurrencyOptions, getTodayIso } from '@/core/ledgerHelpers'
import type { Project, Transaction } from '@/schemas/ledgerSchema'

export type SettlementRateSourceKind =
  | 'same'
  | 'live'
  | 'remembered'
  | 'estimated'
  | 'saved'
  | 'missing'

export interface UseSettlementPaymentFormOptions {
  open: () => boolean
  project: () => Project | null
  editingTx: () => Transaction | null
  initialFromId: () => string
  initialToId: () => string
  suggestedAmount: () => number | null
  currency: () => string | null
  onSaved: (message: string) => void
  onClose: () => void
  onDelete: (id: string) => void
}

/**
 * 管理還款記錄／編輯彈窗的表單狀態、多幣別匯率解析、建議金額折算、防呆驗證與送出流程。
 */
export function useSettlementPaymentForm(
  options: UseSettlementPaymentFormOptions,
) {
  const { t } = useI18n()
  const store = useLedgerStore()

  let lastAutoFilledAmount: number | null = null
  const fromId = ref('')
  const toId = ref('')
  const amount = ref<number | null>(null)
  const payCurrency = ref('TWD')
  const exchangeRate = ref<number | null>(1)
  const exchangeRateSource = ref<SettlementRateSourceKind>('same')
  const isFetchingRate = ref(false)
  const isSubmitting = ref(false)
  const date = ref(getTodayIso())
  const datePanelExpanded = ref(false)
  const note = ref('')
  const errorText = ref('')

  const suggestedCurrency = computed<string>(() => {
    const rawCur = options.currency()
    if (rawCur) return rawCur.trim().toUpperCase()
    const proj = options.project()
    if (proj) return store.getProjectSettlementCurrency(proj)
    return store.defaultCurrency
  })

  const projectSettlementCurrency = computed<string>(() => {
    const proj = options.project()
    if (proj) return store.getProjectSettlementCurrency(proj)
    return suggestedCurrency.value
  })

  const projectBaseCurrency = computed<string>(
    () =>
      options.project()?.baseCurrency.trim().toUpperCase() ||
      store.defaultCurrency,
  )

  /** 優先置頂排列：1. 記帳幣別、2. 結帳幣別、3. 目前選中／其餘常用幣別 */
  const orderedCurrencies = computed(() =>
    buildOrderedCurrencyOptions({
      baseCurrency: projectBaseCurrency.value,
      settlementCurrency: projectSettlementCurrency.value,
      availableCurrencies: store.availableCurrencies,
      extraCurrencies: [suggestedCurrency.value, payCurrency.value],
      tags: {
        base: t('settle.currencyTagBaseShort'),
        settlement: t('settle.currencyTagSettlementShort'),
        both: t('settle.currencyTagBothShort'),
      },
    }),
  )

  const currencyOptions = computed<string[]>(
    () => orderedCurrencies.value.currencies,
  )
  const currencyOptionLabels = computed<Record<string, string>>(
    () => orderedCurrencies.value.labels,
  )

  const needsExchangeRate = computed(() => {
    const proj = options.project()
    if (!proj) return false
    return (
      payCurrency.value.trim().toUpperCase() !==
      proj.baseCurrency.trim().toUpperCase()
    )
  })

  const convertedBasePreview = computed(() => {
    const amt = amount.value ?? 0
    const rate = exchangeRate.value ?? 0
    if (amt <= 0 || rate <= 0) return 0
    return amt * rate
  })

  const resolvedSettlement = computed(() => {
    const proj = options.project()
    return proj ? store.getProjectSettlementOptions(proj) : null
  })

  function resolvePayCurrencyRateToBase(fromCurrency: string): {
    rate: number | null
    source: SettlementRateSourceKind
  } {
    const proj = options.project()
    if (!proj) return { rate: null, source: 'missing' }
    const cur = fromCurrency.trim().toUpperCase()
    const base = proj.baseCurrency.trim().toUpperCase()
    if (cur === base) return { rate: 1, source: 'same' }
    const resolved = resolvedSettlement.value
    if (
      resolved &&
      cur === resolved.settlementCurrency &&
      resolved.settlementToBase.rate !== null
    ) {
      return {
        rate: resolved.settlementToBase.rate,
        source:
          resolved.settlementToBase.source === 'custom'
            ? 'saved'
            : resolved.settlementToBase.source,
      }
    }
    return store.getEffectiveExchangeRateWithSource(cur, base)
  }

  function computeConvertedSuggestedForCurrency(
    targetCurrency: string,
  ): number | null {
    const suggested = options.suggestedAmount()
    if (options.editingTx() || suggested === null || suggested <= 0) {
      return null
    }
    const origCur = suggestedCurrency.value
    const targetCur = targetCurrency.trim().toUpperCase()
    if (origCur === targetCur) {
      return suggested
    }
    const resolved = resolvedSettlement.value
    let rate: number | null = null
    if (
      resolved &&
      origCur === resolved.settlementCurrency &&
      targetCur === resolved.projectBaseCurrency &&
      resolved.settlementToBase.rate !== null
    ) {
      rate = resolved.settlementToBase.rate
    } else if (
      resolved &&
      origCur === resolved.projectBaseCurrency &&
      targetCur === resolved.settlementCurrency &&
      resolved.baseToSettlement.rate !== null
    ) {
      rate = resolved.baseToSettlement.rate
    } else {
      rate = store.getEffectiveExchangeRate(origCur, targetCur)
    }
    if (rate === null || !Number.isFinite(rate) || rate <= 0) return null
    const units = toMinorUnits(suggested * rate, targetCur)
    return fromMinorUnits(units, targetCur)
  }

  const equivalentSuggestedInSelectedCurrency = computed<number | null>(() => {
    const suggested = options.suggestedAmount()
    if (options.editingTx() || suggested === null || suggested <= 0) {
      return null
    }
    const origCur = suggestedCurrency.value
    const targetCur = payCurrency.value.trim().toUpperCase()
    if (origCur === targetCur) return null
    return computeConvertedSuggestedForCurrency(targetCur)
  })

  function applyEquivalentSuggestedAmount() {
    const converted = equivalentSuggestedInSelectedCurrency.value
    if (converted === null || converted <= 0) return
    amount.value = converted
    lastAutoFilledAmount = converted
  }

  watch(
    () =>
      [
        options.open(),
        options.project()?.id,
        options.editingTx()?.id,
        options.initialFromId(),
        options.initialToId(),
        options.suggestedAmount(),
        options.currency(),
      ] as const,
    ([isOpen]) => {
      const proj = options.project()
      if (!isOpen || !proj) return
      errorText.value = ''
      datePanelExpanded.value = false

      const editing = options.editingTx()
      if (editing && editing.splitConfig) {
        fromId.value = editing.splitConfig.payerId
        toId.value = editing.splitConfig.shares[0]?.memberId ?? ''
        amount.value = editing.amount
        payCurrency.value = editing.currency.trim().toUpperCase()
        if (payCurrency.value === proj.baseCurrency.trim().toUpperCase()) {
          exchangeRate.value = 1
          exchangeRateSource.value = 'same'
        } else if (editing.exchangeRateToBase > 0) {
          exchangeRate.value = editing.exchangeRateToBase
          exchangeRateSource.value = 'saved'
        } else {
          const resolved = store.getEffectiveExchangeRateWithSource(
            payCurrency.value,
            proj.baseCurrency,
          )
          exchangeRate.value = resolved.rate
          exchangeRateSource.value = resolved.source
        }
        date.value = editing.date
        note.value = editing.note ?? ''
        lastAutoFilledAmount = null
        return
      }

      fromId.value = options.initialFromId() || proj.members[0]?.id || ''
      toId.value = options.initialToId() || proj.members[1]?.id || ''
      payCurrency.value = suggestedCurrency.value
      const initialResolved = resolvePayCurrencyRateToBase(payCurrency.value)
      exchangeRate.value = initialResolved.rate
      exchangeRateSource.value = initialResolved.source
      const suggested = options.suggestedAmount()
      amount.value = suggested ?? null
      lastAutoFilledAmount = suggested ?? null
      date.value = getTodayIso()
      note.value = ''
    },
    { immediate: true },
  )

  /** 僅由使用者主動切換幣別時重算匯率與建議金額，避免編輯開啟時覆寫歷史匯率 */
  function handleUserCurrencyChange(nextCur: string) {
    const cur = nextCur.trim().toUpperCase()
    const proj = options.project()
    if (!cur || !proj) return
    if (payCurrency.value === cur) return
    payCurrency.value = cur
    const resolved = resolvePayCurrencyRateToBase(cur)
    exchangeRate.value = resolved.rate
    exchangeRateSource.value = resolved.source

    // 新增還款切換幣別時，若使用者尚未手動修改金額則自動依匯率折算金額，避免誤把台幣數字當日幣送出
    if (!options.editingTx()) {
      const shouldAutoUpdate =
        amount.value === null ||
        (lastAutoFilledAmount !== null &&
          Math.abs(amount.value - lastAutoFilledAmount) < 0.0001)
      if (shouldAutoUpdate) {
        const converted = computeConvertedSuggestedForCurrency(cur)
        if (converted !== null && converted > 0) {
          amount.value = converted
          lastAutoFilledAmount = converted
        }
      }
    }
  }

  async function handleRefreshRate() {
    const proj = options.project()
    if (!proj || !needsExchangeRate.value || isFetchingRate.value) return
    isFetchingRate.value = true
    try {
      await store.refreshExchangeRates(true)
      const live = store.getLiveExchangeRate(
        payCurrency.value,
        proj.baseCurrency,
      )
      if (live !== null && live > 0) {
        exchangeRate.value = live
        exchangeRateSource.value = 'live'
      }
    } finally {
      isFetchingRate.value = false
    }
  }

  async function handleSubmit() {
    if (isSubmitting.value) return
    errorText.value = ''
    const proj = options.project()
    if (!proj) return

    const rawNumericAmount = amount.value ?? 0
    if (!Number.isFinite(rawNumericAmount) || rawNumericAmount <= 0) {
      errorText.value = t('validation.amountRequired')
      return
    }
    if (rawNumericAmount > 1e12) {
      errorText.value = t('validation.amountTooLarge')
      return
    }
    if (!fromId.value || !toId.value || fromId.value === toId.value) {
      errorText.value = t('validation.sameMemberSettlement')
      return
    }

    const normalizedPayCurrency = payCurrency.value.trim().toUpperCase()
    const numericAmount = fromMinorUnits(
      toMinorUnits(rawNumericAmount, normalizedPayCurrency),
      normalizedPayCurrency,
    )
    if (numericAmount <= 0) {
      errorText.value = t('validation.amountRequired')
      return
    }
    const rateToBase = needsExchangeRate.value ? (exchangeRate.value ?? 0) : 1
    if (
      needsExchangeRate.value &&
      (!Number.isFinite(rateToBase) || rateToBase <= 0 || rateToBase > 1e9)
    ) {
      errorText.value = t('validation.exchangeRateRequired')
      return
    }

    isSubmitting.value = true
    try {
      store.rememberLastExpenseProject(proj.id)
      if (needsExchangeRate.value && rateToBase > 0) {
        store.rememberExchangeRate(
          normalizedPayCurrency,
          proj.baseCurrency,
          rateToBase,
        )
      }

      const editing = options.editingTx()
      if (editing) {
        await store.updateTransaction(editing.id, {
          projectId: proj.id,
          type: 'transfer',
          amount: numericAmount,
          currency: normalizedPayCurrency,
          exchangeRateToBase: rateToBase,
          categoryKey: 'cat_settlement',
          date: date.value || getTodayIso(),
          time: '00:00',
          note: note.value,
          splitConfig: {
            payerId: fromId.value,
            mode: 'custom_plus_equal',
            shares: [
              {
                memberId: toId.value,
                finalAmount: numericAmount,
                customAmount: numericAmount,
                isIncludedInRemainder: false,
              },
            ],
          },
        })
        options.onSaved(t('daily.updatedToast'))
        options.onClose()
        return
      }

      await store.recordSettlementPayment({
        projectId: proj.id,
        fromMemberId: fromId.value,
        toMemberId: toId.value,
        amount: numericAmount,
        currency: normalizedPayCurrency,
        exchangeRateToBase: rateToBase,
        date: date.value || getTodayIso(),
        note: note.value,
      })
      options.onSaved(t('settle.paymentRecordedToast'))
      options.onClose()
    } catch {
      errorText.value = t('home.saveFailed')
    } finally {
      isSubmitting.value = false
    }
  }

  const isDirty = computed(() => {
    if (!options.open() || !options.project()) return false
    if (options.editingTx()) return true
    const changedAmount =
      amount.value !== null &&
      amount.value > 0 &&
      amount.value !== lastAutoFilledAmount
    return changedAmount || note.value.trim().length > 0
  })

  async function requestClose() {
    if (isSubmitting.value) return
    if (isDirty.value) {
      const confirmed = await askConfirm({
        title: t('project.discardChangesTitle'),
        message: t('project.discardChangesMessage'),
        confirmText: t('project.discardButton'),
        tone: 'danger',
      })
      if (!confirmed) return
    }
    options.onClose()
  }

  async function handleDeleteEditingTx() {
    const editing = options.editingTx()
    if (!editing || isSubmitting.value) return
    const confirmed = await askConfirm({
      title: t('home.deleteTx'),
      message: t('project.deleteTxConfirm'),
      confirmText: t('home.deleteTx'),
      tone: 'danger',
    })
    if (!confirmed) return
    options.onDelete(editing.id)
    options.onClose()
  }

  return {
    fromId,
    toId,
    amount,
    payCurrency,
    exchangeRate,
    exchangeRateSource,
    isFetchingRate,
    isSubmitting,
    date,
    datePanelExpanded,
    note,
    errorText,
    suggestedCurrency,
    projectSettlementCurrency,
    projectBaseCurrency,
    currencyOptions,
    currencyOptionLabels,
    needsExchangeRate,
    convertedBasePreview,
    equivalentSuggestedInSelectedCurrency,
    isDirty,
    applyEquivalentSuggestedAmount,
    handleUserCurrencyChange,
    handleRefreshRate,
    handleSubmit,
    requestClose,
    handleDeleteEditingTx,
  }
}
