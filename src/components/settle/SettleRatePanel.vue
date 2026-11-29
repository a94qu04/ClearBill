<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronDown,
  Info,
  PieChart,
  RefreshCw,
  Share2,
} from 'lucide-vue-next'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import type { SettleUpResult } from '@/core/settleUpEngine'
import type { SettlementRateSource } from '@/core/settlementRateResolver'
import { formatCurrencyNumber } from '@/core/currency'
import { calculateCategoryStats } from '@/core/categoryStats'
import { useLedgerStore, type ManagedCategory } from '@/stores/ledgerStore'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'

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
  availableStatsCategoryKeys?: string[]
  selectedStatsCategoryKeys?: string[]
}

const props = withDefaults(defineProps<Props>(), {
  baseSettleUp: null,
  selectedStatsMemberIds: undefined,
  availableStatsCategoryKeys: () => [],
  selectedStatsCategoryKeys: undefined,
})

const emit = defineEmits<{
  (e: 'openShareSheet'): void
  (e: 'toast', message: string): void
  (e: 'update:selectedStatsMemberIds', ids: string[]): void
  (e: 'update:selectedStatsCategoryKeys', keys: string[]): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()

const rateSettingsExpanded = ref(false)
const currencyGuidePinned = ref(false)
const currencyGuideHovered = ref(false)
const currencyGuideRef = ref<HTMLElement | null>(null)
const customSettleRateDrafts = ref<Record<string, string>>({})

const isCurrencyGuideVisible = computed(
  () => currencyGuidePinned.value || currencyGuideHovered.value,
)

function handleDocumentPointerDown(event: MouseEvent) {
  if (!currencyGuidePinned.value) return
  const target = event.target as Node | null
  if (currencyGuideRef.value && target && !currencyGuideRef.value.contains(target)) {
    currencyGuidePinned.value = false
  }
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && currencyGuidePinned.value) {
    currencyGuidePinned.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})

const currentRateMode = computed<'per_tx' | 'live' | 'custom'>(() =>
  store.getProjectSettlementRateMode(props.project),
)

const currentRateModeLabel = computed(() => {
  if (currentRateMode.value === 'live') return t('rates.modeLive')
  if (currentRateMode.value === 'custom') return t('rates.modeCustom')
  return t('rates.modePerTx')
})

const currentRateBasisDescription = computed(() => {
  if (currentRateMode.value === 'live') {
    return t('rates.basisLive')
  }
  if (currentRateMode.value === 'custom') {
    return t('rates.basisCustom')
  }
  if (props.isCrossCurrencySettlement) {
    if (props.baseToSettlementRate !== null) {
      return t('rates.basisPerTxCrossBase', {
        base: props.project.baseCurrency,
        rate: props.baseToSettlementRate,
        target: props.settlementCurrency,
      })
    }
    return t('rates.basisPerTxCrossBaseMissing', {
      base: props.project.baseCurrency,
      target: props.settlementCurrency,
    })
  }
  return t('rates.basisPerTxSameBase')
})

const settlementCurrencyChoices = computed<string[]>(() => {
  const set = new Set<string>(store.availableCurrencies)
  set.add(props.project.baseCurrency.trim().toUpperCase())
  set.add(props.settlementCurrency)
  for (const tx of props.expenses) {
    if (tx.currency) set.add(tx.currency.trim().toUpperCase())
  }
  return Array.from(set)
})

const foreignCurrenciesInProject = computed<string[]>(() => {
  const target = props.settlementCurrency
  const set = new Set<string>()
  for (const tx of [...props.expenses, ...props.settlements]) {
    const cur = tx.currency.trim().toUpperCase()
    if (cur && cur !== target) set.add(cur)
  }
  return Array.from(set)
})

/** 各外幣於原始交易中實際記錄的匯率範圍（供「各筆原匯率」模式清楚呈現保留的原匯率資料） */
const originalRatesSummary = computed<Array<{ currency: string; text: string }>>(() => {
  const base = props.project.baseCurrency.trim().toUpperCase()
  const byCur = new Map<string, number[]>()
  for (const tx of [...props.rawExpenses, ...props.settlements]) {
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
  const result: Array<{ currency: string; text: string }> = []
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
})

const formattedLiveRatesFetchedAt = computed(() => {
  const ts = store.liveRatesFetchedAt
  if (!ts) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts))
  } catch {
    return ''
  }
})

