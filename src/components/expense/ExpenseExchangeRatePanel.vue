<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, RefreshCw } from 'lucide-vue-next'
import { formatCurrencyAmount } from '@/core/currency'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'

interface Props {
  currency: string
  baseCurrency: string
  amount: number | null
  exchangeRate: number | null
  exchangeRateSource:
    | 'remembered'
    | 'live'
    | 'estimated'
    | 'saved'
    | 'custom'
    | 'missing'
  expanded: boolean
  quickRatePresets: { cash?: number; card?: number }
  currentLiveRateValue: number | null
  formattedRateFetchedTime: string
  isFetchingLiveRate: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:exchangeRate', value: number | null): void
  (e: 'update:expanded', value: boolean): void
  (e: 'applyLiveRate'): void
  (e: 'applyQuickPreset', value: number): void
  (e: 'saveQuickPreset', slot: 'cash' | 'card'): void
}>()

const { t, locale } = useI18n()

const convertedPreviewAmount = computed(() => {
  const amt = props.amount ?? 0
  const rate = props.exchangeRate ?? 0
  if (amt <= 0 || rate <= 0) return 0
  return amt * rate
})

function fmt(val: number, cur: string): string {
  return formatCurrencyAmount(val, cur, locale.value)
}
</script>

<template>
  <!-- 外幣匯率預設精簡為 1 行摘要列，點開才顯示即時參考與現金／刷卡價預設 -->
  <div class="border-t border-slate-100 pt-2.5 dark:border-white/10">
    <button
      type="button"
      class="flex w-full items-center justify-between gap-2 text-left text-xs"
      @click="emit('update:expanded', !expanded)"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span
          v-if="exchangeRate !== null && exchangeRate > 0"
          class="font-semibold tabular-nums text-slate-700 dark:text-slate-200"
        >
          1 {{ currency }} = {{ exchangeRate }} {{ baseCurrency }}
        </span>
        <span
          v-else
          class="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
        >
          1 {{ currency }} = ? {{ baseCurrency }} · {{ t('project.exchangeRateInputRequiredShort') }}
        </span>
        <span
          v-if="exchangeRateSource === 'estimated' && exchangeRate !== null && exchangeRate > 0"
          class="rounded-md bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
        >
          {{ t('rates.sourceEstimatedTag') }}
        </span>
        <span
          v-if="convertedPreviewAmount > 0"
          class="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
        >
          · {{ t('project.convertedPreview', { amount: fmt(convertedPreviewAmount, baseCurrency) }) }}
        </span>
      </div>
      <span class="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
        <span>{{ t('project.adjustShort') }}</span>
        <ChevronDown
          class="h-3.5 w-3.5 transition-transform"
          :class="expanded ? 'rotate-180' : ''"
        />
      </span>
    </button>

    <div
      v-if="expanded"
      class="mt-2.5 space-y-2 rounded-xl bg-[#F2F2F7]/90 p-2.5 text-xs dark:bg-[#2C2C2E]"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold text-slate-600 dark:text-slate-300">
          {{ t('project.exchangeRateLabel', { from: currency }) }}
        </span>
        <CurrencyAmountInput
          :model-value="exchangeRate"
          :allow-decimals="true"
          :max-decimals="8"
          size="sm"
          :placeholder="t('rates.needInputShort')"
          class="w-28"
          @update:model-value="emit('update:exchangeRate', $event)"
        />
        <span class="font-semibold text-slate-600 dark:text-slate-300">
          {{ baseCurrency }}
        </span>
        <button
          type="button"
          :disabled="isFetchingLiveRate"
          class="ml-auto inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:opacity-50 dark:bg-[#1C1C1E] dark:text-emerald-400"
          @click="emit('applyLiveRate')"
        >
          <RefreshCw
            class="h-3 w-3"
            :class="isFetchingLiveRate ? 'animate-spin' : ''"
          />
          <span>{{ t('project.refreshLiveRateButton') }}</span>
        </button>
      </div>

      <div
        class="text-[10px] font-medium"
        :class="
          exchangeRate === null || exchangeRate <= 0
            ? 'text-amber-700 dark:text-amber-300'
            : 'text-slate-500 dark:text-slate-400'
        "
      >
        <template v-if="exchangeRate === null || exchangeRate <= 0">
          {{ t('project.exchangeRateMissingHint') }}
        </template>
        <template v-else-if="currentLiveRateValue !== null">
          {{
            t('rates.inlineLiveRef', {
              rate: currentLiveRateValue,
              time: formattedRateFetchedTime || '--:--',
            })
          }}
        </template>
        <template v-else-if="exchangeRateSource !== 'saved'">
          {{
            exchangeRateSource === 'remembered'
              ? t('project.exchangeRateRememberedHint')
              : exchangeRateSource === 'live'
                ? t('project.exchangeRateLiveHint')
                : exchangeRateSource === 'missing'
                  ? t('project.exchangeRateMissingHint')
                  : t('project.exchangeRateEstimatedHint')
          }}
        </template>
      </div>

      <!-- 現金價／刷卡價雙快捷匯率膠囊 -->
      <div class="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pt-1 text-[10px]">
        <button
          v-if="quickRatePresets.cash"
          type="button"
          class="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-bold tabular-nums transition"
          :class="
            exchangeRate === quickRatePresets.cash
              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
              : 'bg-white text-slate-700 dark:bg-[#1C1C1E] dark:text-slate-200'
          "
          @click="emit('applyQuickPreset', quickRatePresets.cash)"
        >
          {{ t('rates.cashPresetLabel', { rate: quickRatePresets.cash }) }}
        </button>
        <button
          v-if="quickRatePresets.card"
          type="button"
          class="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-bold tabular-nums transition"
          :class="
            exchangeRate === quickRatePresets.card
              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
              : 'bg-white text-slate-700 dark:bg-[#1C1C1E] dark:text-slate-200'
          "
          @click="emit('applyQuickPreset', quickRatePresets.card)"
        >
          {{ t('rates.cardPresetLabel', { rate: quickRatePresets.card }) }}
        </button>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
          @click="emit('saveQuickPreset', 'cash')"
        >
          {{ t('rates.saveAsCashPreset') }}
        </button>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2 py-0.5 font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
          @click="emit('saveQuickPreset', 'card')"
        >
          {{ t('rates.saveAsCardPreset') }}
        </button>
      </div>
    </div>
  </div>
</template>
