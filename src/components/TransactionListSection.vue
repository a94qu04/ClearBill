<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLedgerStore } from '@/stores/ledgerStore'
import { useTxFilters } from '@/composables/useTxFilters'
import { useTxRowPresentation } from '@/composables/useTxRowPresentation'
import type { ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import MoneyText from '@/components/MoneyText.vue'
import TxFilterBar from '@/components/tx/TxFilterBar.vue'
import TxRowCard from '@/components/tx/TxRowCard.vue'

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

const presentation = useTxRowPresentation({
  getCategories: () => store.categories,
  getEntryTypeColors: () => store.entryTypeColors,
  getEntryTypeIcons: () => store.entryTypeIcons,
  getProjectById: (projectId) => store.getProjectById(projectId),
  getActiveProject: () => store.activeProject,
  isPoolCollection: (tx) => store.isPoolCollectionTransaction(tx),
  t: (key, params) => (params ? t(key, params) : t(key)),
})

const {
  searchQuery,
  selectedCategoryFilters,
  selectedEntryTypeFilters,
  selectedMemberFilters,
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
  toggleMemberFilter,
  toggleCategoryFilter,
  toggleEntryTypeFilter,
  resetFilters,
  setMemberFilter,
} = useTxFilters({
  context: () => props.context,
  transactions: () => props.transactions,
  projectBaseCurrency: () => props.projectBaseCurrency,
  projectMembers: () => props.projectMembers,
  categoryKeys: () => presentation.allCategories.value.map((c) => c.key),
  myMemberId: () => props.myMemberId,
  collapsibleLimit: () => props.collapsibleLimit,
  locale: () => locale.value,
  getCategoryLabel: presentation.getCategoryLabel,
  getMemberName: presentation.getMemberName,
  getProjectName: (projectId) => store.getProjectById(projectId)?.name ?? '',
  isPoolCollection: presentation.isPoolDepositTx,
  onReset: () => {
    expandedTxId.value = null
  },
})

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
      v-model:selected-member-filters="selectedMemberFilters"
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
      :selected-member-names="
        selectedMemberFilters.map((id) => presentation.getMemberName(id))
      "
      :categories="presentation.allCategories.value"
      :project-base-currency="projectBaseCurrency"
      :filtered-member-share-subtotal="filteredMemberShareSubtotal"
      :filtered-member-paid-subtotal="filteredMemberPaidSubtotal"
      @toggle-member-filter="toggleMemberFilter"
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
          <TxRowCard
            v-for="tx in group.items"
            :key="tx.id"
            :tx="tx"
            :context="context"
            :expanded="expandedTxId === tx.id"
            :presentation="presentation"
            :project-base-currency="projectBaseCurrency"
            :project-name="
              tx.projectId ? store.getProjectById(tx.projectId)?.name : undefined
            "
            @toggle-expand="toggleExpandTx"
            @edit="emit('edit', $event)"
            @duplicate="emit('duplicate', $event)"
            @delete="emit('delete', $event)"
            @open-project="emit('openProject', $event)"
            @preview-photos="emit('previewPhotos', $event)"
          />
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
