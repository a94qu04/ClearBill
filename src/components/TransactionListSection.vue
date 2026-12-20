<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronDown,
  CopyPlus,
  ExternalLink,
  Pencil,
  Trash2,
} from 'lucide-vue-next'
import {
  useLedgerStore,
  type EntryTypeColorKey,
  type ManagedCategory,
} from '@/stores/ledgerStore'
import { useTxFilters } from '@/composables/useTxFilters'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import { formatCurrencyAmount } from '@/core/currency'
import { isLightHexColor, isNeutralWhiteTint } from '@/core/theme'
import type { ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import SwipeableTxRow from '@/components/SwipeableTxRow.vue'
import TxFilterBar from '@/components/tx/TxFilterBar.vue'

interface Props {
  context: 'home' | 'project'
  transactions: Transaction[]
  title?: string
  emptyText: string
  projectBaseCurrency?: string
  projectMembers?: ProjectMember[]
  myMemberId?: string
  filterProjects?: Array<{ id: string; name: string }>
  collapsibleLimit?: number
}

const props = withDefaults(defineProps<Props>(), {
  title: undefined,
  projectBaseCurrency: undefined,
  projectMembers: undefined,
  myMemberId: undefined,
  filterProjects: undefined,
  collapsibleLimit: 0,
})

const emit = defineEmits<{
  (e: 'edit', tx: Transaction): void
  (e: 'duplicate', tx: Transaction): void
  (e: 'delete', id: string): void
  (e: 'openProject', projectId: string): void
  (e: 'previewPhotos', payload: { photos: string[]; index: number }): void
  (e: 'toast', message: string): void
}>()

const { t, locale } = useI18n()
const store = useLedgerStore()

const expandedTxId = ref<string | null>(null)

function toggleExpandTx(txId: string) {
  expandedTxId.value = expandedTxId.value === txId ? null : txId
}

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

function getCategoryLabel(key: string): string {
  const found = store.categories.find((c) => c.key === key)
  if (found) return resolveCategoryLabel(found)
  const translated = t(`categories.${key}`)
  if (translated !== `categories.${key}`) return translated
  return key.startsWith('custom_') ? t('categories.cat_other') : key
}

function getCategoryColor(key: string): string {
  return store.categories.find((c) => c.key === key)?.color ?? '#64748b'
}

function getCategoryIcon(key: string): string | undefined {
  return store.categories.find((c) => c.key === key)?.icon
}

function getMemberName(memberId: string, projectId?: string): string {
  const proj = projectId
    ? store.getProjectById(projectId)
    : store.activeProject
  return proj?.members.find((m) => m.id === memberId)?.name ?? memberId
}

function getMemberColor(memberId: string, projectId?: string): string {
  const proj = projectId
    ? store.getProjectById(projectId)
    : store.activeProject
  return proj?.members.find((m) => m.id === memberId)?.avatarColor ?? '#10b981'
}

function getMemberAvatar(memberId: string, projectId?: string): string | undefined {
  const proj = projectId
    ? store.getProjectById(projectId)
    : store.activeProject
  return proj?.members.find((m) => m.id === memberId)?.avatarImage
}

function getMemberAvatarText(memberId: string, projectId?: string): string | undefined {
  const proj = projectId
    ? store.getProjectById(projectId)
    : store.activeProject
  return proj?.members.find((m) => m.id === memberId)?.avatarText
}

function isPoolMember(memberId: string, projectId?: string): boolean {
  const proj = projectId
    ? store.getProjectById(projectId)
    : store.activeProject
  return Boolean(proj?.members.find((m) => m.id === memberId)?.isPool || memberId.startsWith('pool_'))
}

function getLastEditedByName(tx: Transaction): string | undefined {
  if (tx.lastEditedByMemberId) {
    const proj = tx.projectId
      ? store.getProjectById(tx.projectId)
      : store.activeProject
    const memberName = proj?.members
      .find((m) => m.id === tx.lastEditedByMemberId)
      ?.name?.trim()
    if (memberName) return memberName
  }
  return tx.lastEditedBy?.trim() || undefined
}

function getPayerIndicatorMembers(
  tx: Transaction,
): Array<{ memberId: string; name: string; color: string; avatarText?: string; image?: string; isPool: boolean }> {
  if (!tx.splitConfig) return []
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  const payerIds = multi.length > 1 ? multi.map((p) => p.memberId) : [tx.splitConfig.payerId]
  return payerIds.map((memberId) => ({
    memberId,
    name: getMemberName(memberId, tx.projectId),
    color: getMemberColor(memberId, tx.projectId),
    avatarText: getMemberAvatarText(memberId, tx.projectId),
    image: getMemberAvatar(memberId, tx.projectId),
    isPool: isPoolMember(memberId, tx.projectId),
  }))
}

function isPoolDepositTx(tx: Transaction): boolean {
  return store.isPoolCollectionTransaction(tx)
}

function resolveTxEntryType(tx: Transaction): EntryTypeColorKey {
  if (isPoolDepositTx(tx)) return 'pool'
  if (tx.type === 'refund') return 'refund'
  if (tx.type === 'transfer') return 'transfer'
  return 'expense'
}

function isNonExpenseTx(tx: Transaction): boolean {
  return resolveTxEntryType(tx) !== 'expense'
}

function getTxEntryTypeColor(tx: Transaction): string {
  return store.entryTypeColors[resolveTxEntryType(tx)]
}

function getTxCardTintColor(tx: Transaction): string {
  return getTxEntryTypeColor(tx)
}

function getTxEntryRowStyle(tx: Transaction): Record<string, string> {
  const color = getTxCardTintColor(tx)
  const categoryColor = getCategoryColor(tx.categoryKey)
  return {
    '--tx-tint': color,
    '--tx-cat-tint': categoryColor,
  }
}

function isTxTintNeutral(tx: Transaction): boolean {
  return isNeutralWhiteTint(getTxEntryTypeColor(tx))
}

function isTxEntryIconLight(tx: Transaction): boolean {
  return isLightHexColor(getTxEntryTypeColor(tx))
}

function getSplitIndicatorMembers(
  tx: Transaction,
): Array<{ memberId: string; name: string; color: string; avatarText?: string; image?: string; isPool: boolean }> {
  if (!tx.splitConfig) return []
  // 繳公費單筆合併帳目：右側顯示繳交成員小圈圈，一眼看出誰有繳公費
  if (isPoolDepositTx(tx)) {
    return getPayerIndicatorMembers(tx)
  }
  if (tx.type === 'transfer') return []
  const activeShares = tx.splitConfig.shares.filter((s) => s.finalAmount > 0)
  if (activeShares.length === 0) return []
  return activeShares.map((s) => ({
    memberId: s.memberId,
    name: getMemberName(s.memberId, tx.projectId),
    color: getMemberColor(s.memberId, tx.projectId),
    avatarText: getMemberAvatarText(s.memberId, tx.projectId),
    image: getMemberAvatar(s.memberId, tx.projectId),
    isPool: isPoolMember(s.memberId, tx.projectId),
  }))
}

function getSplitIndicatorTooltip(tx: Transaction): string {
  const members = getSplitIndicatorMembers(tx)
  if (members.length === 0) return ''
  return t('project.splitIndicatorTooltip', {
    count: members.length,
    names: members.map((m) => m.name).join('、'),
  })
}

function getPoolDepositPayerLabel(tx: Transaction): string {
  if (!tx.splitConfig) return ''
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (multi.length > 1) {
    return t('project.memberCount', { count: multi.length })
  }
  return getMemberName(tx.splitConfig.payerId, tx.projectId)
}

function getPayerBadgeText(tx: Transaction): string {
  if (!tx.splitConfig) return ''
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (isPoolDepositTx(tx)) {
    const toId = tx.splitConfig.shares[0]?.memberId ?? ''
    const toName = getMemberName(toId, tx.projectId)
    if (multi.length > 1) {
      return `${t('project.memberCount', { count: multi.length })} → ${toName}`
    }
    return `${getMemberName(tx.splitConfig.payerId, tx.projectId)} → ${toName}`
  }
  if (multi.length > 1) {
    return tx.type === 'refund'
      ? t('project.multiReceiverBadge', { count: multi.length })
      : t('project.multiPayerBadge', { count: multi.length })
  }
  return tx.type === 'refund'
    ? t('project.receivedByLabel', {
        name: getMemberName(tx.splitConfig.payerId, tx.projectId),
      })
    : t('project.paidByLabel', {
        name: getMemberName(tx.splitConfig.payerId, tx.projectId),
      })
}

function getTxPayerBreakdown(
  tx: Transaction,
): Array<{ memberId: string; amount: number }> {
  if (!tx.splitConfig) return []
  const multi = (tx.splitConfig.payers ?? []).filter((p) => p.amount > 0)
  if (multi.length > 1) return multi
  return [{ memberId: tx.splitConfig.payerId, amount: tx.amount }]
}

function getTxShareBreakdown(
  tx: Transaction,
): Array<{ memberId: string; finalAmount: number }> {
  if (!tx.splitConfig) return []
  return tx.splitConfig.shares.filter((s) => s.finalAmount > 0)
}

const {
  searchQuery,
  selectedCategoryFilters,
  selectedEntryTypeFilters,
  selectedMemberFilter,
  selectedProjectFilter,
  onlyWithPhotos,
  filterDrawerOpen,
  homeSearchOpen,
  showAll,
  activeFilterChipCount,
  hasActiveFilter,
  orderedFilterMembers,
  filteredTransactions,
  filteredMemberShareSubtotal,
  filteredMemberPaidSubtotal,
  groupedTransactions,
  toggleCategoryFilter,
  toggleEntryTypeFilter,
  resetFilters,
  setMemberFilter,
} = useTxFilters({
  context: () => props.context,
  transactions: () => props.transactions,
  projectBaseCurrency: () => props.projectBaseCurrency,
  projectMembers: () => props.projectMembers,
  myMemberId: () => props.myMemberId,
  collapsibleLimit: () => props.collapsibleLimit,
  locale: () => locale.value,
  getCategoryLabel,
  getMemberName,
  getProjectName: (projectId) => store.getProjectById(projectId)?.name ?? '',
  isPoolCollection: isPoolDepositTx,
  onReset: () => {
    expandedTxId.value = null
  },
})

function fmt(amount: number, currency: string): string {
  return formatCurrencyAmount(amount, currency, locale.value)
}

function formatExpandedExchangeRate(rate: number): string {
  if (!Number.isFinite(rate)) return String(rate)
  return String(Number(rate.toFixed(3)))
}

function toggleSearchOpen() {
  homeSearchOpen.value = !homeSearchOpen.value
}

defineExpose({
  resetFilters,
  setMemberFilter,
  toggleSearchOpen,
  searchOpen: homeSearchOpen,
  hasActiveFilter,
  activeFilterChipCount,
})
</script>

<template>
  <section class="space-y-3">
    <TxFilterBar
      v-model:search-query="searchQuery"
      v-model:home-search-open="homeSearchOpen"
      v-model:filter-drawer-open="filterDrawerOpen"
      v-model:selected-project-filter="selectedProjectFilter"
      v-model:selected-member-filter="selectedMemberFilter"
      v-model:selected-category-filters="selectedCategoryFilters"
      v-model:only-with-photos="onlyWithPhotos"
      :selected-entry-type-filters="selectedEntryTypeFilters"
      :entry-type-colors="store.entryTypeColors"
      :entry-type-icons="store.entryTypeIcons"
      :context="context"
      :title="title"
      :total-count="transactions.length"
      :filtered-count="filteredTransactions.length"
      :active-filter-chip-count="activeFilterChipCount"
      :has-active-filter="hasActiveFilter"
      :filter-projects="filterProjects"
      :ordered-filter-members="orderedFilterMembers"
      :my-member-id="myMemberId"
      :selected-member-name="
        selectedMemberFilter !== 'all' ? getMemberName(selectedMemberFilter) : ''
      "
      :categories="allCategories"
      :project-base-currency="projectBaseCurrency"
      :filtered-member-share-subtotal="filteredMemberShareSubtotal"
      :filtered-member-paid-subtotal="filteredMemberPaidSubtotal"
      @toggle-category-filter="toggleCategoryFilter"
      @toggle-entry-type-filter="toggleEntryTypeFilter"
      @reset-filters="resetFilters"
    />

    <!-- 空狀態 -->
    <div
      v-if="filteredTransactions.length === 0"
      class="rounded-2xl bg-white py-10 text-center text-xs text-slate-400 shadow-sm dark:bg-[#1C1C1E] dark:text-slate-500"
    >
      {{ hasActiveFilter ? t('search.noMatches') : emptyText }}
    </div>

    <!-- 獨立彩色圓角帳目卡片清單（依分類／收支類型著色並保留卡片間距） -->
    <div v-else class="space-y-4">
      <div v-for="group in groupedTransactions" :key="group.date" class="space-y-2">
        <div class="flex items-baseline justify-between px-1.5 text-xs">
          <span class="font-semibold text-slate-500 dark:text-slate-400">
            {{ group.dateLabel }}
          </span>
          <span
            v-if="group.projectNetSubtotal !== null && projectBaseCurrency"
            class="text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500"
          >
            <MoneyText :amount="group.projectNetSubtotal" :currency="projectBaseCurrency" />
          </span>
          <span v-else class="text-[11px] text-slate-400 dark:text-slate-500">
            {{ t('stats.entryCount', { count: group.items.length }) }}
          </span>
        </div>

        <ul class="space-y-1.5">
          <li
            v-for="tx in group.items"
            :key="tx.id"
            class="tx-entry-item overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-[#1C1C1E]"
            :data-tx-neutral="isTxTintNeutral(tx) ? 'true' : 'false'"
            :data-tx-type="resolveTxEntryType(tx)"
            :style="getTxEntryRowStyle(tx)"
          >
            <SwipeableTxRow
              @edit="emit('edit', tx)"
              @delete="emit('delete', tx.id)"
            >
              <!-- 收合狀態極簡交易列（點擊展開詳情；分類／收支配色套用於獨立卡片底色） -->
              <div
                class="tx-entry-card cursor-pointer px-2.5 py-2.5 transition hover:brightness-[0.98] active:brightness-95"
                :data-tx-neutral="isTxTintNeutral(tx) ? 'true' : 'false'"
                :data-tx-type="resolveTxEntryType(tx)"
                :style="getTxEntryRowStyle(tx)"
                @click="toggleExpandTx(tx.id)"
              >
                <div class="flex items-center justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-3">
                    <!-- 全部類別圖示統一置於左側：有收據顯示縮圖，否則顯示非支出專屬圖示或分類圖標 -->
                    <button
                      v-if="tx.receiptImages && tx.receiptImages.length > 0"
                      type="button"
                      class="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-[#2C2C2E]"
                      @click.stop="
                        emit('previewPhotos', {
                          photos: tx.receiptImages,
                          index: 0,
                        })
                      "
                    >
                      <img
                        :src="tx.receiptImages[0]"
                        alt="receipt"
                        class="h-full w-full object-cover"
                      />
                      <span
                        v-if="tx.receiptImages.length > 1"
                        class="absolute bottom-0 right-0 rounded-tl-md bg-black/70 px-1 text-[9px] font-bold text-white"
                      >
                        +{{ tx.receiptImages.length - 1 }}
                      </span>
                    </button>
                    <span
                      v-else-if="isNonExpenseTx(tx)"
                      class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs"
                      :class="
                        isTxEntryIconLight(tx)
                          ? 'text-slate-800 ring-1 ring-slate-300/80'
                          : 'text-white'
                      "
                      :style="{ backgroundColor: getTxEntryTypeColor(tx) }"
                    >
                      <component
                        :is="
                          resolveEntryTypeIconComponent(
                            resolveTxEntryType(tx),
                            store.entryTypeIcons[resolveTxEntryType(tx)],
                          )
                        "
                        class="h-5 w-5"
                      />
                    </span>
                    <CategoryIconBadge
                      v-else
                      :icon="getCategoryIcon(tx.categoryKey)"
                      :category-key="tx.categoryKey"
                      :color="getCategoryColor(tx.categoryKey)"
                      size="lg"
                    />

                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span
                          v-if="tx.type === 'refund'"
                          class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {{ t('project.refundBadge') }}
                        </span>
                        <span
                          v-else-if="isPoolDepositTx(tx)"
                          class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {{ t('pool.badgeLabel') }}
                        </span>
                        <span
                          v-else-if="tx.type === 'transfer'"
                          class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {{ t('home.settlementBadge') }}
                        </span>
                        <span class="tx-entry-title truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                          {{ tx.note || getCategoryLabel(tx.categoryKey) }}
                        </span>
                      </div>

                      <!-- 清爽副標（手機版允許自然折行，確保所屬專案與墊付者名稱完整可讀） -->
                      <div class="tx-entry-sub mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300/90">
                        <button
                          v-if="context === 'home' && tx.projectId && store.getProjectById(tx.projectId)"
                          type="button"
                          class="tx-project-pill inline-block max-w-[100px] shrink-0 truncate rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-semibold leading-tight text-white transition hover:bg-slate-900/85 dark:bg-white/15 dark:text-slate-100 dark:hover:bg-white/25 sm:max-w-[132px]"
                          @click.stop="emit('openProject', tx.projectId)"
                        >
                          {{ store.getProjectById(tx.projectId)?.name }}
                        </button>
                        <span
                          v-if="tx.type === 'transfer' && !isPoolDepositTx(tx) && tx.splitConfig"
                          class="inline-flex min-w-0 max-w-full items-center gap-1"
                        >
                          <MemberAvatar
                            :name="getMemberName(tx.splitConfig.payerId, tx.projectId)"
                            :color="getMemberColor(tx.splitConfig.payerId, tx.projectId)"
                            :text="getMemberAvatarText(tx.splitConfig.payerId, tx.projectId)"
                            :image="getMemberAvatar(tx.splitConfig.payerId, tx.projectId)"
                            :is-pool="isPoolMember(tx.splitConfig.payerId, tx.projectId)"
                            size="micro"
                            ring
                          />
                          <span class="truncate">{{ getMemberName(tx.splitConfig.payerId, tx.projectId) }}</span>
                          <template v-if="getTxShareBreakdown(tx)[0]">
                            <span class="shrink-0">→</span>
                            <MemberAvatar
                              :name="getMemberName(getTxShareBreakdown(tx)[0].memberId, tx.projectId)"
                              :color="getMemberColor(getTxShareBreakdown(tx)[0].memberId, tx.projectId)"
                              :text="getMemberAvatarText(getTxShareBreakdown(tx)[0].memberId, tx.projectId)"
                              :image="getMemberAvatar(getTxShareBreakdown(tx)[0].memberId, tx.projectId)"
                              :is-pool="isPoolMember(getTxShareBreakdown(tx)[0].memberId, tx.projectId)"
                              size="micro"
                              ring
                            />
                            <span class="truncate">{{ getMemberName(getTxShareBreakdown(tx)[0].memberId, tx.projectId) }}</span>
                          </template>
                        </span>
                        <span
                          v-else-if="isPoolDepositTx(tx) && tx.splitConfig"
                          class="inline-flex min-w-0 max-w-full items-center gap-1"
                        >
                          <span class="inline-flex shrink-0 items-center -space-x-1">
                            <MemberAvatar
                              v-for="pm in getPayerIndicatorMembers(tx).slice(0, 3)"
                              :key="pm.memberId"
                              :name="pm.name"
                              :color="pm.color"
                              :text="pm.avatarText"
                              :image="pm.image"
                              :is-pool="pm.isPool"
                              size="micro"
                              ring
                            />
                          </span>
                          <span class="truncate">{{ getPoolDepositPayerLabel(tx) }}</span>
                          <template v-if="tx.splitConfig.shares[0]">
                            <span class="shrink-0">→</span>
                            <MemberAvatar
                              :name="getMemberName(tx.splitConfig.shares[0].memberId, tx.projectId)"
                              :color="getMemberColor(tx.splitConfig.shares[0].memberId, tx.projectId)"
                              :text="getMemberAvatarText(tx.splitConfig.shares[0].memberId, tx.projectId)"
                              :image="getMemberAvatar(tx.splitConfig.shares[0].memberId, tx.projectId)"
                              :is-pool="isPoolMember(tx.splitConfig.shares[0].memberId, tx.projectId)"
                              size="micro"
                              ring
                            />
                            <span class="truncate">{{ getMemberName(tx.splitConfig.shares[0].memberId, tx.projectId) }}</span>
                          </template>
                        </span>
                        <span
                          v-else-if="tx.splitConfig"
                          class="inline-flex min-w-0 max-w-full items-center gap-1"
                        >
                          <span class="inline-flex shrink-0 items-center -space-x-1">
                            <MemberAvatar
                              v-for="pm in getPayerIndicatorMembers(tx).slice(0, 3)"
                              :key="pm.memberId"
                              :name="pm.name"
                              :color="pm.color"
                              :text="pm.avatarText"
                              :image="pm.image"
                              :is-pool="pm.isPool"
                              size="micro"
                              ring
                            />
                          </span>
                          <span class="truncate">{{ getPayerBadgeText(tx) }}</span>
                        </span>
                        <span v-else-if="context !== 'home'">{{ getCategoryLabel(tx.categoryKey) }}</span>
                        <span v-if="tx.time !== '00:00'" class="shrink-0">· {{ tx.time }}</span>
                        <span
                          v-if="
                            context === 'project' &&
                            projectBaseCurrency &&
                            tx.currency !== projectBaseCurrency
                          "
                          class="shrink-0 tabular-nums"
                        >
                          · {{
                            t('project.convertedPreview', {
                              amount: fmt(
                                tx.type === 'refund'
                                  ? -(tx.amount * tx.exchangeRateToBase)
                                  : tx.amount * tx.exchangeRateToBase,
                                projectBaseCurrency,
                              ),
                            })
                          }}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div class="flex shrink-0 items-center gap-2">
                    <div class="flex flex-col items-end">
                      <span
                        class="tx-entry-amount text-[15px] font-bold tabular-nums leading-tight"
                        :class="
                          tx.type === 'refund'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-white'
                        "
                      >
                        <MoneyText
                          :amount="tx.amount"
                          :currency="tx.currency"
                          :prefix="tx.type === 'income' ? '+' : tx.type === 'refund' ? '-' : ''"
                          same-size-currency
                        />
                      </span>
                      <!-- 金額下方精巧分攤成員小圈圈（首頁與專案明細皆顯示） -->
                      <div
                        v-if="getSplitIndicatorMembers(tx).length > 0"
                        :title="getSplitIndicatorTooltip(tx)"
                        class="mt-1 flex items-center justify-end"
                      >
                        <div class="flex items-center -space-x-1">
                          <MemberAvatar
                            v-for="m in getSplitIndicatorMembers(tx).slice(0, 4)"
                            :key="m.memberId"
                            :name="m.name"
                            :color="m.color"
                            :text="m.avatarText"
                            :image="m.image"
                            :is-pool="m.isPool"
                            size="micro"
                            ring
                          />
                          <span
                            v-if="getSplitIndicatorMembers(tx).length > 4"
                            class="inline-flex h-3 min-w-[12px] items-center justify-center rounded-full bg-slate-200 px-1 text-[7px] font-bold text-slate-600 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-[#1C1C1E]"
                          >
                            +{{ getSplitIndicatorMembers(tx).length - 4 }}
                          </span>
                        </div>
                      </div>
                    </div>
                    <ChevronDown
                      class="h-3.5 w-3.5 text-slate-400/80 transition-transform dark:text-slate-400"
                      :class="expandedTxId === tx.id ? 'rotate-180 text-emerald-600 dark:text-emerald-400' : ''"
                    />
                  </div>
                </div>

                <!-- 展開之帳目詳情面板（點擊展開資訊開啟編輯頁面；收據／連結／操作按鈕獨立阻止冒泡） -->
                <div
                  v-if="expandedTxId === tx.id"
                  class="mt-3 cursor-pointer space-y-2.5 rounded-xl bg-[#F2F2F7]/90 p-3 text-xs transition hover:bg-[#E8E8ED] dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C]/90"
                  @click.stop="emit('edit', tx)"
                >
                  <!-- 墊付明細（多人墊付或公費明細展開顯示；公費移除「墊付人」標題） -->
                  <div
                    v-if="
                      isPoolDepositTx(tx)
                        ? getTxPayerBreakdown(tx).length > 0
                        : getTxPayerBreakdown(tx).length > 1
                    "
                    class="space-y-1"
                  >
                    <div
                      v-if="!isPoolDepositTx(tx)"
                      class="text-[10px] font-semibold uppercase tracking-wide text-slate-400"
                    >
                      {{ tx.type === 'refund' ? t('split.receiverLabel') : t('split.payerLabel') }}
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      <span
                        v-for="payer in getTxPayerBreakdown(tx)"
                        :key="payer.memberId"
                        class="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-[#1C1C1E] dark:text-slate-200"
                      >
                        <MemberAvatar
                          :name="getMemberName(payer.memberId, tx.projectId)"
                          :color="getMemberColor(payer.memberId, tx.projectId)"
                          :text="getMemberAvatarText(payer.memberId, tx.projectId)"
                          :image="getMemberAvatar(payer.memberId, tx.projectId)"
                          :is-pool="isPoolMember(payer.memberId, tx.projectId)"
                          size="xs"
                          class="shrink-0"
                        />
                        <span class="min-w-0 truncate">{{ getMemberName(payer.memberId, tx.projectId) }}</span>
                        <span class="shrink-0 tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                          <MoneyText :amount="payer.amount" :currency="tx.currency" same-size-currency />
                        </span>
                      </span>
                    </div>
                  </div>

                  <!-- 分攤明細（一般轉帳與公費明細不顯示分攤／公費成員圓圈） -->
                  <div
                    v-if="
                      !isPoolDepositTx(tx) &&
                      tx.type !== 'transfer' &&
                      getTxShareBreakdown(tx).length > 0
                    "
                  >
                    <div class="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2 sm:grid-cols-3">
                      <div
                        v-for="share in getTxShareBreakdown(tx)"
                        :key="share.memberId"
                        class="flex min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-lg bg-white px-2 py-1 text-[11px] dark:bg-[#1C1C1E]"
                      >
                        <span class="flex min-w-0 items-center gap-1.5">
                          <MemberAvatar
                            :name="getMemberName(share.memberId, tx.projectId)"
                            :color="getMemberColor(share.memberId, tx.projectId)"
                            :text="getMemberAvatarText(share.memberId, tx.projectId)"
                            :image="getMemberAvatar(share.memberId, tx.projectId)"
                            :is-pool="isPoolMember(share.memberId, tx.projectId)"
                            size="xs"
                          />
                          <span class="truncate font-medium text-slate-700 dark:text-slate-200">
                            {{ getMemberName(share.memberId, tx.projectId) }}
                          </span>
                        </span>
                        <span class="shrink-0 tabular-nums font-bold text-slate-900 dark:text-white">
                          <MoneyText :amount="share.finalAmount" :currency="tx.currency" same-size-currency />
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- 跨幣別匯率說明（首頁展開外幣帳目時亦自動帶出所屬專案記帳幣別，匯率四捨五入至小數點後 3 位） -->
                  <div
                    v-if="
                      (projectBaseCurrency || store.getProjectById(tx.projectId)?.baseCurrency) &&
                      tx.currency !==
                        (projectBaseCurrency || store.getProjectById(tx.projectId)?.baseCurrency)
                    "
                    class="text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    {{ t('project.exchangeRateLabel', { from: tx.currency }) }}
                    <strong class="tabular-nums text-slate-700 dark:text-slate-200">{{ formatExpandedExchangeRate(tx.exchangeRateToBase) }}</strong>
                    {{ projectBaseCurrency || store.getProjectById(tx.projectId)?.baseCurrency }}
                  </div>

                  <!-- 全部收據縮圖 -->
                  <div
                    v-if="tx.receiptImages && tx.receiptImages.length > 0"
                    class="flex flex-wrap gap-2 pt-0.5"
                  >
                    <button
                      v-for="(img, imgIdx) in tx.receiptImages"
                      :key="imgIdx"
                      type="button"
                      class="h-14 w-14 overflow-hidden rounded-xl bg-white dark:bg-[#1C1C1E]"
                      @click.stop="
                        emit('previewPhotos', {
                          photos: tx.receiptImages ?? [],
                          index: imgIdx,
                        })
                      "
                    >
                      <img
                        :src="img"
                        alt="receipt"
                        class="h-full w-full object-cover"
                      />
                    </button>
                  </div>

                  <!-- 外部訂單／地圖連結 -->
                  <div
                    v-if="tx.links && tx.links.length > 0"
                    class="flex flex-wrap gap-1.5"
                  >
                    <a
                      v-for="(url, uIdx) in tx.links"
                      :key="uIdx"
                      :href="url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:bg-[#1C1C1E] dark:text-emerald-400"
                      @click.stop
                    >
                      <ExternalLink class="h-3 w-3" />
                      <span class="max-w-[180px] truncate">{{ url }}</span>
                    </a>
                  </div>

                  <!-- 詳情列底部：編輯者標記 ＋ 快捷操作按鈕 -->
                  <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
                    <span
                      v-if="getLastEditedByName(tx)"
                      class="text-[10px] font-medium text-slate-400"
                    >
                      {{ t('project.lastEditedByLabel', { name: getLastEditedByName(tx) }) }}
                    </span>
                    <span v-else />
                    <div class="flex items-center gap-1.5">
                      <button
                        v-if="tx.type !== 'transfer'"
                        type="button"
                        class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:text-emerald-600 dark:bg-[#1C1C1E] dark:text-slate-300"
                        @click.stop="emit('duplicate', tx)"
                      >
                        <CopyPlus class="h-3 w-3" />
                        <span>{{ t('home.duplicateTx') }}</span>
                      </button>
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:text-emerald-600 dark:bg-[#1C1C1E] dark:text-slate-200"
                        @click.stop="emit('edit', tx)"
                      >
                        <Pencil class="h-3 w-3" />
                        <span>{{ t('home.editTx') }}</span>
                      </button>
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-500 transition hover:bg-rose-50 dark:bg-[#1C1C1E] dark:text-rose-400"
                        @click.stop="emit('delete', tx.id)"
                      >
                        <Trash2 class="h-3 w-3" />
                        <span>{{ t('home.deleteTx') }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </SwipeableTxRow>
          </li>
        </ul>
      </div>
    </div>

    <div
      v-if="collapsibleLimit && filteredTransactions.length > collapsibleLimit"
      class="pt-1 text-center"
    >
      <button
        type="button"
        class="tx-show-all-btn text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
        @click="showAll = !showAll"
      >
        {{
          showAll
            ? t('home.showLess')
            : t('home.showAll', { count: filteredTransactions.length })
        }}
      </button>
    </div>
  </section>
</template>
