<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Trash2 } from 'lucide-vue-next'
import BaseButton from '@/components/ui/BaseButton.vue'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'
import type { EntryMode } from '@/components/EntryModeSelector.vue'
import ModalProjectDateHeader from '@/components/shared/ModalProjectDateHeader.vue'
import SettlementExchangeRateBox from '@/components/settle/SettlementExchangeRateBox.vue'
import { useBeforeUnloadGuard, useModalLayer } from '@/composables/useModalLayer'
import { useSettlementPaymentForm } from '@/composables/useSettlementPaymentForm'
import { formatCurrencyNumber, getCurrencyDecimals } from '@/core/currency'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Project, Transaction } from '@/schemas/ledgerSchema'

interface Props {
  open: boolean
  project: Project | null
  editingTx: Transaction | null
  allowProjectSwitch?: boolean
  initialFromId?: string
  initialToId?: string
  suggestedAmount?: number | null
  currency?: string | null
}

const props = withDefaults(defineProps<Props>(), {
  allowProjectSwitch: false,
  initialFromId: '',
  initialToId: '',
  suggestedAmount: null,
  currency: null,
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', message: string): void
  (e: 'delete', id: string): void
  (e: 'switchProject', projectId: string): void
  (e: 'switchEntryMode', mode: EntryMode): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()
const dialogRef = ref<HTMLElement | null>(null)

const {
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
} = useSettlementPaymentForm({
  open: () => props.open,
  project: () => props.project,
  editingTx: () => props.editingTx,
  initialFromId: () => props.initialFromId,
  initialToId: () => props.initialToId,
  suggestedAmount: () => props.suggestedAmount,
  currency: () => props.currency,
  onSaved: (message) => emit('saved', message),
  onClose: () => emit('close'),
  onDelete: (id) => emit('delete', id),
})

useModalLayer(
  () => Boolean(props.open && props.project),
  () => {
    void requestClose()
  },
  dialogRef,
)

useBeforeUnloadGuard(isDirty)

function handleEntryModeSelect(mode: EntryMode) {
  if (mode === 'transfer') return
  emit('switchEntryMode', mode)
}

function fmtWithCode(val: number, cur: string): string {
  return `${cur.trim().toUpperCase()} ${formatCurrencyNumber(val, cur, locale.value)}`
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && project"
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      :aria-label="editingTx ? t('settle.editModalTitle') : t('settle.recordModalTitle')"
      class="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      @click.self="requestClose"
    >
      <div
        class="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[#F2F2F7] shadow-2xl dark:bg-[#0D0D0F] sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl"
      >
        <ModalProjectDateHeader
          v-model:date="date"
          v-model:date-expanded="datePanelExpanded"
          :is-editing="Boolean(editingTx)"
          :edit-title="t('settle.editModalTitle')"
          entry-mode="transfer"
          :allow-project-switch="allowProjectSwitch"
          :project-id="project.id"
          :projects="store.activeProjects"
          @switch-entry-mode="handleEntryModeSelect"
          @switch-project="emit('switchProject', $event)"
          @close="requestClose"
        />

        <form
          id="settlement-payment-form"
          class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3.5"
          @submit.prevent="handleSubmit"
        >
          <!-- 分組 1：付款人與收款人 -->
          <div class="grid grid-cols-2 gap-3 rounded-2xl bg-white p-3.5 shadow-sm dark:bg-[#1C1C1E]">
            <div class="min-w-0">
              <label class="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                {{ t('settle.fromLabel') }}
              </label>
              <select
                v-model="fromId"
                class="w-full rounded-xl bg-[#F2F2F7] px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-[#2C2C2E] dark:text-white"
              >
                <option
                  v-for="m in project.members"
                  :key="m.id"
                  :value="m.id"
                >
                  {{ m.name }}
                </option>
              </select>
            </div>
            <div class="min-w-0">
              <label class="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                {{ t('settle.toLabel') }}
              </label>
              <select
                v-model="toId"
                class="w-full rounded-xl bg-[#F2F2F7] px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-[#2C2C2E] dark:text-white"
              >
                <option
                  v-for="m in project.members"
                  :key="m.id"
                  :value="m.id"
                >
                  {{ m.name }}
                </option>
              </select>
            </div>
          </div>

          <!-- 分組 2：金額與幣別 -->
          <div class="space-y-2.5 rounded-2xl bg-white p-3.5 shadow-sm dark:bg-[#1C1C1E]">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                {{ t('settle.paidAmountLabel') }} ({{ payCurrency }})
              </label>

              <!-- 優先置頂快捷切換：記帳幣別第一、結帳幣別第二 -->
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition"
                  :class="
                    payCurrency === projectBaseCurrency
                      ? 'bg-sky-600 text-white shadow-sm dark:bg-sky-400 dark:text-slate-950'
                      : 'bg-sky-500/12 text-sky-700 ring-1 ring-sky-500/35 hover:bg-sky-500/20 dark:bg-sky-500/15 dark:text-sky-300'
                  "
                  @click="handleUserCurrencyChange(projectBaseCurrency)"
                >
                  <span>
                    {{
                      projectBaseCurrency === projectSettlementCurrency
                        ? t('settle.currencyTagBoth')
                        : t('settle.currencyTagBase')
                    }}
                  </span>
                  <span class="tabular-nums">{{ projectBaseCurrency }}</span>
                </button>

                <button
                  v-if="projectSettlementCurrency !== projectBaseCurrency"
                  type="button"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition"
                  :class="
                    payCurrency === projectSettlementCurrency
                      ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
                      : 'bg-emerald-500/12 text-emerald-700 ring-1 ring-emerald-500/35 hover:bg-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300'
                  "
                  @click="handleUserCurrencyChange(projectSettlementCurrency)"
                >
                  <span>{{ t('settle.currencyTagSettlement') }}</span>
                  <span class="tabular-nums">{{ projectSettlementCurrency }}</span>
                </button>
              </div>
            </div>
            <CurrencyAmountInput
              v-model="amount"
              :currency="payCurrency"
              :max-decimals="getCurrencyDecimals(payCurrency)"
              :currencies="currencyOptions"
              :currency-labels="currencyOptionLabels"
              show-currency-select
              size="lg"
              autofocus
              placeholder="0"
              @update:currency="handleUserCurrencyChange"
            />
            <p
              v-if="!editingTx && suggestedAmount !== null"
              class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"
            >
              <span>
                {{
                  t('settle.remainingHint', {
                    amount: fmtWithCode(suggestedAmount, suggestedCurrency),
                  })
                }}
              </span>
              <span
                v-if="equivalentSuggestedInSelectedCurrency !== null"
                class="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300"
              >
                <span>
                  ({{
                    t('project.convertedPreview', {
                      amount: fmtWithCode(equivalentSuggestedInSelectedCurrency, payCurrency),
                    })
                  }})
                </span>
                <button
                  v-if="
                    amount === null ||
                    Math.abs(amount - equivalentSuggestedInSelectedCurrency) >= 0.005
                  "
                  type="button"
                  class="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 transition hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-200"
                  @click="applyEquivalentSuggestedAmount"
                >
                  {{ t('settle.applyConvertedAmountButton') }}
                </button>
              </span>
            </p>

            <SettlementExchangeRateBox
              v-if="needsExchangeRate"
              v-model:exchange-rate="exchangeRate"
              :pay-currency="payCurrency"
              :base-currency="project.baseCurrency"
              :exchange-rate-source="exchangeRateSource"
              :is-fetching-rate="isFetchingRate"
              :converted-base-preview="convertedBasePreview"
              @refresh="handleRefreshRate"
            />
          </div>

          <!-- 分組 3：備註 -->
          <div class="rounded-2xl bg-[var(--surface-card)] px-3.5 py-2 shadow-sm">
            <input
              v-model="note"
              type="text"
              maxlength="1000"
              :placeholder="t('daily.notePlaceholder')"
              class="w-full bg-transparent py-1.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none dark:text-white dark:placeholder-slate-500"
            />
          </div>

          <p
            v-if="errorText"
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
              type="submit"
              form="settlement-payment-form"
              variant="primary"
              size="lg"
              :loading="isSubmitting"
              class="flex-1"
            >
              <span>
                {{
                  editingTx
                    ? t('settle.updatePayment')
                    : t('settle.savePayment')
                }}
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
  </Teleport>
</template>
