<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, PieChart } from 'lucide-vue-next'
import type { ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import { useLedgerStore, type ManagedCategory } from '@/stores/ledgerStore'
import { calculateCategoryStats } from '@/core/categoryStats'
import { formatCurrencyAmount, fromMinorUnits } from '@/core/currency'
import { computeTxLedgerBreakdown } from '@/core/memberLedger'
import { isPoolMemberId } from '@/core/poolFund'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'

interface Props {
  transactions: Transaction[]
  rawTransactions?: Transaction[]
  baseCurrency: string
  projectBaseCurrency?: string
  members?: ProjectMember[]
  filterMemberIds?: ReadonlySet<string>
  /** 嵌入頂部整合總覽卡時不重複外層白卡與標題 */
  embedded?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  rawTransactions: undefined,
  projectBaseCurrency: undefined,
  members: () => [],
  filterMemberIds: undefined,
  embedded: false,
})

const { t, locale } = useI18n()
const store = useLedgerStore()

const hoveredKey = ref<string | null>(null)
const selectedKey = ref<string | null>(null)
const expandedTxId = ref<string | null>(null)
const activeKey = computed(() => hoveredKey.value ?? selectedKey.value)

const showProjectBaseHint = computed(() => {
  const projectBase = props.projectBaseCurrency?.trim().toUpperCase()
  return (
    Boolean(projectBase) &&
    projectBase !== props.baseCurrency.trim().toUpperCase()
  )
})

const projectBaseStats = computed(() => {
  if (!showProjectBaseHint.value || !props.projectBaseCurrency) return null
  return calculateCategoryStats(
    props.rawTransactions ?? props.transactions,
    props.projectBaseCurrency,
    props.filterMemberIds,
  )
})

const projectBaseAmountMap = computed<Map<string, number>>(() => {
  const map = new Map<string, number>()
  if (!projectBaseStats.value) return map
  for (const item of projectBaseStats.value.items) {
    map.set(item.categoryKey, item.amount)
  }
  return map
})

function resolveCategoryLabel(cat: ManagedCategory): string {
  if (cat.customLabel) return cat.customLabel
  const translated = t(`categories.${cat.key}`)
  return translated === `categories.${cat.key}` ? cat.key : translated
}

function getCategoryLabel(key: string): string {
  const found = store.categories.find((c) => c.key === key)
  if (found) return resolveCategoryLabel(found)
  const translated = t(`categories.${key}`)
  return translated === `categories.${key}` ? key : translated
}

function getCategoryColor(key: string): string {
  return store.categories.find((c) => c.key === key)?.color ?? '#64748b'
}

function getCategoryIcon(key: string): string | undefined {
  return store.categories.find((c) => c.key === key)?.icon
}

const stats = computed(() =>
  calculateCategoryStats(
    props.transactions,
    props.baseCurrency,
    props.filterMemberIds,
  ),
)

function getMemberName(memberId: string): string {
  const found = props.members.find((m) => m.id === memberId)
  if (found) return found.name
  if (isPoolMemberId(memberId)) return t('pool.defaultName')
  return memberId
}

function getMemberColor(memberId: string): string {
  return (
    props.members.find((m) => m.id === memberId)?.avatarColor ?? '#10b981'
  )
}

function getMemberAvatar(memberId: string): string | undefined {
  return props.members.find((m) => m.id === memberId)?.avatarImage
}

function getMemberAvatarText(memberId: string): string | undefined {
  return props.members.find((m) => m.id === memberId)?.avatarText
}

interface CategoryDetailShareItem {
  memberId: string
  name: string
  color: string
  avatarText?: string
  image?: string
  amount: number
  isFilteredIn: boolean
}

interface CategoryDetailEntry {
  tx: Transaction
  rawTx: Transaction
  title: string
  amountInBase: number
  isRefund: boolean
  shares: CategoryDetailShareItem[]
}

const rawTxMap = computed(() => {
  const map = new Map<string, Transaction>()
  for (const tx of props.rawTransactions ?? props.transactions) {
    map.set(tx.id, tx)
  }
  return map
})

