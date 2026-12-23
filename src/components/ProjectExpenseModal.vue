<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Camera,
  ChevronRight,
  Trash2,
  Wallet,
} from 'lucide-vue-next'
import BaseButton from '@/components/ui/BaseButton.vue'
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
import ExpenseReceiptSection from '@/components/expense/ExpenseReceiptSection.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import QuickSplitPanel from '@/components/QuickSplitPanel.vue'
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

            <!-- 分組 3：墊付人（常駐展開不收合）與分攤人員（按需展開；移除 overflow-hidden 以免裁切浮動算式列） -->
            <div
              class="rounded-2xl border bg-[var(--surface-card)] shadow-sm transition-colors"
              :class="
                splitPanelExpanded
                  ? 'border-emerald-500/40 dark:border-emerald-400/35'
                  : 'border-slate-200/80 dark:border-white/15'
              "
            >
              <QuickSplitPanel
                :total-amount="amount ?? 0"
                :currency="currency"
                :members="project.members"
                :split-groups="project.splitGroups"
                :default-payer-id="project.defaultPayerId"
                :default-payer-ids="project.defaultPayerIds"
                :initial-mode="project.defaultSplitMode"
                :initial-split-config="splitPreset"
                :default-split-weights="project.defaultSplitWeights"
                :default-split-percents="project.defaultSplitPercents"
                :show-payer-section="true"
                :show-split-section="splitPanelExpanded"
                :is-refund="txType === 'refund'"
                :reset-key="splitResetKey"
                @update:split-config="splitConfig = $event"
                @update:split-preview="splitDraftPreview = $event"
                @validity-change="splitValid = $event"
                @error-change="splitErrorText = $event"
                @save-split-group="handleSaveSplitGroup"
                @remove-split-group="handleRemoveSplitGroup"
                @toast="emit('toast', $event)"
              >
                <template #payer-footer>
                  <!-- 若為公費付款，於墊付人區塊下方顯示公費餘額 -->
                  <div
                    v-if="poolBalanceInfo.hasPoolPayer"
                    class="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                    :class="
                      poolBalanceInfo.remainingAmount < 0
                        ? 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                        : 'bg-teal-500/10 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400'
                    "
                  >
                    <Wallet class="h-3 w-3 shrink-0" />
                    <span>{{ t('pool.balanceShort') }}</span>
                    <MoneyText
                      :amount="poolBalanceInfo.remainingAmount"
                      :currency="poolBalanceInfo.currency"
                    />
                  </div>
                </template>

                <template #split-header>
                  <button
                    type="button"
                    :aria-expanded="splitPanelExpanded"
                    class="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-[#2C2C2E]"
                    @click="splitPanelExpanded = !splitPanelExpanded"
                  >
                    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                      <span class="font-semibold text-slate-800 dark:text-slate-100">
                        {{ splitSummaryMeta.modeLabel }}
                      </span>
                      <span
                        v-if="splitSummaryMeta.equalPerPersonAmount !== null"
                        class="font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
                      >
                        <MoneyText
                          :amount="splitSummaryMeta.equalPerPersonAmount"
                          :currency="currency"
                        />
                      </span>
                      <span
                        v-else-if="splitSummaryMeta.weightPerShareAmount !== null"
                        class="inline-flex items-center gap-1 font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
                      >
                        <span>{{ t('split.perShareShort') }}</span>
                        <MoneyText
                          :amount="splitSummaryMeta.weightPerShareAmount"
                          :currency="currency"
                        />
                      </span>
                      <span
                        v-if="splitSummaryMeta.groupBadgeLabel"
                        class="font-medium text-slate-500 dark:text-slate-400"
                      >
                        ({{ splitSummaryMeta.groupBadgeLabel }})
                      </span>
                      <span
                        v-else
                        class="inline-flex items-center -space-x-1"
                      >
                        <template
                          v-for="member in splitSummaryMeta.shareMembers.slice(0, 5)"
                          :key="member.id"
                        >
                          <span
                            v-if="member.isPool"
                            class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white ring-1 ring-white dark:ring-[#1C1C1E]"
                          >
                            <Wallet class="h-2.5 w-2.5" />
                          </span>
                          <MemberAvatar
                            v-else
                            :name="member.name"
                            :color="member.avatarColor"
                            :text="member.avatarText"
                            :image="member.avatarImage"
                            size="xs"
                            ring
                          />
                        </template>
                        <span
                          v-if="splitSummaryMeta.shareMembers.length > 5"
                          class="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-slate-200 px-1 text-[9px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-[#1C1C1E]"
                        >
                          +{{ splitSummaryMeta.shareMembers.length - 5 }}
                        </span>
                      </span>
                    </div>
                    <span class="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <span>{{ splitPanelExpanded ? t('home.showLess') : t('project.adjustShort') }}</span>
                      <ChevronRight
                        class="h-3 w-3 transition-transform"
                        :class="splitPanelExpanded ? 'rotate-90' : ''"
                      />
                    </span>
                  </button>
                </template>
              </QuickSplitPanel>
            </div>

            <p
              v-if="errorText"
              ref="errorBoxRef"
              role="alert"
              class="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {{ errorText }}
            </p>
          </form>

          <!-- Sticky 固定底部儲存按鈕列 -->
          <div
            class="safe-sticky-pb shrink-0 border-t border-black/5 bg-white/95 px-4 pt-3 backdrop-blur-md dark:border-white/10 dark:bg-[#1C1C1E]/95"
          >
            <div class="flex items-center gap-2">
              <BaseButton
                v-if="!editingTx"
                variant="secondary"
                size="lg"
                :loading="isSubmitting"
                :disabled="isCompressingImages"
                class="shrink-0 px-3.5 text-xs"
                :class="!splitValid || (amount ?? 0) <= 0 ? 'opacity-65' : ''"
                @click="handleSubmit(true)"
              >
                <span>{{ t('project.saveAndContinueButton') }}</span>
              </BaseButton>
              <BaseButton
                type="submit"
                form="project-expense-form"
                variant="primary"
                size="lg"
                :loading="isSubmitting"
                :disabled="isCompressingImages"
                class="min-w-0 flex-1 px-3"
                :class="!splitValid || (amount ?? 0) <= 0 ? 'opacity-70' : ''"
              >
                <span class="shrink-0">
                  {{
                    editingTx
                      ? t('project.updateExpenseButton')
                      : txType === 'refund'
                        ? t('project.saveRefundButton')
                        : t('project.saveExpenseButton')
                  }}
                </span>
                <span
                  v-if="(amount ?? 0) > 0 && (amount ?? 0) <= 1e12"
                  class="min-w-0 truncate tabular-nums opacity-90"
                >
                  · <MoneyText :amount="amount ?? 0" :currency="currency" />
                </span>
              </BaseButton>
              <BaseButton
                v-if="editingTx"
                variant="danger-soft"
                size="lg"
                :disabled="isSubmitting"
                :aria-label="t('home.deleteTx')"
                :title="t('home.deleteTx')"
                class="shrink-0 px-3.5 text-xs"
                @click="handleDeleteEditingTx"
              >
                <Trash2 class="h-4 w-4" />
                <span>{{ t('home.deleteTx') }}</span>
              </BaseButton>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