function fmtNum(amount: number, currency: string): string {
  return formatCurrencyNumber(amount, currency, locale.value)
}

const humanMembers = computed(() => {
  const humans = props.project.members.filter((m) => !m.isPool)
  return humans.length > 0 ? humans : props.project.members
})

const selectedMemberIdSet = computed<Set<string>>(() => {
  if (!props.selectedStatsMemberIds) {
    return new Set(humanMembers.value.map((m) => m.id))
  }
  return new Set(props.selectedStatsMemberIds)
})

const isAllStatsMembersSelected = computed(() => {
  if (humanMembers.value.length === 0) return true
  return humanMembers.value.every((m) => selectedMemberIdSet.value.has(m.id))
})

function toggleStatsMember(memberId: string) {
  if (isAllStatsMembersSelected.value) {
    emit('update:selectedStatsMemberIds', [memberId])
    return
  }
  const next = new Set(selectedMemberIdSet.value)
  if (next.has(memberId)) {
    next.delete(memberId)
  } else {
    next.add(memberId)
  }
  emit('update:selectedStatsMemberIds', Array.from(next))
}

function toggleSelectAllStatsMembers() {
  if (isAllStatsMembersSelected.value) {
    emit('update:selectedStatsMemberIds', [])
  } else {
    emit(
      'update:selectedStatsMemberIds',
      humanMembers.value.map((m) => m.id),
    )
  }
}

function resolveCategoryLabel(cat: ManagedCategory): string {
  if (cat.customLabel) return cat.customLabel
  const translated = t(`categories.${cat.key}`)
  return translated === `categories.${cat.key}` ? cat.key : translated
}

const statsCategoryOptions = computed<
  Array<{ key: string; label: string; color: string; icon?: string }>
>(() =>
  props.availableStatsCategoryKeys.map((key) => {
    const found = store.categories.find((c) => c.key === key)
    const translated = t(`categories.${key}`)
    return {
      key,
      label: found
        ? resolveCategoryLabel(found)
        : translated === `categories.${key}`
          ? key
          : translated,
      color: found?.color ?? '#64748b',
      icon: found?.icon,
    }
  }),
)

const selectedCategoryKeySet = computed<Set<string>>(() => {
  if (!props.selectedStatsCategoryKeys) {
    return new Set(props.availableStatsCategoryKeys)
  }
  return new Set(props.selectedStatsCategoryKeys)
})

const isAllStatsCategoriesSelected = computed(() => {
  if (props.availableStatsCategoryKeys.length === 0) return true
  return props.availableStatsCategoryKeys.every((key) =>
    selectedCategoryKeySet.value.has(key),
  )
})

function toggleStatsCategory(categoryKey: string) {
  if (isAllStatsCategoriesSelected.value) {
    emit('update:selectedStatsCategoryKeys', [categoryKey])
    return
  }
  const next = new Set(selectedCategoryKeySet.value)
  if (next.has(categoryKey)) {
    next.delete(categoryKey)
  } else {
    next.add(categoryKey)
  }
  emit('update:selectedStatsCategoryKeys', Array.from(next))
}

function toggleSelectAllStatsCategories() {
  if (isAllStatsCategoriesSelected.value) {
    emit('update:selectedStatsCategoryKeys', [])
  } else {
    emit('update:selectedStatsCategoryKeys', [...props.availableStatsCategoryKeys])
  }
}

const displayedTotalSpend = computed(() => {
  if (isAllStatsMembersSelected.value && isAllStatsCategoriesSelected.value) {
    return props.settleUp.totalProjectExpense
  }
  if (selectedMemberIdSet.value.size === 0 || selectedCategoryKeySet.value.size === 0) {
    return 0
  }
  if (isAllStatsCategoriesSelected.value) {
    return props.settleUp.balances
      .filter((b) => selectedMemberIdSet.value.has(b.memberId))
      .reduce((acc, b) => acc + b.totalExpense, 0)
  }
  const filteredExpenses = props.expenses.filter((tx) =>
    selectedCategoryKeySet.value.has(tx.categoryKey),
  )
  const memberFilter = isAllStatsMembersSelected.value
    ? undefined
    : selectedMemberIdSet.value
  return calculateCategoryStats(
    filteredExpenses,
    props.settlementCurrency,
    memberFilter,
  ).totalNetExpense
})

