<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RefreshCw } from 'lucide-vue-next'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'
import { formatCurrencyAmount } from '@/core/currency'
import type { SettlementRateSourceKind } from '@/composables/useSettlementPaymentForm'

interface Props {
  payCurrency: string
  baseCurrency: string
  exchangeRate: number | null
  exchangeRateSource: SettlementRateSourceKind
  isFetchingRate: boolean
  convertedBasePreview: number
}

defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:exchangeRate', value: number | null): void
  (e: 'refresh'): void
}>()

const { t, locale } = useI18n()

function fmt(val: number, cur: string): string {
  return formatCurrencyAmount(val, cur, locale.value)
}
</script>

<template>
  <!-- 還款使用外幣時顯示匯率折算列（例如以當地剩餘現金直接折抵） -->
  <div
    class="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/30"
  >
    <div class="flex flex-wrap items-center gap-2">
      <span class="font-semibold text-amber-900 dark:text-amber-200">
        {{ t('project.exchangeRateLabel', { from: payCurrency }) }}
      </span>
      <CurrencyAmountInput
        :model-value="exchangeRate"
        :allow-decimals="true"
        :max-decimals="8"
        size="sm"
        :placeholder="t('rates.needInputShort')"
        class="w-28"
        @update:model-value="(val) => emit('update:exchangeRate', val)"
      />
      <span class="font-semibold text-amber-900 dark:text-amber-200">
        {{ baseCurrency }}
      </span>
      <span
        v-if="
          exchangeRateSource === 'estimated' &&
          exchangeRate !== null &&
          exchangeRate > 0
        "
        class="rounded-md bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200"
      >
        {{ t('rates.sourceEstimatedTag') }}
      </span>
      <button
        type="button"
        :disabled="isFetchingRate"
        class="ml-auto inline-flex items-center gap-1 rounded-md bg-amber-200/70 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50 dark:bg-amber-900/60 dark:text-amber-200"
        @click="emit('refresh')"
      >
        <RefreshCw
          class="h-3 w-3"
          :class="isFetchingRate ? 'animate-spin' : ''"
        />
        <span>{{ t('project.refreshLiveRateButton') }}</span>
      </button>
    </div>
    <div
      v-if="exchangeRate === null || exchangeRate <= 0"
      class="text-[11px] font-semibold text-amber-800 dark:text-amber-300"
    >
      {{ t('project.exchangeRateMissingHint') }}
    </div>
    <div
      v-else-if="convertedBasePreview > 0"
      class="text-[11px] font-semibold text-amber-800 dark:text-amber-300"
    >
      {{
        t('project.convertedPreview', {
          amount: fmt(convertedBasePreview, baseCurrency),
        })
      }}
    </div>
  </div>
</template>
