<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Camera } from 'lucide-vue-next'
import BaseInput from '@/components/ui/BaseInput.vue'
import { useExpenseForm } from '@/composables/useExpenseForm'
import { useModalLayer } from '@/composables/useModalLayer'
import { getCurrencyDecimals } from '@/core/currency'
import type { ParsedQuickIntakeResult } from '@/core/quickIntakeParser'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'
import type { EntryMode } from '@/components/EntryModeSelector.vue'
import ExpenseCategoryPicker from '@/components/expense/ExpenseCategoryPicker.vue'
import ExpenseExchangeRatePanel from '@/components/expense/ExpenseExchangeRatePanel.vue'
import ExpenseModalFooter from '@/components/expense/ExpenseModalFooter.vue'
import ExpenseReceiptSection from '@/components/expense/ExpenseReceiptSection.vue'
import ExpenseSplitSummaryCard from '@/components/expense/ExpenseSplitSummaryCard.vue'
import ModalProjectDateHeader from '@/components/shared/ModalProjectDateHeader.vue'

interface Props {
  open: boolean
  project: Project | null
  editingTx: Transaction | null
  duplicateTx?: Transaction | null
  prefill?: ParsedQuickIntakeResult | null
  allowProjectSwitch?: boolean
  initialTxType?: 'expense' | 'refund'
}