const displayedBaseTotalSpend = computed(() => {
  if (!props.baseSettleUp) return null
  if (isAllStatsMembersSelected.value && isAllStatsCategoriesSelected.value) {
    return props.baseSettleUp.totalProjectExpense
  }
  if (selectedMemberIdSet.value.size === 0 || selectedCategoryKeySet.value.size === 0) {
    return 0
  }
  if (isAllStatsCategoriesSelected.value) {
    return props.baseSettleUp.balances
      .filter((b) => selectedMemberIdSet.value.has(b.memberId))
      .reduce((acc, b) => acc + b.totalExpense, 0)
  }
  const filteredRawExpenses = props.rawExpenses.filter((tx) =>
    selectedCategoryKeySet.value.has(tx.categoryKey),
  )
  const memberFilter = isAllStatsMembersSelected.value
    ? undefined
    : selectedMemberIdSet.value
  return calculateCategoryStats(
    filteredRawExpenses,
    props.project.baseCurrency,
    memberFilter,
  ).totalNetExpense
})

function syncSettleRateDrafts() {
  const target = props.settlementCurrency
  const base = props.project.baseCurrency.trim().toUpperCase()
  const savedBucket = store.getProjectCustomRatesForTarget(props.project, target)
  const next: Record<string, string> = {}
  for (const cur of foreignCurrenciesInProject.value) {
    const saved = savedBucket?.[cur]
    const live = store.getLiveExchangeRate(cur, target)
    // 僅當結帳幣別等同記帳主幣別時，才從「原始未覆寫交易」取回原記帳匯率，避免讀取覆寫副本
    const fallbackTx =
      target === base
        ? props.rawExpenses.find(
            (tx) =>
              tx.currency.trim().toUpperCase() === cur &&
              tx.exchangeRateToBase > 0,
          )?.exchangeRateToBase
        : undefined
    const val =
      saved ?? live ?? fallbackTx ?? store.getEffectiveExchangeRate(cur, target)
    next[cur] = val !== undefined && val !== null ? String(val) : ''
  }
  customSettleRateDrafts.value = next
}

watch(
  () => [
    props.project.id,
    props.settlementCurrency,
    props.project.baseCurrency,
    currentRateMode.value,
    JSON.stringify(
      store.getProjectCustomRatesForTarget(
        props.project,
        props.settlementCurrency,
      ) ?? {},
    ),
    foreignCurrenciesInProject.value.join(','),
  ],
  () => {
    syncSettleRateDrafts()
  },
  { immediate: true },
)

async function handleChangeSettlementCurrency(event: Event) {
  const nextCurrency = (event.target as HTMLSelectElement).value
  if (!nextCurrency || nextCurrency === props.settlementCurrency) return
  if (!store.liveRatesFetchedAt) {
    void store.refreshExchangeRates(false)
  }
  await store.updateProjectSettlementCurrency(props.project.id, nextCurrency)
  emit(
    'toast',
    t('rates.settlementCurrencyChangedToast', { currency: nextCurrency }),
  )
}

async function handleSelectSettleRateMode(mode: 'per_tx' | 'live' | 'custom') {
  if (mode === 'live' && !store.liveRatesFetchedAt) {
    await store.refreshExchangeRates(false)
  }
  if (mode === 'custom') {
    const parsedMap: Record<string, number> = {}
    for (const cur of foreignCurrenciesInProject.value) {
      const val = Number(customSettleRateDrafts.value[cur])
      if (Number.isFinite(val) && val > 0) {
        parsedMap[cur] = val
      }
    }
    await store.updateProjectSettlementRateConfig(
      props.project.id,
      'custom',
      parsedMap,
    )
  } else {
    await store.updateProjectSettlementRateConfig(props.project.id, mode)
  }
}

