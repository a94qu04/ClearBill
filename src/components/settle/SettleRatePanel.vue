<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronDown, PieChart, Share2 } from 'lucide-vue-next'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import type { SettleUpResult } from '@/core/settleUpEngine'
import type { SettlementRateSource } from '@/core/settlementRateResolver'
import { formatCurrencyNumber } from '@/core/currency'
import { useLedgerStore } from '@/stores/ledgerStore'
import { useSettleRatePanel } from '@/composables/useSettleRatePanel'
import MemberAvatar from '@/components/MemberAvatar.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import FilterChip from '@/components/ui/FilterChip.vue'
import SettleCurrencyGuidePopover from '@/components/settle/SettleCurrencyGuidePopover.vue'
import SettleRateDrawer from '@/components/settle/SettleRateDrawer.vue'

interface Props {
  project: Project
  settleUp: SettleUpResult
  baseSettleUp?: SettleUpResult | null
  expenses: Transaction[]
  rawExpenses: Transaction[]
  settlements: Transaction[]
  settlementCurrency: string
  isCrossCurrencySettlement: boolean
  baseToSettlementRate: number | null
  baseToSettlementRateSource: SettlementRateSource
  selectedStatsMemberIds?: string[]
  /** 'stats' 顯示消費結構統計與成員圓圈濾鏡；'settle' 顯示結算總支出與分享控制列 */
  mode?: 'stats' | 'settle'
}

const props = withDefaults(defineProps<Props>(), {
  baseSettleUp: null,
  selectedStatsMemberIds: undefined,
  mode: 'settle',
})

