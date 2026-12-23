import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { useLedgerStore, type ManagedCategory } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { useBeforeUnloadGuard } from '@/composables/useModalLayer'
import { formatCurrencyAmount } from '@/core/currency'
import { findPotentialDuplicateTransaction } from '@/core/duplicateDetector'
import { calculateSettleUp } from '@/core/settleUpEngine'
import { buildOrderedCurrencyOptions, getTodayIso } from '@/core/ledgerHelpers'
import type { ParsedQuickIntakeResult } from '@/core/quickIntakeParser'
import { compressImageFileToDataUrl } from '@/platform/imageCompressor'
import type {
  FeeBreakdown,
  Project,
  SplitConfig,
  Transaction,
} from '@/schemas/ledgerSchema'
import type { EntryMode } from '@/components/EntryModeSelector.vue'
import {
  buildContinueAddingFormPatch,
  buildInitialExpenseFormState,
  buildProjectSwitchFormPatch,
  computeSplitSummaryMeta,
  resolveExchangeRateForCurrency,
  serializeExpenseFormSnapshot,
  shouldClearExpenseFormError,
  validateAndBuildExpensePayload,
  type ExpenseExchangeRateSource,
  type ExpenseFormErrorKind,
  type ResolvedExchangeRate,
} from '@/composables/expenseFormHelpers'

export interface ExpenseFormProps {
  open: boolean
  project: Project | null
  editingTx: Transaction | null
  duplicateTx: Transaction | null
  prefill: ParsedQuickIntakeResult | null
  allowProjectSwitch: boolean
  initialTxType: 'expense' | 'refund'
}

export interface ExpenseFormCallbacks {
  onClose: () => void
  onSaved: (message: string) => void
  onDelete: (id: string) => void
  onToast: (message: string) => void
  onSwitchEntryMode: (mode: EntryMode) => void
}

export interface CategoryPickerControl {
  resetInlineInput: () => void
  updateScrollButtons: () => void
}

export interface UseExpenseFormOptions {
  props: ExpenseFormProps
  callbacks: ExpenseFormCallbacks
  t: (key: string, params?: Record<string, unknown>) => string
  locale: Ref<string>
  categoryPickerRef: Ref<CategoryPickerControl | null>
  errorBoxRef: Ref<HTMLElement | null>
}