const props = withDefaults(defineProps<Props>(), {
  duplicateTx: null,
  prefill: null,
  allowProjectSwitch: false,
  initialTxType: 'expense',
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', message: string): void
  (e: 'delete', id: string): void
  (e: 'previewPhotos', payload: { photos: string[]; index: number }): void
  (e: 'toast', message: string): void
  (e: 'switchProject', projectId: string): void
  (e: 'switchEntryMode', mode: EntryMode): void
}>()

const { t, locale } = useI18n()

const dialogRef = ref<HTMLElement | null>(null)
const errorBoxRef = ref<HTMLElement | null>(null)
const categoryPickerRef = ref<InstanceType<typeof ExpenseCategoryPicker> | null>(null)

const {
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
  receiptImages,
  splitConfig,
  splitValid,
  splitErrorText,
  errorText,
  ratePanelExpanded,
  dateTimePanelExpanded,
  photoPanelExpanded,
  splitPanelExpanded,
  isSubmitting,
  isCompressingImages,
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
} = useExpenseForm({
  props,
  callbacks: {
    onClose: () => emit('close'),
    onSaved: (message) => emit('saved', message),
    onDelete: (id) => emit('delete', id),
    onToast: (message) => emit('toast', message),
    onSwitchEntryMode: (mode) => emit('switchEntryMode', mode),
  },
  t,
  locale,
  categoryPickerRef,
  errorBoxRef,
})

useModalLayer(
  () => Boolean(props.open && props.project),
  () => {
    void requestClose()
  },
  dialogRef,
)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open && project"
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-label="editingTx ? t('project.editExpenseTitle') : t('project.addExpenseTitle')"
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-sm sm:items-center sm:p-4"
        @click.self="requestClose"
      >
        <div
          class="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[#F2F2F7] shadow-2xl dark:bg-[#0D0D0F] sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl"
        >
          <ModalProjectDateHeader
            v-model:date="date"
            v-model:time="time"
            v-model:date-expanded="dateTimePanelExpanded"
            show-time
            :is-editing="Boolean(editingTx)"
            :edit-title="t('project.editExpenseTitle')"
            :entry-mode="txType"
            :allow-project-switch="allowProjectSwitch"
            :project-id="project.id"
            :projects="store.activeProjects"
            @switch-entry-mode="handleEntryModeSelect"
            @switch-project="emit('switchProject', $event)"
            @close="requestClose"
          />

          <!-- 中間可捲動表單主體（Apple 分組卡片：3 秒一屏記完，進階項目按需展開） -->
          <form
            id="project-expense-form"
            class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3.5"
            @submit.prevent="handleSubmit(false)"
          >
            <!-- 分組 1：金額（含匯率）＋ 單行橫滑分類膠囊 ＋ 項目名稱與相機圖示 -->
            <div class="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm dark:divide-white/10 dark:bg-[#1C1C1E]">
              <div class="space-y-2.5 p-3.5">
                <CurrencyAmountInput
                  v-model="amount"
                  v-model:fee-breakdown="feeBreakdown"
                  :currency="currency"
                  :max-decimals="getCurrencyDecimals(currency)"
                  :currencies="currencyOptions"
                  :currency-labels="currencyOptionLabels"
                  show-currency-select
                  enable-expression
                  floating-math-toolbar
                  floating-math-placement="bottom"
                  show-service-fee-button
                  show-fx-fee-button
                  size="lg"
                  :autofocus="!editingTx"
                  placeholder="0"
                  @update:currency="handleUserCurrencyChange"
                />

                <ExpenseExchangeRatePanel
                  v-if="needsExchangeRate"
                  v-model:exchange-rate="exchangeRate"
                  v-model:expanded="ratePanelExpanded"
                  :currency="currency"
                  :base-currency="project.baseCurrency"
                  :amount="amount"
                  :exchange-rate-source="exchangeRateSource"
                  :quick-rate-presets="quickRatePresets"
                  :current-live-rate-value="currentLiveRateValue"
                  :formatted-rate-fetched-time="formattedRateFetchedTime"
                  :is-fetching-live-rate="isFetchingLiveRate"
                  @apply-live-rate="handleApplyLiveRate"
                  @apply-quick-preset="handleApplyQuickRatePreset"
                  @save-quick-preset="handleSaveQuickRatePreset"
                />
              </div>

              <ExpenseCategoryPicker
                ref="categoryPickerRef"
                v-model="categoryKey"
                :categories="allCategories"
                @add-category="handleInlineAddCategory"
              />

              <div class="flex items-center gap-2 px-3.5 py-2.5">
                <BaseInput
                  v-model="note"
                  size="md"
                  :maxlength="1000"
                  :placeholder="
                    txType === 'refund'
                      ? t('project.refundTitlePlaceholder')
                      : t('project.expenseTitlePlaceholder')
                  "
                  class="min-w-0 flex-1"
                />
                <button
                  type="button"
                  :aria-label="t('photo.addButton')"
                  :title="t('photo.addButton')"
                  class="touch-hit-expand relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  :class="
                    photoPanelExpanded || receiptImages.length > 0
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
                  "
                  @click="photoPanelExpanded = !photoPanelExpanded"
                >
                  <Camera class="h-4 w-4" />
                  <span
                    v-if="receiptImages.length > 0"
                    class="absolute -right-1 -top-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-slate-900 px-1 text-[9px] font-bold text-white ring-1 ring-white dark:bg-white dark:text-slate-950 dark:ring-[#1C1C1E]"
                  >
                    {{ receiptImages.length }}
                  </span>
                </button>
              </div>
            </div>

            <!-- 展開：收據照片 -->
            <ExpenseReceiptSection
              v-if="photoPanelExpanded || receiptImages.length > 0"
              :images="receiptImages"
              @files-selected="handleImageFilesSelected"
              @remove="removeImage"
              @preview="emit('previewPhotos', $event)"
            />

            <ExpenseSplitSummaryCard
              v-model:expanded="splitPanelExpanded"
              :project="project"
              :amount="amount"
              :currency="currency"
              :tx-type="txType"
              :split-preset="splitPreset"
              :split-reset-key="splitResetKey"
              :split-summary-meta="splitSummaryMeta"
              :pool-balance-info="poolBalanceInfo"
              @update:split-config="splitConfig = $event"
              @update:split-preview="splitDraftPreview = $event"
              @validity-change="splitValid = $event"
              @error-change="splitErrorText = $event"
              @save-split-group="handleSaveSplitGroup"
              @remove-split-group="handleRemoveSplitGroup"
              @toast="emit('toast', $event)"
            />

            <p
              v-if="errorText"
              ref="errorBoxRef"
              role="alert"
              class="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {{ errorText }}
            </p>
          </form>

          <ExpenseModalFooter
            :is-editing="Boolean(editingTx)"
            :tx-type="txType"
            :amount="amount"
            :currency="currency"
            :split-valid="splitValid"
            :is-submitting="isSubmitting"
            :is-compressing-images="isCompressingImages"
            @save-and-continue="handleSubmit(true)"
            @delete="handleDeleteEditingTx"
          />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