async function handleSaveCustomSettleRates() {
  const parsedMap: Record<string, number> = {}
  for (const cur of foreignCurrenciesInProject.value) {
    const val = Number(customSettleRateDrafts.value[cur])
    if (!Number.isFinite(val) || val <= 0) {
      emit('toast', t('validation.exchangeRateRequired'))
      return
    }
    parsedMap[cur] = val
  }
  await store.updateProjectSettlementRateConfig(
    props.project.id,
    'custom',
    parsedMap,
  )
  emit('toast', t('rates.settleCustomAppliedToast'))
}

function getCustomLiveReferenceRate(cur: string): number | null {
  return (
    store.getLiveExchangeRate(cur, props.settlementCurrency) ??
    store.getEffectiveExchangeRateWithSource(cur, props.settlementCurrency).rate
  )
}

async function handleFillLiveToCustomSettleRate(cur: string) {
  let live = store.getLiveExchangeRate(cur, props.settlementCurrency)
  if (live === null) {
    await store.refreshExchangeRates(true)
    live = store.getLiveExchangeRate(cur, props.settlementCurrency)
  }
  if (live === null) {
    emit('toast', t('project.liveRateUnavailableToast'))
    return
  }
  customSettleRateDrafts.value = {
    ...customSettleRateDrafts.value,
    [cur]: String(live),
  }
  await handleSaveCustomSettleRates()
}

async function handleRefreshRatesInSettle() {
  const res = await store.refreshExchangeRates(true)
  if (res) {
    emit('toast', t('rates.refreshedToast'))
  } else {
    emit('toast', t('project.liveRateUnavailableToast'))
  }
}
</script>