export function useExpenseForm(options: UseExpenseFormOptions) {
  const { props, callbacks, t, locale, categoryPickerRef, errorBoxRef } = options
  const store = useLedgerStore()

  // ===== 1. 響應式狀態（ref） =====
  const txType = ref<'expense' | 'refund'>('expense')
  const splitPreset = ref<SplitConfig | null>(null)
  const splitDraftPreview = ref<SplitConfig | null>(null)
  const splitResetKey = ref(0)
  const amount = ref<number | null>(null)
  const feeBreakdown = ref<FeeBreakdown | null>(null)
  const currency = ref('TWD')
  const exchangeRate = ref<number | null>(1)
  const exchangeRateSource = ref<ExpenseExchangeRateSource>('estimated')
  const isFetchingLiveRate = ref(false)
  const categoryKey = ref<string>(store.categories[0]?.key ?? 'cat_food')
  const note = ref('')
  const date = ref(getTodayIso())
  const time = ref('')
  const links = ref<string[]>([])
  const receiptImages = ref<string[]>([])
  const splitConfig = ref<SplitConfig | null>(null)
  const splitValid = ref(false)
  const splitErrorText = ref<string | null>(null)
  const errorText = ref('')
  const errorKind = ref<ExpenseFormErrorKind | null>(null)

  const ratePanelExpanded = ref(false)
  const dateTimePanelExpanded = ref(false)
  const photoPanelExpanded = ref(false)
  const splitPanelExpanded = ref(false)
  const isSubmitting = ref(false)
  const isCompressingImages = ref(false)
  let formSessionId = 0
  const initialSnapshot = ref('')
  const snapshotReady = ref(false)

  // ===== 2. 衍生計算屬性（computed） =====
  const needsExchangeRate = computed(() => {
    if (!props.project) return false
    return currency.value !== props.project.baseCurrency
  })

  const splitSummaryMeta = computed(() =>
    computeSplitSummaryMeta({
      project: props.project,
      txType: txType.value,
      amount: amount.value,
      currency: currency.value,
      splitConfig: splitConfig.value,
      splitDraftPreview: splitDraftPreview.value,
      splitPreset: splitPreset.value,
      labels: {
        multiReceiverBadge: (count) => t('project.multiReceiverBadge', { count }),
        multiPayerBadge: (count) => t('project.multiPayerBadge', { count }),
        tabWeightShort: t('split.tabWeightShort'),
        tabPercentShort: t('split.tabPercentShort'),
        tabEqualShort: t('split.tabEqualShort'),
        noMemberSelectedShort: t('split.noMemberSelectedShort'),
        allMembersTag: t('split.allMembersTag'),
      },
    }),
  )

  /** 若目前墊付人包含公費袋，計算該專案公費餘額（正數為剩餘現金、負數為超支） */
  const poolBalanceInfo = computed<{
    hasPoolPayer: boolean
    remainingAmount: number
    currency: string
  }>(() => {
    if (!props.project) {
      return { hasPoolPayer: false, remainingAmount: 0, currency: 'TWD' }
    }
    const poolPayer = splitSummaryMeta.value.payers.find((m) => m.isPool)
    if (!poolPayer) {
      return {
        hasPoolPayer: false,
        remainingAmount: 0,
        currency: props.project.baseCurrency,
      }
    }
    const settle =
      props.project.id === store.activeProjectId && store.activeProjectBaseSettleUp
        ? store.activeProjectBaseSettleUp
        : calculateSettleUp(
            store.visibleTransactions.filter(
              (tx) => tx.projectId === props.project?.id,
            ),
            props.project.baseCurrency,
            props.project.members.map((m) => m.id),
          )
    const poolBal = settle.balances.find((b) => b.memberId === poolPayer.id)
    return {
      hasPoolPayer: true,
      remainingAmount: poolBal ? -poolBal.netAmount : 0,
      currency: props.project.baseCurrency,
    }
  })

  const quickRatePresets = computed(() => {
    if (!props.project || !needsExchangeRate.value) return {}
    return store.getQuickExchangeRatePresets(
      currency.value,
      props.project.baseCurrency,
    )
  })

  function resolveCategoryLabel(cat: ManagedCategory): string {
    if (cat.customLabel) return cat.customLabel
    const translated = t(`categories.${cat.key}`)
    return translated === `categories.${cat.key}` ? cat.key : translated
  }

  const allCategories = computed(() =>
    store.categories.map((cat) => ({
      key: cat.key,
      label: resolveCategoryLabel(cat),
      color: cat.color,
      icon: cat.icon,
    })),
  )

  /** 幣別下拉選單：記帳幣別列第一項、結帳幣別列第二項並標記 */
  const orderedCurrencies = computed(() => {
    const baseCur = props.project?.baseCurrency || store.defaultCurrency
    const settleCur = props.project
      ? store.getProjectSettlementCurrency(props.project)
      : baseCur
    return buildOrderedCurrencyOptions({
      baseCurrency: baseCur,
      settlementCurrency: settleCur,
      availableCurrencies: store.availableCurrencies,
      extraCurrencies: [currency.value],
      tags: {
        base: t('settle.currencyTagBaseShort'),
        settlement: t('settle.currencyTagSettlementShort'),
        both: t('settle.currencyTagBothShort'),
      },
    })
  })

  const currencyOptions = computed(() => orderedCurrencies.value.currencies)
  const currencyOptionLabels = computed(() => orderedCurrencies.value.labels)

  const currentLiveRateValue = computed(() => {
    if (!props.project || !needsExchangeRate.value) return null
    return store.getLiveExchangeRate(currency.value, props.project.baseCurrency)
  })

  const formattedRateFetchedTime = computed(() => {
    const ts = store.liveRatesFetchedAt
    if (!ts) return ''
    try {
      return new Intl.DateTimeFormat(locale.value, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts))
    } catch {
      return ''
    }
  })

  function captureFormSnapshot(): string {
    return serializeExpenseFormSnapshot({
      txType: txType.value,
      amount: amount.value ?? null,
      feeBreakdown: feeBreakdown.value ?? null,
      currency: currency.value,
      exchangeRate: exchangeRate.value ?? null,
      categoryKey: categoryKey.value,
      note: note.value,
      date: date.value,
      time: time.value,
      links: links.value,
      receiptCount: receiptImages.value.length,
      splitConfig: splitConfig.value,
    })
  }

  const isDirty = computed(() => {
    if (!props.open || !snapshotReady.value) return false
    if (captureFormSnapshot() !== initialSnapshot.value) {
      return true
    }
    if (!props.editingTx) {
      return (
        (amount.value !== null && amount.value > 0) ||
        note.value.trim().length > 0 ||
        receiptImages.value.length > 0
      )
    }
    return false
  })

  useBeforeUnloadGuard(isDirty)

  // ===== 3. 核心操作函式 =====
  function clearError() {
    errorText.value = ''
    errorKind.value = null
  }

  function showValidationError(kind: ExpenseFormErrorKind, message: string) {
    errorKind.value = kind
    errorText.value = message
    void nextTick(() => {
      errorBoxRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  function resolveRateFromStore(
    fromCurrency: string,
    baseCurrency: string,
  ): ResolvedExchangeRate {
    return resolveExchangeRateForCurrency({
      fromCurrency,
      baseCurrency,
      rememberedRate: store.getRememberedExchangeRate(fromCurrency, baseCurrency),
      liveRate: store.getLiveExchangeRate(fromCurrency, baseCurrency),
    })
  }

  function fmt(val: number, cur: string): string {
    return formatCurrencyAmount(val, cur, locale.value)
  }

  function handleSaveQuickRatePreset(slot: 'cash' | 'card') {
    if (!props.project || !needsExchangeRate.value) return
    const val = exchangeRate.value ?? 0
    if (!Number.isFinite(val) || val <= 0) {
      callbacks.onToast(t('validation.exchangeRateRequired'))
      return
    }
    store.saveQuickExchangeRatePreset(
      currency.value,
      props.project.baseCurrency,
      slot,
      val,
    )
    callbacks.onToast(
      slot === 'cash'
        ? t('rates.cashPresetSavedToast', { rate: val })
        : t('rates.cardPresetSavedToast', { rate: val }),
    )
  }

  function handleApplyQuickRatePreset(val: number) {
    exchangeRate.value = val
    exchangeRateSource.value = 'custom'
  }

  function handleUserCurrencyChange(nextCurrency: string) {
    currency.value = nextCurrency
    if (!props.project) return
    const resolved = resolveRateFromStore(nextCurrency, props.project.baseCurrency)
    exchangeRate.value = resolved.rate
    exchangeRateSource.value = resolved.source
    if (resolved.source === 'missing') {
      ratePanelExpanded.value = true
    }
  }

  async function handleApplyLiveRate() {
    if (!props.project || !needsExchangeRate.value || isFetchingLiveRate.value) return
    isFetchingLiveRate.value = true
    try {
      await store.refreshExchangeRates(true)
      const live = store.getLiveExchangeRate(currency.value, props.project.baseCurrency)
      if (live !== null) {
        exchangeRate.value = live
        exchangeRateSource.value = 'live'
        callbacks.onToast(t('project.liveRateAppliedToast', { rate: live }))
      } else {
        callbacks.onToast(t('project.liveRateUnavailableToast'))
      }
    } finally {
      isFetchingLiveRate.value = false
    }
  }

  async function handleSaveSplitGroup(payload: { name: string; memberIds: string[] }) {
    if (!props.project) return
    const saved = await store.saveProjectSplitGroup(
      props.project.id,
      payload.name,
      payload.memberIds,
    )
    if (saved) {
      callbacks.onToast(t('split.groupSavedToast', { name: saved.name }))
    }
  }

  async function handleRemoveSplitGroup(groupId: string) {
    if (!props.project) return
    await store.removeProjectSplitGroup(props.project.id, groupId)
    callbacks.onToast(t('split.groupRemovedToast'))
  }

  function hydrateForm() {
    if (!props.project) return
    clearError()
    categoryPickerRef.value?.resetInlineInput()

    const initial = buildInitialExpenseFormState({
      project: props.project,
      editingTx: props.editingTx,
      duplicateTx: props.duplicateTx,
      prefill: props.prefill,
      initialTxType: props.initialTxType,
      defaultCategoryKey: store.categories[0]?.key ?? 'cat_food',
      lastProjectCurrency: store.getProjectLastCurrency(
        props.project.id,
        props.project.baseCurrency,
      ),
      lastProjectSplitConfig: store.getProjectLastSplitConfig(props.project.id) ?? null,
      resolveRate: resolveRateFromStore,
    })

    txType.value = initial.txType
    amount.value = initial.amount
    feeBreakdown.value = initial.feeBreakdown
    currency.value = initial.currency
    exchangeRate.value = initial.exchangeRate
    exchangeRateSource.value = initial.exchangeRateSource
    ratePanelExpanded.value = initial.ratePanelExpanded
    categoryKey.value = initial.categoryKey
    note.value = initial.note
    date.value = initial.date
    time.value = initial.time
    links.value = initial.links
    receiptImages.value = initial.receiptImages
    photoPanelExpanded.value = initial.photoPanelExpanded
    dateTimePanelExpanded.value = initial.dateTimePanelExpanded
    splitPreset.value = initial.splitPreset
    splitDraftPreview.value = initial.splitDraftPreview
    splitPanelExpanded.value = initial.splitPanelExpanded

    snapshotReady.value = false
    formSessionId += 1
    splitResetKey.value += 1
    void nextTick(() => {
      initialSnapshot.value = captureFormSnapshot()
      snapshotReady.value = true
      categoryPickerRef.value?.updateScrollButtons()
    })
  }

  /** 彈窗已開啟時切換目標專案：保留已填金額、備註、分類、日期與收據照，僅更新新專案的幣別匯率與記憶拆帳配置 */
  function applyProjectSwitchPreservingDraft() {
    if (!props.project) return
    clearError()
    const patch = buildProjectSwitchFormPatch({
      project: props.project,
      currentAmount: amount.value,
      currentCurrency: currency.value,
      nextProjectLastCurrency: store.getProjectLastCurrency(
        props.project.id,
        props.project.baseCurrency,
      ),
      nextProjectLastSplitConfig:
        store.getProjectLastSplitConfig(props.project.id) ?? null,
      resolveRate: resolveRateFromStore,
    })
    currency.value = patch.currency
    exchangeRate.value = patch.exchangeRate
    exchangeRateSource.value = patch.exchangeRateSource
    ratePanelExpanded.value = patch.ratePanelExpanded
    splitDraftPreview.value = patch.splitDraftPreview
    splitPreset.value = patch.splitPreset
    splitResetKey.value += 1
  }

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
    callbacks.onClose()
  }

  async function handleEntryModeSelect(mode: EntryMode) {
    if (mode === 'expense' || mode === 'refund') {
      txType.value = mode
      return
    }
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
    callbacks.onSwitchEntryMode(mode)
  }

  function handleInlineAddCategory(name: string) {
    const created = store.addCategory(name)
    categoryKey.value = created.key
    callbacks.onToast(t('settings.categoryAddedToast'))
  }

  async function handleImageFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement
    const files = input.files
    if (!files || files.length === 0) return

    const remainingSlots = Math.max(0, 3 - receiptImages.value.length)
    if (remainingSlots === 0) {
      input.value = ''
      return
    }

    const capturedSession = formSessionId
    isCompressingImages.value = true
    try {
      const selected = Array.from(files).slice(0, remainingSlots)
      const compressed = await Promise.all(
        selected.map((file) => compressImageFileToDataUrl(file)),
      )
      // 若壓縮期間已關閉彈窗或進入下一筆，直接丟棄避免圖片錯貼
      if (capturedSession !== formSessionId || !props.open) return
      receiptImages.value = [...receiptImages.value, ...compressed].slice(0, 3)
    } catch {
      if (capturedSession === formSessionId) {
        callbacks.onToast(t('photo.uploadError'))
      }
    } finally {
      isCompressingImages.value = false
      input.value = ''
    }
  }

  function removeImage(index: number) {
    receiptImages.value = receiptImages.value.filter((_, idx) => idx !== index)
  }

  async function handleDeleteEditingTx() {
    if (!props.editingTx || isSubmitting.value) return
    const confirmed = await askConfirm({
      title: t('home.deleteTx'),
      message: t('project.deleteTxConfirm'),
      confirmText: t('home.deleteTx'),
      tone: 'danger',
    })
    if (!confirmed) return
    callbacks.onDelete(props.editingTx.id)
    callbacks.onClose()
  }

  async function handleSubmit(continueAdding = false) {
    if (isSubmitting.value || isCompressingImages.value) return
    clearError()
    const currentProject = props.project
    if (!currentProject) return

    const validated = validateAndBuildExpensePayload({
      projectId: currentProject.id,
      txType: txType.value,
      amount: amount.value,
      currency: currency.value,
      needsExchangeRate: needsExchangeRate.value,
      exchangeRate: exchangeRate.value,
      categoryKey: categoryKey.value,
      date: date.value,
      time: time.value,
      note: note.value,
      links: links.value,
      receiptImages: receiptImages.value,
      feeBreakdown: feeBreakdown.value,
      splitValid: splitValid.value,
      splitConfig: splitConfig.value,
      splitErrorText: splitErrorText.value,
    })

    if (!validated.ok) {
      if (validated.shouldExpandSplit) {
        splitPanelExpanded.value = true
      }
      showValidationError(
        validated.errorKind,
        validated.customErrorText || t(validated.errorKey),
      )
      return
    }

    const { payload } = validated
    isSubmitting.value = true
    try {
      // 多人協作疑似重複記帳防呆：略過主動「複製再記」，且若兩筆均有填寫不同備註則不誤報重複
      if (!props.editingTx && !props.duplicateTx) {
        const duplicate = findPotentialDuplicateTransaction(
          store.visibleTransactions,
          payload,
        )
        if (duplicate) {
          const dupLabel =
            duplicate.note?.trim() ||
            allCategories.value.find((c) => c.key === duplicate.categoryKey)?.label ||
            duplicate.categoryKey
          const confirmed = await askConfirm({
            title: t('project.duplicateWarnTitle'),
            message: t('project.duplicateWarnMessage', {
              note: dupLabel,
              amount: fmt(duplicate.amount, duplicate.currency),
            }),
            confirmText: t('project.duplicateWarnConfirm'),
            tone: 'primary',
          })
          if (!confirmed) return
        }
      }

      store.rememberLastExpenseProject(currentProject.id)
      store.rememberProjectLastCurrency(currentProject.id, currency.value)
      store.rememberProjectLastSplitConfig(currentProject.id, payload.splitConfig)
      if (needsExchangeRate.value && payload.exchangeRateToBase > 0) {
        store.rememberExchangeRate(
          currency.value,
          currentProject.baseCurrency,
          payload.exchangeRateToBase,
        )
      }

      if (props.editingTx) {
        await store.updateTransaction(props.editingTx.id, payload)
        callbacks.onSaved(t('daily.updatedToast'))
        callbacks.onClose()
        return
      }

      await store.addTransaction(payload)
      if (continueAdding) {
        const nextPatch = buildContinueAddingFormPatch(
          store.getProjectLastSplitConfig(currentProject.id) ?? null,
        )
        amount.value = nextPatch.amount
        feeBreakdown.value = nextPatch.feeBreakdown
        note.value = nextPatch.note
        time.value = nextPatch.time
        links.value = nextPatch.links
        receiptImages.value = nextPatch.receiptImages
        splitDraftPreview.value = nextPatch.splitDraftPreview
        splitPreset.value = nextPatch.splitPreset
        formSessionId += 1
        snapshotReady.value = false
        splitResetKey.value += 1
        void nextTick(() => {
          initialSnapshot.value = captureFormSnapshot()
          snapshotReady.value = true
        })
        callbacks.onToast(t('project.savedAndContinueToast'))
        return
      }

      callbacks.onSaved(t('daily.savedToast'))
      callbacks.onClose()
    } catch {
      errorKind.value = 'submit'
      errorText.value = t('home.saveFailed')
    } finally {
      isSubmitting.value = false
    }
  }

  // ===== 4. 響應式監聽（置於所有 ref / computed / 函式宣告之後以防 TDZ） =====
  watch(
    () =>
      [
        props.open,
        props.editingTx?.id,
        props.duplicateTx?.id,
        props.prefill,
        props.project?.id,
      ] as const,
    ([isOpen, editId, dupId, prefillVal, projId], prev) => {
      const wasOpen = prev?.[0] ?? false
      const sameModeOnlyProjectChanged =
        wasOpen &&
        isOpen &&
        !editId &&
        !dupId &&
        !prefillVal &&
        prev?.[1] === editId &&
        prev?.[2] === dupId &&
        prev?.[3] === prefillVal &&
        prev?.[4] !== projId

      if (isOpen) {
        if (sameModeOnlyProjectChanged) {
          applyProjectSwitchPreservingDraft()
        } else {
          hydrateForm()
        }
      } else {
        formSessionId += 1
        snapshotReady.value = false
      }
    },
    { immediate: true },
  )

  // UX 修復：修正表單錯誤或從多人墊付差額切回單人墊付時，自動清除底部殘留的舊紅字錯誤
  watch(
    () =>
      [
        amount.value,
        currency.value,
        exchangeRate.value,
        needsExchangeRate.value,
        splitValid.value,
        splitErrorText.value,
        splitConfig.value,
        txType.value,
      ] as const,
    () => {
      if (!errorText.value || !errorKind.value) return
      const shouldClear = shouldClearExpenseFormError(errorKind.value, {
        amount: amount.value,
        currency: currency.value,
        exchangeRate: exchangeRate.value,
        needsExchangeRate: needsExchangeRate.value,
        splitValid: splitValid.value,
        splitErrorText: splitErrorText.value,
        displayedErrorText: errorText.value,
        hasFieldChanged: true,
      })
      if (shouldClear) {
        clearError()
      }
    },
  )

  return {
    store,
    txType,
    splitPreset,
    splitDraftPreview,
    splitResetKey,
    amount,
    feeBreakdown,
    currency,
    exchangeRate,
    exchangeRateSource,
    isFetchingLiveRate,
    categoryKey,
    note,
    date,
    time,
    links,
    receiptImages,
    splitConfig,
    splitValid,
    splitErrorText,
    errorText,
    errorKind,
    ratePanelExpanded,
    dateTimePanelExpanded,
    photoPanelExpanded,
    splitPanelExpanded,
    isSubmitting,
    isCompressingImages,
    isDirty,
    needsExchangeRate,
    splitSummaryMeta,
    poolBalanceInfo,
    quickRatePresets,
    allCategories,
    currencyOptions,
    currencyOptionLabels,
    currentLiveRateValue,
    formattedRateFetchedTime,
    requestClose,
    handleEntryModeSelect,
    handleUserCurrencyChange,
    handleApplyLiveRate,
    handleApplyQuickRatePreset,
    handleSaveQuickRatePreset,
    handleInlineAddCategory,
    handleImageFilesSelected,
    removeImage,
    handleSaveSplitGroup,
    handleRemoveSplitGroup,
    handleDeleteEditingTx,
    handleSubmit,
  }
}