const emit = defineEmits<{
  (e: 'openShareSheet'): void
  (e: 'toast', message: string): void
  (e: 'update:selectedStatsMemberIds', ids: string[]): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()

const {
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
} = useSettleRatePanel({
  getProject: () => props.project,
  getSettleUp: () => props.settleUp,
  getBaseSettleUp: () => props.baseSettleUp,
  getExpenses: () => props.expenses,
  getRawExpenses: () => props.rawExpenses,
  getSettlements: () => props.settlements,
  getSettlementCurrency: () => props.settlementCurrency,
  getIsCrossCurrencySettlement: () => props.isCrossCurrencySettlement,
  getBaseToSettlementRate: () => props.baseToSettlementRate,
  getSelectedStatsMemberIds: () => props.selectedStatsMemberIds,
  getLocale: () => locale.value,
  t: (key, params) => (params ? t(key, params) : t(key)),
  store: {
    getAvailableCurrencies: () => store.availableCurrencies,
    getLiveRatesFetchedAt: () => store.liveRatesFetchedAt,
    getIsRefreshingLiveRates: () => store.isRefreshingLiveRates,
    getProjectSettlementRateMode: (project) =>
      store.getProjectSettlementRateMode(project),
    getProjectCustomRatesForTarget: (project, target) =>
      store.getProjectCustomRatesForTarget(project, target),
    getLiveExchangeRate: (from, to) => store.getLiveExchangeRate(from, to),
    getEffectiveExchangeRate: (from, to) =>
      store.getEffectiveExchangeRate(from, to),
    getEffectiveExchangeRateWithSource: (from, to) =>
      store.getEffectiveExchangeRateWithSource(from, to),
    refreshExchangeRates: (force) => store.refreshExchangeRates(force),
    updateProjectSettlementCurrency: (projectId, currency) =>
      store.updateProjectSettlementCurrency(projectId, currency),
    updateProjectSettlementRateConfig: (projectId, mode, customRates) =>
      store.updateProjectSettlementRateConfig(projectId, mode, customRates),
  },
  onToast: (message) => emit('toast', message),
  onUpdateSelectedStatsMemberIds: (ids) =>
    emit('update:selectedStatsMemberIds', ids),
})

function fmtNum(amount: number, currency: string): string {
  return formatCurrencyNumber(amount, currency, locale.value)
}

function onCurrencySelectChange(event: Event) {
  const nextCurrency = (event.target as HTMLSelectElement).value
  void handleChangeSettlementCurrency(nextCurrency)
}
</script>

<template>
  <section
    class="space-y-2.5 rounded-2xl bg-[var(--surface-card)] px-3.5 py-3 shadow-sm sm:p-4"
  >
    <!-- 頂端整合標題與控制列：標題 ＋ 換算基準 Tooltip／匯率模式 ＋（結算頁）一鍵分享 -->
    <div class="relative flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
        <PieChart
          v-if="mode === 'stats'"
          class="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
        />
        <span class="truncate">
          {{ mode === 'stats' ? t('stats.title') : t('settle.projectTotalSpend') }}
        </span>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-1.5">
        <SettleCurrencyGuidePopover
          :current-rate-mode-label="currentRateModeLabel"
          :current-rate-basis-description="currentRateBasisDescription"
          :base-currency="project.baseCurrency"
          :settlement-currency="settlementCurrency"
        />

        <FilterChip
          v-if="foreignCurrenciesInProject.length > 0"
          :selected="rateSettingsExpanded"
          tone="accent"
          size="sm"
          @click="rateSettingsExpanded = !rateSettingsExpanded"
        >
          <span>{{ currentRateModeLabel }}</span>
          <ChevronDown
            class="h-3.5 w-3.5 shrink-0 transition-transform"
            :class="rateSettingsExpanded ? 'rotate-180' : ''"
          />
        </FilterChip>

        <BaseButton
          v-if="mode === 'settle'"
          variant="primary"
          size="sm"
          class="shrink-0"
          @click="emit('openShareSheet')"
        >
          <Share2 class="h-3.5 w-3.5" />
          <span>{{ t('share.button') }}</span>
        </BaseButton>
      </div>
    </div>

    <!-- 緊湊專案總支出摘要列（統計模式右側顯示成員頭像圓圈複選與全選／全不選） -->
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          v-if="mode === 'stats'"
          class="text-[11px] font-medium text-slate-400 dark:text-slate-500"
        >
          {{ t('settle.projectTotalSpend') }}
        </span>
        <span class="inline-flex max-w-full flex-wrap items-center gap-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white sm:text-2xl">
          <span class="relative inline-flex shrink-0 items-center">
            <select
              :value="settlementCurrency"
              :aria-label="t('rates.settlementCurrencyLabel')"
              class="cursor-pointer appearance-none rounded-md bg-emerald-500/15 py-0.5 pl-1.5 pr-5 font-extrabold leading-tight tracking-wide text-emerald-700 transition hover:bg-emerald-500/25 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
              @change="onCurrencySelectChange"
            >
              <option
                v-for="code in settlementCurrencyChoices"
                :key="code"
                :value="code"
              >
                {{ code }}
              </option>
            </select>
            <ChevronDown class="pointer-events-none absolute right-1 h-4 w-4 text-emerald-700 dark:text-emerald-300" />
          </span>
          <span class="min-w-0 break-all">
            {{ fmtNum(displayedTotalSpend, settlementCurrency) }}
          </span>
        </span>
        <span
          v-if="isCrossCurrencySettlement && displayedBaseTotalSpend !== null"
          class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500 dark:bg-[#2C2C2E] dark:text-slate-300"
        >
          {{
            t('rates.baseAmountTag', {
              amount: `${project.baseCurrency} ${fmtNum(displayedBaseTotalSpend, project.baseCurrency)}`,
            })
          }}
        </span>
      </div>

      <!-- 同列右側（僅統計模式）：成員圓圈複選 ＋ 全選／全不選 -->
      <div
        v-if="mode === 'stats' && humanMembers.length > 0"
        class="flex flex-wrap items-center justify-end gap-1.5"
      >
        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="m in humanMembers"
            :key="m.id"
            type="button"
            :title="m.name"
            :aria-label="m.name"
            :aria-pressed="selectedMemberIdSet.has(m.id)"
            class="rounded-full transition active:scale-95"
            :class="
              selectedMemberIdSet.has(m.id)
                ? 'ring-2 ring-emerald-500 ring-offset-1 ring-offset-white dark:ring-emerald-400 dark:ring-offset-[#1C1C1E]'
                : 'opacity-35 grayscale hover:opacity-70'
            "
            @click="toggleStatsMember(m.id)"
          >
            <MemberAvatar
              :name="m.name"
              :color="m.avatarColor"
              :text="m.avatarText"
              :image="m.avatarImage"
              size="xs"
            />
          </button>
        </div>
        <button
          type="button"
          class="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-[#2C2C2E] dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-300"
          @click="toggleSelectAllStatsMembers"
        >
          {{
            isAllStatsMembersSelected
              ? t('split.quickSelectNone')
              : t('split.quickSelectAll')
          }}
        </button>
      </div>
    </div>

    <SettleRateDrawer
      v-if="rateSettingsExpanded && foreignCurrenciesInProject.length > 0"
      :current-rate-mode="currentRateMode"
      :rate-mode-options="rateModeOptions"
      :foreign-currencies="foreignCurrenciesInProject"
      :original-rates-summary="originalRatesSummary"
      :base-currency="project.baseCurrency"
      :settlement-currency="settlementCurrency"
      :is-cross-currency-settlement="isCrossCurrencySettlement"
      :base-to-settlement-rate="baseToSettlementRate"
      :base-to-settlement-rate-source="baseToSettlementRateSource"
      :is-refreshing-live-rates="store.isRefreshingLiveRates"
      :formatted-live-rates-fetched-at="formattedLiveRatesFetchedAt"
      :custom-settle-rate-drafts="customSettleRateDrafts"
      :get-live-effective-rate-with-source="getLiveEffectiveRateWithSource"
      :get-custom-live-reference-rate="getCustomLiveReferenceRate"
      @select-mode="handleSelectSettleRateMode"
      @refresh-rates="handleRefreshRatesInSettle"
      @update-draft="updateCustomRateDraft($event.currency, $event.value)"
      @fill-live-rate="handleFillLiveToCustomSettleRate"
      @save-custom-rates="handleSaveCustomSettleRates"
    />

    <!-- 整合：消費結構圓餅圖與分類佔比明細插槽 -->
    <slot name="stats" />
  </section>
</template>