function getCategoryDetailEntries(categoryKey: string): CategoryDetailEntry[] {
  const filterSet = props.filterMemberIds
  const list: CategoryDetailEntry[] = []

  for (const tx of props.transactions) {
    if (tx.isDeleted) continue
    if (tx.type !== 'expense' && tx.type !== 'refund') continue
    if (tx.categoryKey !== categoryKey) continue

    let amountInBase = 0
    const shares: CategoryDetailShareItem[] = []
    if (tx.splitConfig && tx.splitConfig.shares.length > 0) {
      const breakdown = computeTxLedgerBreakdown(tx, props.baseCurrency)
      if (!breakdown) continue
      for (const [mid, units] of breakdown.shareUnitsByMember.entries()) {
        if (units <= 0) continue
        shares.push({
          memberId: mid,
          name: getMemberName(mid),
          color: getMemberColor(mid),
          avatarText: getMemberAvatarText(mid),
          image: getMemberAvatar(mid),
          amount: fromMinorUnits(
            breakdown.direction * units,
            props.baseCurrency,
          ),
          isFilteredIn: !filterSet || filterSet.has(mid),
        })
      }
      if (filterSet) {
        let matchedUnits = 0
        let hasMatched = false
        for (const [mid, units] of breakdown.shareUnitsByMember.entries()) {
          if (filterSet.has(mid) && units > 0) {
            matchedUnits += units
            hasMatched = true
          }
        }
        if (!hasMatched) continue
        amountInBase = fromMinorUnits(
          breakdown.direction * matchedUnits,
          props.baseCurrency,
        )
      } else {
        amountInBase = fromMinorUnits(
          breakdown.direction * breakdown.totalShareUnits,
          props.baseCurrency,
        )
      }
    } else {
      if (filterSet) continue
      const rate =
        Number.isFinite(tx.exchangeRateToBase) && tx.exchangeRateToBase > 0
          ? tx.exchangeRateToBase
          : 1
      const direction = tx.type === 'refund' ? -1 : 1
      amountInBase = direction * tx.amount * rate
    }

    const rawTx = rawTxMap.value.get(tx.id) ?? tx
    list.push({
      tx,
      rawTx,
      title: tx.note?.trim() || getCategoryLabel(tx.categoryKey),
      amountInBase,
      isRefund: tx.type === 'refund',
      shares,
    })
  }

  return list.sort((a, b) => {
    const d = b.tx.date.localeCompare(a.tx.date)
    if (d !== 0) return d
    return b.tx.time.localeCompare(a.tx.time)
  })
}

const CHART_RADIUS = 54
const CHART_CIRCUMFERENCE = 2 * Math.PI * CHART_RADIUS

interface ChartSlice {
  categoryKey: string
  label: string
  color: string
  icon?: string
  amount: number
  projectBaseAmount?: number
  percentage: number
  count: number
  dashLength: number
  dashOffset: number
}

const slices = computed<ChartSlice[]>(() => {
  const total = stats.value.positiveChartTotal
  if (total <= 0 || stats.value.items.length === 0) return []

  let accumulatedFraction = 0
  const itemCount = stats.value.items.length
  const gap = itemCount > 1 ? 2.2 : 0

  return stats.value.items.map((item) => {
    const fraction = item.amount / total
    const rawLength = fraction * CHART_CIRCUMFERENCE
    const dashLength = Math.max(2, rawLength - gap)
    const dashOffset = -accumulatedFraction * CHART_CIRCUMFERENCE
    accumulatedFraction += fraction

    return {
      categoryKey: item.categoryKey,
      label: getCategoryLabel(item.categoryKey),
      color: getCategoryColor(item.categoryKey),
      icon: getCategoryIcon(item.categoryKey),
      amount: item.amount,
      projectBaseAmount: projectBaseAmountMap.value.get(item.categoryKey),
      percentage: item.percentage,
      count: item.count,
      dashLength,
      dashOffset,
    }
  })
})

