<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RefreshCw } from 'lucide-vue-next'
import type { SettlementRateSource } from '@/core/settlementRateResolver'
import type {
  OriginalRateSummaryItem,
  SettleRateMode,
} from '@/composables/useSettleRatePanel'
import BaseButton from '@/components/ui/BaseButton.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'

interface Props {
  currentRateMode: SettleRateMode
  rateModeOptions: SegmentedTabOption<SettleRateMode>[]
  foreignCurrencies: string[]
  originalRatesSummary: OriginalRateSummaryItem[]
  baseCurrency: string
  settlementCurrency: string
  isCrossCurrencySettlement: boolean
  baseToSettlementRate: number | null
  baseToSettlementRateSource: SettlementRateSource
  isRefreshingLiveRates: boolean
  formattedLiveRatesFetchedAt: string
  customSettleRateDrafts: Record<string, string>
  getLiveEffectiveRateWithSource: (cur: string) => {
    rate: number | null
    source: SettlementRateSource
  }
  getCustomLiveReferenceRate: (cur: string) => number | null
}

defineProps<Props>()

const emit = defineEmits<{
  (e: 'selectMode', mode: SettleRateMode): void
  (e: 'refreshRates'): void
  (e: 'updateDraft', payload: { currency: string; value: string }): void
  (e: 'fillLiveRate', currency: string): void
  (e: 'saveCustomRates'): void
}>()

const { t } = useI18n()

function handleDraftInput(currency: string, event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('updateDraft', { currency, value })
}
</script>

<template>
  <!-- 按需展開之三模式結算匯率抽屜（原匯率永久保留，不佔平常畫面空間） -->
  <div class="space-y-2.5 border-t border-slate-100 pt-3 dark:border-white/10">
    <div class="flex items-center justify-between gap-2">
      <SegmentedTabs
        :model-value="currentRateMode"
        :options="rateModeOptions"
        size="sm"
        class="flex-1"
        @update:model-value="emit('selectMode', $event)"
      />

      <BaseButton
        variant="secondary"
        size="sm"
        :disabled="isRefreshingLiveRates"
        class="shrink-0"
        @click="emit('refreshRates')"
      >
        <RefreshCw
          class="h-3.5 w-3.5"
          :class="isRefreshingLiveRates ? 'animate-spin' : ''"
        />
        <span class="hidden sm:inline">
          {{
            formattedLiveRatesFetchedAt
              ? t('rates.updatedAtShort', { time: formattedLiveRatesFetchedAt })
              : t('rates.refreshNow')
          }}
        </span>
      </BaseButton>
    </div>

    <!-- 記帳時匯率模式 -->
    <div
      v-if="currentRateMode === 'per_tx'"
      class="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300"
    >
      <div
        v-if="originalRatesSummary.length > 0 || isCrossCurrencySettlement"
        class="flex flex-wrap items-center gap-1.5"
      >
        <span
          v-for="item in originalRatesSummary"
          :key="item.currency"
          class="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 font-semibold tabular-nums text-slate-700 dark:bg-[#2C2C2E] dark:text-slate-200"
        >
          {{ item.text }}
        </span>
        <span
          v-if="isCrossCurrencySettlement && baseToSettlementRate !== null"
          class="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 font-semibold tabular-nums text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
        >
          <span>
            {{
              t('rates.crossBaseBridgeRate', {
                base: baseCurrency,
                rate: baseToSettlementRate,
                target: settlementCurrency,
              })
            }}
          </span>
          <span
            v-if="baseToSettlementRateSource === 'estimated'"
            class="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold text-amber-700 dark:bg-amber-500/25 dark:text-amber-300"
          >
            {{ t('rates.sourceEstimatedTag') }}
          </span>
        </span>
        <button
          v-else-if="isCrossCurrencySettlement"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300"
          @click="emit('selectMode', 'custom')"
        >
          {{
            t('rates.missingRateNeedInput', {
              from: baseCurrency,
              to: settlementCurrency,
            })
          }}
        </button>
      </div>
    </div>

    <!-- 即時匯率對照 -->
    <div
      v-else-if="currentRateMode === 'live'"
      class="flex flex-wrap items-center gap-1.5 text-[11px]"
    >
      <template v-for="cur in foreignCurrencies" :key="cur">
        <span
          v-if="getLiveEffectiveRateWithSource(cur).rate !== null"
          class="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold tabular-nums text-slate-700 dark:bg-[#2C2C2E] dark:text-slate-200"
        >
          <span>1 {{ cur }} =</span>
          <span class="text-emerald-600 dark:text-emerald-400">
            {{ getLiveEffectiveRateWithSource(cur).rate }}
          </span>
          <span>{{ settlementCurrency }}</span>
          <span
            v-if="getLiveEffectiveRateWithSource(cur).source === 'estimated'"
            class="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold text-amber-700 dark:bg-amber-500/25 dark:text-amber-300"
          >
            {{ t('rates.sourceEstimatedTag') }}
          </span>
        </span>
        <button
          v-else
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300"
          @click="emit('selectMode', 'custom')"
        >
          <span>1 {{ cur }} = ? {{ settlementCurrency }}</span>
          <span>· {{ t('rates.needInputShort') }}</span>
        </button>
      </template>
    </div>

    <!-- 自訂結算匯率 -->
    <div v-else-if="currentRateMode === 'custom'" class="space-y-2">
      <div
        v-for="cur in foreignCurrencies"
        :key="cur"
        class="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-elevated)] px-3 py-2 text-xs"
      >
        <span class="shrink-0 font-semibold text-slate-600 dark:text-slate-300">
          1 {{ cur }} =
        </span>
        <input
          :value="customSettleRateDrafts[cur] ?? ''"
          type="number"
          step="any"
          min="0"
          inputmode="decimal"
          :placeholder="t('rates.needInputShort')"
          class="min-h-[36px] min-w-[84px] flex-1 rounded-xl border border-slate-200/80 bg-[var(--surface-card)] px-2.5 py-1 text-xs font-bold tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-white/12 dark:text-white"
          @input="handleDraftInput(cur, $event)"
          @keyup.enter="emit('saveCustomRates')"
        />
        <span class="shrink-0 text-[11px] font-semibold text-slate-500">
          {{ settlementCurrency }}
        </span>
        <span
          v-if="getCustomLiveReferenceRate(cur) !== null"
          class="shrink-0 text-[10px] font-medium tabular-nums text-slate-400 dark:text-slate-400"
        >
          {{
            t('rates.refRateShort', {
              rate: getCustomLiveReferenceRate(cur),
            })
          }}
        </span>
        <BaseButton
          variant="secondary"
          size="sm"
          class="shrink-0"
          @click="emit('fillLiveRate', cur)"
        >
          {{ t('rates.useLiveShort') }}
        </BaseButton>
      </div>
      <BaseButton
        variant="primary"
        size="md"
        block
        @click="emit('saveCustomRates')"
      >
        {{ t('rates.applySettleCustomButton') }}
      </BaseButton>
    </div>
  </div>
</template>