<template>
  <section
    class="space-y-2.5 rounded-2xl bg-white px-3.5 py-3 shadow-sm dark:bg-[#1C1C1E] sm:p-4"
  >
    <!-- 頂端整合標題與控制列：消費結構統計 ＋ 結帳幣別／換算基準 Tooltip／匯率模式 ＋ 一鍵分享 -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
        <PieChart class="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span class="truncate">{{ t('stats.title') }}</span>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-1.5">
        <!-- 換算基準 Hover/Click Tooltip -->
        <div
          ref="currencyGuideRef"
          class="relative inline-flex items-center"
          @mouseenter="currencyGuideHovered = true"
          @mouseleave="currencyGuideHovered = false"
        >
          <button
            type="button"
            :aria-label="t('rates.currencyGuideToggle')"
            :aria-expanded="isCurrencyGuideVisible"
            class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-700 dark:bg-[#2C2C2E] dark:text-slate-400 dark:hover:bg-white/15 dark:hover:text-slate-100"
            :class="isCurrencyGuideVisible ? 'ring-1 ring-emerald-500/40 text-emerald-600 dark:text-emerald-400' : ''"
            @click.stop="currencyGuidePinned = !currencyGuidePinned"
            @focus="currencyGuideHovered = true"
            @blur="currencyGuideHovered = false"
          >
            <Info class="h-3.5 w-3.5" />
          </button>

          <!-- Hover / Click 浮動 Tooltip：說明目前換算基準與雙幣別定位 -->
          <div
            v-if="isCurrencyGuideVisible"
            role="tooltip"
            class="absolute right-0 top-full z-30 mt-2 w-64 space-y-2 rounded-xl border border-slate-200/90 bg-white p-3 text-left text-[11px] leading-relaxed text-slate-600 shadow-lg dark:border-white/10 dark:bg-[#2C2C2E] dark:text-slate-200 sm:w-72"
          >
            <div class="space-y-0.5">
              <div class="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                {{ t('rates.currentBasisLabel') }} · {{ currentRateModeLabel }}
              </div>
              <p class="font-medium text-slate-800 dark:text-slate-100">
                {{ currentRateBasisDescription }}
              </p>
            </div>
            <div class="space-y-1.5 border-t border-slate-100 pt-2 dark:border-white/10">
              <div class="flex items-start gap-1.5">
                <span class="mt-0.5 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                  {{ t('rates.guideBaseLabel', { currency: project.baseCurrency }) }}
                </span>
                <span class="min-w-0 flex-1 text-[10px] text-slate-500 dark:text-slate-300">
                  {{ t('rates.guideBaseDesc') }}
                </span>
              </div>
              <div class="flex items-start gap-1.5">
                <span class="mt-0.5 shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {{ t('rates.guideSettleLabel', { currency: settlementCurrency }) }}
                </span>
                <span class="min-w-0 flex-1 text-[10px] text-slate-500 dark:text-slate-300">
                  {{ t('rates.guideSettleDesc') }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <button
          v-if="foreignCurrenciesInProject.length > 0"
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-200/80 dark:bg-[#2C2C2E] dark:text-slate-300 dark:hover:bg-white/15"
          :class="rateSettingsExpanded ? 'ring-1 ring-emerald-500/40 text-emerald-700 dark:text-emerald-300' : ''"
          @click="rateSettingsExpanded = !rateSettingsExpanded"
        >
          <span>{{ currentRateModeLabel }}</span>
          <ChevronDown
            class="h-3 w-3 shrink-0 transition-transform"
            :class="rateSettingsExpanded ? 'rotate-180' : ''"
          />
        </button>

        <button
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 sm:px-3"
          @click="emit('openShareSheet')"
        >
          <Share2 class="h-3 w-3" />
          <span>{{ t('share.button') }}</span>
        </button>
      </div>
    </div>

    <!-- 緊湊專案總支出摘要列（同列右側顯示成員頭像圓圈複選與全選／全不選） -->
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-[11px] font-medium text-slate-400 dark:text-slate-500">
          {{ t('settle.projectTotalSpend') }}
        </span>
        <span class="inline-flex items-center gap-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white sm:text-2xl">
          <span class="relative inline-flex items-center">
            <select
              :value="settlementCurrency"
              :aria-label="t('rates.settlementCurrencyLabel')"
              class="h-6 cursor-pointer appearance-none rounded-md bg-emerald-500/15 pl-1.5 pr-4 text-xs font-extrabold leading-none tracking-wide text-emerald-700 transition hover:bg-emerald-500/25 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
              @change="handleChangeSettlementCurrency"
            >
              <option
                v-for="code in settlementCurrencyChoices"
                :key="code"
                :value="code"
              >
                {{ code }}
              </option>
            </select>
            <ChevronDown class="pointer-events-none absolute right-1 h-3 w-3 text-emerald-700 dark:text-emerald-300" />
          </span>
          <span>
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

      <!-- 同列右側：成員圓圈篩選 ＋ 類別圖示篩選（皆為預設全選、全選時點擊單選、非全選時點擊複選） -->
      <div
        v-if="humanMembers.length > 0 || statsCategoryOptions.length > 0"
        class="flex flex-col items-end gap-1.5"
      >
        <div
          v-if="humanMembers.length > 0"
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

        <div
          v-if="statsCategoryOptions.length > 0"
          class="flex flex-wrap items-center justify-end gap-1.5"
        >
          <div class="flex flex-wrap items-center gap-1">
            <button
              v-for="cat in statsCategoryOptions"
              :key="cat.key"
              type="button"
              :title="cat.label"
              :aria-label="cat.label"
              :aria-pressed="selectedCategoryKeySet.has(cat.key)"
              class="rounded-full transition active:scale-95"
              :class="
                selectedCategoryKeySet.has(cat.key)
                  ? 'ring-2 ring-emerald-500 ring-offset-1 ring-offset-white dark:ring-emerald-400 dark:ring-offset-[#1C1C1E]'
                  : 'opacity-35 grayscale hover:opacity-70'
              "
              @click="toggleStatsCategory(cat.key)"
            >
              <CategoryIconBadge
                :icon="cat.icon"
                :category-key="cat.key"
                :color="cat.color"
                size="xs"
              />
            </button>
          </div>
          <button
            type="button"
            class="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-[#2C2C2E] dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-300"
            @click="toggleSelectAllStatsCategories"
          >
            {{
              isAllStatsCategoriesSelected
                ? t('split.quickSelectNone')
                : t('split.quickSelectAll')
            }}
          </button>
        </div>
      </div>
    </div>

    <!-- 按需展開之三模式結算匯率抽屜（原匯率永久保留，不佔平常畫面空間） -->
    <div
      v-if="rateSettingsExpanded && foreignCurrenciesInProject.length > 0"
      class="space-y-2.5 border-t border-slate-100 pt-3 dark:border-white/10"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-black/[0.06] p-1 text-[11px] font-semibold dark:bg-[#2C2C2E]">
          <button
            type="button"
            class="rounded-lg py-1.5 transition"
            :class="
              currentRateMode === 'per_tx'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#3A3A3C] dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            "
            @click="handleSelectSettleRateMode('per_tx')"
          >
            {{ t('rates.modePerTx') }}
          </button>
          <button
            type="button"
            class="rounded-lg py-1.5 transition"
            :class="
              currentRateMode === 'live'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#3A3A3C] dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            "
            @click="handleSelectSettleRateMode('live')"
          >
            {{ t('rates.modeLive') }}
          </button>
          <button
            type="button"
            class="rounded-lg py-1.5 transition"
            :class="
              currentRateMode === 'custom'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#3A3A3C] dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            "
            @click="handleSelectSettleRateMode('custom')"
          >
            {{ t('rates.modeCustom') }}
          </button>
        </div>

        <button
          type="button"
          :disabled="store.isRefreshingLiveRates"
          class="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-2 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200 disabled:opacity-50 dark:bg-[#2C2C2E] dark:text-slate-300"
          @click="handleRefreshRatesInSettle"
        >
          <RefreshCw
            class="h-3 w-3"
            :class="store.isRefreshingLiveRates ? 'animate-spin' : ''"
          />
          <span class="hidden sm:inline">
            {{
              formattedLiveRatesFetchedAt
                ? t('rates.updatedAtShort', { time: formattedLiveRatesFetchedAt })
                : t('rates.refreshNow')
            }}
          </span>
        </button>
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
                  base: project.baseCurrency,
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
            @click="handleSelectSettleRateMode('custom')"
          >
            {{
              t('rates.missingRateNeedInput', {
                from: project.baseCurrency,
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
        <template v-for="cur in foreignCurrenciesInProject" :key="cur">
          <span
            v-if="store.getEffectiveExchangeRateWithSource(cur, settlementCurrency).rate !== null"
            class="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold tabular-nums text-slate-700 dark:bg-[#2C2C2E] dark:text-slate-200"
          >
            <span>1 {{ cur }} =</span>
            <span class="text-emerald-600 dark:text-emerald-400">
              {{ store.getEffectiveExchangeRateWithSource(cur, settlementCurrency).rate }}
            </span>
            <span>{{ settlementCurrency }}</span>
            <span
              v-if="store.getEffectiveExchangeRateWithSource(cur, settlementCurrency).source === 'estimated'"
              class="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold text-amber-700 dark:bg-amber-500/25 dark:text-amber-300"
            >
              {{ t('rates.sourceEstimatedTag') }}
            </span>
          </span>
          <button
            v-else
            type="button"
            class="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300"
            @click="handleSelectSettleRateMode('custom')"
          >
            <span>1 {{ cur }} = ? {{ settlementCurrency }}</span>
            <span>· {{ t('rates.needInputShort') }}</span>
          </button>
        </template>
      </div>

      <!-- 自訂結算匯率 -->
      <div v-else-if="currentRateMode === 'custom'" class="space-y-2">
        <div
          v-for="cur in foreignCurrenciesInProject"
          :key="cur"
          class="flex items-center gap-2 rounded-xl bg-slate-100/80 px-3 py-2 text-xs dark:bg-[#2C2C2E]"
        >
          <span class="shrink-0 font-semibold text-slate-600 dark:text-slate-300">
            1 {{ cur }} =
          </span>
          <input
            v-model="customSettleRateDrafts[cur]"
            type="number"
            step="any"
            min="0"
            inputmode="decimal"
            :placeholder="t('rates.needInputShort')"
            class="min-w-0 flex-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-[#1C1C1E] dark:text-white"
            @keyup.enter="handleSaveCustomSettleRates"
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
          <button
            type="button"
            class="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 shadow-sm transition hover:text-emerald-600 dark:bg-[#1C1C1E] dark:text-slate-300"
            @click="handleFillLiveToCustomSettleRate(cur)"
          >
            {{ t('rates.useLiveShort') }}
          </button>
        </div>
        <button
          type="button"
          class="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          @click="handleSaveCustomSettleRates"
        >
          {{ t('rates.applySettleCustomButton') }}
        </button>
      </div>
    </div>

    <!-- 整合：消費結構圓餅圖與分類佔比明細插槽 -->
    <slot name="stats" />
  </section>
</template>