const focusedSlice = computed(() =>
  activeKey.value
    ? slices.value.find((s) => s.categoryKey === activeKey.value) ?? null
    : null,
)

const refundOffsetAmount = computed(() => {
  const diff = stats.value.positiveChartTotal - stats.value.totalNetExpense
  return diff > 0.0001 ? diff : 0
})

const refundOffsetFormulaText = computed(() => {
  if (refundOffsetAmount.value <= 0) return ''
  return t('stats.refundOffsetFormula', {
    gross: formatCurrencyAmount(
      stats.value.positiveChartTotal,
      props.baseCurrency,
      locale.value,
    ),
    offset: formatCurrencyAmount(
      refundOffsetAmount.value,
      props.baseCurrency,
      locale.value,
    ),
    net: formatCurrencyAmount(
      stats.value.totalNetExpense,
      props.baseCurrency,
      locale.value,
    ),
  })
})

function toggleSelect(key: string) {
  selectedKey.value = selectedKey.value === key ? null : key
  expandedTxId.value = null
}

function toggleExpandTx(txId: string) {
  expandedTxId.value = expandedTxId.value === txId ? null : txId
}

function clearSelection() {
  selectedKey.value = null
  hoveredKey.value = null
  expandedTxId.value = null
}
</script>

<template>
  <section
    :class="
      embedded
        ? 'border-t border-slate-100 pt-3 dark:border-white/10'
        : 'rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]'
    "
  >
    <div v-if="!embedded" class="mb-3 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
        <PieChart class="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        <span>{{ t('stats.title') }}</span>
      </div>
      <span
        v-if="slices.length > 0"
        class="text-[11px] font-medium text-slate-400 dark:text-slate-500"
      >
        {{ t('stats.categoryCount', { count: slices.length }) }}
      </span>
    </div>

    <p
      v-if="slices.length === 0"
      class="py-6 text-center text-xs text-slate-400 dark:text-slate-500"
    >
      {{ t('stats.empty') }}
    </p>

    <div
      v-else
      class="space-y-2.5"
    >
      <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        <!-- SVG 甜甜圈圓餅圖（Hover 即時預覽、點擊鎖定高亮並與右側清單雙向連動） -->
        <div class="relative flex h-36 w-36 shrink-0 items-center justify-center sm:h-40 sm:w-40">
          <svg
            viewBox="0 0 140 140"
            class="h-full w-full -rotate-90"
            role="img"
            :aria-label="t('stats.title')"
          >
            <!-- 底環 -->
            <circle
              cx="70"
              cy="70"
              :r="CHART_RADIUS"
              fill="none"
              class="stroke-slate-100 dark:stroke-slate-800"
              stroke-width="18"
            />

            <!-- 各分類扇形圓弧 -->
            <circle
              v-for="slice in slices"
              :key="slice.categoryKey"
              cx="70"
              cy="70"
              :r="CHART_RADIUS"
              fill="none"
              :stroke="slice.color"
              :stroke-width="activeKey === slice.categoryKey ? 22 : 18"
              :stroke-dasharray="`${slice.dashLength} ${CHART_CIRCUMFERENCE}`"
              :stroke-dashoffset="slice.dashOffset"
              stroke-linecap="butt"
              class="cursor-pointer transition-all duration-200"
              :class="
                activeKey && activeKey !== slice.categoryKey
                  ? 'opacity-30'
                  : 'opacity-100'
              "
              @click="toggleSelect(slice.categoryKey)"
              @mouseenter="hoveredKey = slice.categoryKey"
              @mouseleave="hoveredKey = null"
            />
          </svg>

          <!-- 中心摘要（預設顯示淨支出；hover / 點擊時動態顯示該分類名稱與金額；點中心可取消鎖定） -->
          <button
            type="button"
            class="absolute inset-6 flex flex-col items-center justify-center rounded-full px-2 text-center focus:outline-none"
            :class="selectedKey ? 'cursor-pointer' : 'pointer-events-none'"
            :tabindex="selectedKey ? 0 : -1"
            @click="clearSelection"
          >
            <template v-if="focusedSlice">
              <span class="inline-flex max-w-full items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <span
                  class="h-1.5 w-1.5 shrink-0 rounded-full"
                  :style="{ backgroundColor: focusedSlice.color }"
                />
                <span class="truncate">{{ focusedSlice.label }}</span>
              </span>
              <span class="mt-0.5 max-w-full truncate text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                <MoneyText :amount="focusedSlice.amount" :currency="baseCurrency" />
              </span>
              <span class="text-[10px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {{ focusedSlice.percentage }}%
              </span>
            </template>
            <template v-else>
              <span class="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {{ t('stats.totalLabel') }}
              </span>
              <span class="mt-0.5 max-w-full truncate text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                <MoneyText :amount="stats.totalNetExpense" :currency="baseCurrency" />
              </span>
              <span
                v-if="showProjectBaseHint && projectBaseStats && projectBaseCurrency"
                class="max-w-full truncate text-[9px] font-semibold tabular-nums text-slate-400 dark:text-slate-500"
              >
                <MoneyText :amount="projectBaseStats.totalNetExpense" :currency="projectBaseCurrency" />
              </span>
            </template>
          </button>
        </div>

        <!-- 右側分類佔比明細清單（高資訊密度：百分比移至名稱旁、右側專心對齊金額） -->
        <ul class="w-full min-w-0 flex-1 space-y-1">
          <li
            v-for="slice in slices"
            :key="slice.categoryKey"
          >
            <button
              type="button"
              :aria-pressed="selectedKey === slice.categoryKey"
              class="w-full rounded-xl px-2.5 py-2 text-left transition"
              :class="[
                activeKey === slice.categoryKey
                  ? 'bg-emerald-500/10 ring-1 ring-emerald-500/30'
                  : 'hover:bg-slate-50 dark:hover:bg-[#2C2C2E]',
                activeKey && activeKey !== slice.categoryKey ? 'opacity-70 hover:opacity-100' : '',
              ]"
              @click="toggleSelect(slice.categoryKey)"
              @mouseenter="hoveredKey = slice.categoryKey"
              @mouseleave="hoveredKey = null"
            >
              <div class="flex items-center justify-between gap-2.5">
                <div class="flex min-w-0 items-center gap-2">
                  <CategoryIconBadge
                    :icon="slice.icon"
                    :category-key="slice.categoryKey"
                    :color="slice.color"
                    size="xs"
                  />
                  <div class="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                    <span class="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                      {{ slice.label }}
                    </span>
                    <span class="shrink-0 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                      ({{ t('stats.entryCount', { count: slice.count }) }}) · {{ slice.percentage }}%
                    </span>
                  </div>
                </div>
                <div class="flex shrink-0 flex-col items-end leading-tight tabular-nums">
                  <span class="text-sm font-extrabold text-slate-900 dark:text-white">
                    <MoneyText :amount="slice.amount" :currency="baseCurrency" />
                  </span>
                  <span
                    v-if="showProjectBaseHint && projectBaseCurrency && slice.projectBaseAmount !== undefined"
                    class="text-[10px] font-medium text-slate-400 dark:text-slate-500"
                  >
                    <MoneyText :amount="slice.projectBaseAmount" :currency="projectBaseCurrency" />
                  </span>
                </div>
              </div>
              <!-- 緊湊比例進度條 -->
              <div class="mt-1.5 flex items-center gap-2">
                <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    :style="{
                      width: `${Math.min(100, Math.max(2, slice.percentage))}%`,
                      backgroundColor: slice.color,
                    }"
                  />
                </div>
                <ChevronDown
                  class="h-3 w-3 shrink-0 text-slate-400 transition-transform"
                  :class="selectedKey === slice.categoryKey ? 'rotate-180 text-emerald-500' : ''"
                />
              </div>
            </button>

            <!-- 點擊分類後於該分類條正下方展開明細（不顯示墊付人，點擊該筆展開分攤明細） -->
            <div
              v-if="selectedKey === slice.categoryKey"
              class="mt-1.5 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-[#2C2C2E]/70"
            >
              <ul class="max-h-64 divide-y divide-slate-200/70 overflow-y-auto dark:divide-white/10">
                <li
                  v-for="item in getCategoryDetailEntries(slice.categoryKey)"
                  :key="item.tx.id"
                  class="px-2.5 py-2"
                >
                  <button
                    type="button"
                    :aria-expanded="expandedTxId === item.tx.id"
                    class="flex w-full items-center justify-between gap-2 text-left transition hover:opacity-80"
                    :class="item.shares.length > 0 ? 'cursor-pointer' : 'cursor-default'"
                    @click="item.shares.length > 0 && toggleExpandTx(item.tx.id)"
                  >
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5">
                        <span
                          v-if="item.isRefund"
                          class="shrink-0 rounded bg-teal-500/15 px-1.5 py-0.5 text-[9px] font-bold text-teal-700 dark:text-teal-300"
                        >
                          {{ t('project.refundBadge') }}
                        </span>
                        <span class="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {{ item.title }}
                        </span>
                      </div>
                    </div>
                    <div class="flex shrink-0 items-center gap-1.5">
                      <div class="text-right tabular-nums">
                        <div
                          class="text-xs font-bold"
                          :class="
                            item.isRefund
                              ? 'text-teal-600 dark:text-teal-400'
                              : 'text-slate-900 dark:text-white'
                          "
                        >
                          <MoneyText
                            :amount="item.amountInBase"
                            :currency="baseCurrency"
                          />
                        </div>
                        <div
                          v-if="
                            item.rawTx.currency.trim().toUpperCase() !==
                            baseCurrency.trim().toUpperCase()
                          "
                          class="text-[10px] text-slate-400 dark:text-slate-500"
                        >
                          <MoneyText
                            :amount="item.rawTx.amount"
                            :currency="item.rawTx.currency"
                          />
                        </div>
                      </div>
                      <ChevronDown
                        v-if="item.shares.length > 0"
                        class="h-3 w-3 shrink-0 text-slate-400 transition-transform"
                        :class="
                          expandedTxId === item.tx.id
                            ? 'rotate-180 text-emerald-500'
                            : ''
                        "
                      />
                    </div>
                  </button>

                  <!-- 點擊單筆消費後展開分攤明細 -->
                  <div
                    v-if="expandedTxId === item.tx.id && item.shares.length > 0"
                    class="mt-2 rounded-lg bg-white/90 p-2 dark:bg-[#1C1C1E]/85"
                  >
                    <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      <div
                        v-for="share in item.shares"
                        :key="share.memberId"
                        class="flex items-center justify-between gap-1.5 rounded-lg bg-slate-50 px-2 py-1 text-[11px] dark:bg-[#2C2C2E]"
                        :class="share.isFilteredIn ? '' : 'opacity-45'"
                      >
                        <span class="flex min-w-0 items-center gap-1.5">
                          <MemberAvatar
                            :name="share.name"
                            :color="share.color"
                            :text="share.avatarText"
                            :image="share.image"
                            size="xs"
                          />
                          <span class="truncate font-medium text-slate-700 dark:text-slate-200">
                            {{ share.name }}
                          </span>
                        </span>
                        <span
                          class="shrink-0 tabular-nums font-bold"
                          :class="
                            item.isRefund
                              ? 'text-teal-600 dark:text-teal-400'
                              : 'text-slate-900 dark:text-white'
                          "
                        >
                          <MoneyText :amount="share.amount" :currency="baseCurrency" />
                        </span>
                      </div>
                    </div>
                  </div>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </div>

      <!-- 若存在單一分類退款超過支出造成淨負值沖抵，明確標示計算公式 -->
      <p
        v-if="refundOffsetFormulaText"
        class="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-slate-500 dark:bg-[#2C2C2E] dark:text-slate-400"
      >
        {{ refundOffsetFormulaText }}
      </p>
    </div>
  </section>
</template>
