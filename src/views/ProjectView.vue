<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Plus,
  Search,
} from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import { useProjectStickyHeader } from '@/composables/useProjectStickyHeader'
import type { Project, ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import ProjectHeroCard from '@/components/ProjectHeroCard.vue'
import ProjectSettleTab from '@/components/ProjectSettleTab.vue'
import ProjectStatsTab from '@/components/ProjectStatsTab.vue'
import TransactionListSection from '@/components/TransactionListSection.vue'
import FilterChip from '@/components/ui/FilterChip.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'
import { resolveProjectOwnerMemberId } from '@/views/projectCardHelpers'

export type ProjectTab = 'expenses' | 'stats' | 'settle'

const props = withDefaults(
  defineProps<{
    project: Project
    activeTab: ProjectTab
    /** 頂部導覽列即時高度（px），供 IntersectionObserver 精準對齊 */
    headerHeightPx?: number
  }>(),
  {
    headerHeightPx: 53,
  },
)

const emit = defineEmits<{
  'update:activeTab': [tab: ProjectTab]
  heroScrolledOutChange: [scrolledOut: boolean]
  openShare: []
  openSettings: [tab?: 'basic' | 'members' | 'data']
  openPoolCollect: []
  openAddExpense: []
  recordPayment: [
    payload: {
      fromMemberId: string
      toMemberId: string
      amount: number
      currency?: string
    },
  ]
  editTx: [tx: Transaction]
  duplicateTx: [tx: Transaction]
  deleteTx: [id: string]
  deleteTxBatch: [ids: string[]]
  previewPhotos: [payload: { photos: string[]; index: number }]
  toast: [message: string]
}>()

const { t } = useI18n()
const store = useLedgerStore()

const projectTxListRef = ref<InstanceType<typeof TransactionListSection> | null>(null)
const heroCardWrapperRef = ref<HTMLElement | null>(null)
const stickySentinelRef = ref<HTMLElement | null>(null)

const { isHeroScrolledOut, isTabsStuck } = useProjectStickyHeader({
  heroRef: heroCardWrapperRef,
  stickySentinelRef,
  headerHeightPx: toRef(() => props.headerHeightPx),
})

watch(
  isHeroScrolledOut,
  (scrolledOut) => {
    emit('heroScrolledOutChange', scrolledOut)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  emit('heroScrolledOutChange', false)
})

const projectTabOptions = computed<SegmentedTabOption<ProjectTab>[]>(() => [
  { value: 'expenses', label: t('project.tabExpenses') },
  { value: 'settle', label: t('project.tabSettle') },
  { value: 'stats', label: t('project.tabStats') },
])

const activeProjectTotalSpent = computed(() =>
  store.getProjectTotalExpense(props.project.id),
)

const activeProjectMyMemberId = computed<string | undefined>(() => {
  const ownerId = resolveProjectOwnerMemberId(props.project)
  if (!ownerId) return undefined
  const member = props.project.members.find((m) => m.id === ownerId)
  return member?.isPool ? undefined : ownerId
})

/** 當前專案之預設墊付人名單（支援複選多人；向下相容單一 defaultPayerId） */
const activeProjectDefaultPayers = computed<ProjectMember[]>(() => {
  const proj = props.project
  const memberById = new Map(proj.members.map((m) => [m.id, m]))
  if (proj.defaultPayerIds && proj.defaultPayerIds.length > 0) {
    const resolved = proj.defaultPayerIds
      .map((id) => memberById.get(id))
      .filter((m): m is ProjectMember => Boolean(m))
    if (resolved.length > 0) return resolved
  }
  if (proj.defaultPayerId) {
    const single = memberById.get(proj.defaultPayerId)
    if (single) return [single]
  }
  const firstHuman = proj.members.find((m) => !m.isPool) ?? proj.members[0]
  return firstHuman ? [firstHuman] : []
})

/** 當前專案公費袋餘額摘要（常駐顯示於專案頂部主卡，即使尚未收公費或餘額為 0 元亦明確顯示） */
const activeProjectPoolSummary = computed<{
  poolMemberId: string
  netAmount: number
  currency: string
  preferPoolPayer: boolean
}>(() => {
  const proj = props.project
  const baseSettle = store.activeProjectBaseSettleUp
  const poolMember = proj.members.find((m) => m.isPool)
  const poolBal = baseSettle?.balances.find(
    (b) => (poolMember && b.memberId === poolMember.id) || b.memberId.startsWith('pool_'),
  )
  const resolvedId = poolMember?.id || poolBal?.memberId || ''
  const defaultPayers = activeProjectDefaultPayers.value
  const isPoolOnlyDefault =
    Boolean(resolvedId) &&
    defaultPayers.length === 1 &&
    defaultPayers[0].id === resolvedId
  return {
    poolMemberId: resolvedId,
    netAmount: poolBal?.netAmount ?? 0,
    currency: proj.baseCurrency,
    preferPoolPayer: isPoolOnlyDefault,
  }
})

const isTogglingPool = ref(false)

async function handleTogglePreferPoolPayer() {
  if (isTogglingPool.value) return
  isTogglingPool.value = true
  try {
    const res = await store.togglePreferPoolPayer(
      props.project.id,
      t('pool.defaultName'),
    )
    if (!res) return
    emit(
      'toast',
      res.enabled
        ? t('pool.preferPayEnabledToast')
        : t('pool.preferPayDisabledToast'),
    )
  } finally {
    isTogglingPool.value = false
  }
}

function handleInspectMemberInExpenses(memberId: string) {
  emit('update:activeTab', 'expenses')
  void nextTick(() => {
    projectTxListRef.value?.setMemberFilter(memberId)
  })
}

function resetFilters() {
  projectTxListRef.value?.resetFilters()
}

defineExpose({
  resetFilters,
})
</script>

<template>
  <!-- 分帳專案工作區 -->
  <div class="pb-20">
    <!-- 專案頂部大卡片：自然隨文件流捲出畫面 -->
    <div ref="heroCardWrapperRef" class="mb-2">
      <ProjectHeroCard
        :project="project"
        :total-expense="activeProjectTotalSpent"
        :pool-balance="activeProjectPoolSummary.netAmount"
        :prefer-pool-payer="activeProjectPoolSummary.preferPoolPayer"
        :default-payers="activeProjectDefaultPayers"
        @open-share="emit('openShare')"
        @open-settings="emit('openSettings', $event)"
        @open-pool-collect="emit('openPoolCollect')"
        @toggle-prefer-pool-payer="handleTogglePreferPoolPayer"
      />
    </div>

    <!-- 分頁列吸附偵測 sentinel（1px 高度，不影響佈局） -->
    <div
      ref="stickySentinelRef"
      aria-hidden="true"
      class="pointer-events-none h-px w-full"
    />

    <!-- 分頁列：往下捲動時置頂吸附在導覽列正下方（僅保留明細／結算／統計分頁） -->
    <div
      data-testid="project-sticky-tabs"
      :data-stuck="isTabsStuck ? 'true' : 'false'"
      class="project-sticky-tabs sticky-bleed-x sticky z-20 mb-2 border-b border-transparent py-2 transition-[background-color,border-color,box-shadow] duration-150"
      :style="{
        top: 'var(--app-header-height, calc(3.25rem + env(safe-area-inset-top, 0px)))',
      }"
    >
      <SegmentedTabs
        :model-value="activeTab"
        :options="projectTabOptions"
        class="w-full"
        @update:model-value="emit('update:activeTab', $event)"
      />
    </div>

    <!-- 明細搜尋按鈕：維持正常文件流，不隨分頁列置頂吸附 -->
    <div
      v-if="activeTab === 'expenses' && store.activeProjectEntriesWithPool.length > 0"
      class="mb-2 flex items-center justify-end"
    >
      <FilterChip
        :selected="Boolean(projectTxListRef?.searchOpen || projectTxListRef?.hasActiveFilter)"
        tone="accent"
        size="sm"
        :count="projectTxListRef?.activeFilterChipCount"
        @click="projectTxListRef?.toggleSearchOpen()"
      >
        <Search class="h-3.5 w-3.5" />
        <span>{{ t('search.searchToggleShort') }}</span>
      </FilterChip>
    </div>

    <!-- 分頁 A：專案明細（含消費、退款與統一收斂之繳公費帳目） -->
    <TransactionListSection
      v-if="activeTab === 'expenses'"
      ref="projectTxListRef"
      context="project"
      :transactions="store.activeProjectEntriesWithPool"
      :empty-text="t('project.noProjectTransactions')"
      :project-base-currency="project.baseCurrency"
      :project-members="project.members"
      :my-member-id="activeProjectMyMemberId"
      @edit="emit('editTx', $event)"
      @duplicate="emit('duplicateTx', $event)"
      @delete="emit('deleteTx', $event)"
      @preview-photos="emit('previewPhotos', $event)"
      @toast="emit('toast', $event)"
    />

    <!-- 分頁 B：統計（消費結構圓餅圖、成員圓圈篩選與分類佔比明細） -->
    <ProjectStatsTab
      v-else-if="activeTab === 'stats' && store.activeProjectSettleUp"
      :project="project"
      :settle-up="store.activeProjectSettleUp"
      :base-settle-up="store.activeProjectBaseSettleUp"
      :expenses="store.activeProjectEffectiveExpenses"
      :raw-expenses="store.activeProjectExpenses"
      :settlements="store.activeProjectSettlements"
      @toast="emit('toast', $event)"
    />

    <!-- 分頁 C：結算、待轉帳方案、各成員餘額、結算匯率切換與一鍵分享 -->
    <ProjectSettleTab
      v-else-if="activeTab === 'settle' && store.activeProjectSettleUp"
      :project="project"
      :settle-up="store.activeProjectSettleUp"
      :base-settle-up="store.activeProjectBaseSettleUp"
      :expenses="store.activeProjectEffectiveExpenses"
      :raw-expenses="store.activeProjectExpenses"
      :settlements="store.activeProjectSettlements"
      :my-member-id="activeProjectMyMemberId"
      @record-payment="emit('recordPayment', $event)"
      @open-pool-collect="emit('openPoolCollect')"
      @edit-settlement="emit('editTx', $event)"
      @edit-expense="emit('editTx', $event)"
      @inspect-member="handleInspectMemberInExpenses"
      @delete-settlement="emit('deleteTx', $event)"
      @delete-settlements-batch="emit('deleteTxBatch', $event)"
      @toast="emit('toast', $event)"
    />

    <!-- 浮動「+」按鈕（於明細與結算分頁顯示，與首頁樣式一致） -->
    <div
      v-if="activeTab === 'expenses' || activeTab === 'settle'"
      class="safe-fab-bottom pointer-events-none fixed inset-x-0 z-40"
    >
      <div class="safe-x mx-auto flex max-w-xl justify-end md:max-w-3xl lg:max-w-5xl">
        <button
          type="button"
          :aria-label="t('project.fabAdd')"
          :title="t('project.fabAdd')"
          class="app-fab pointer-events-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl transition hover:scale-105 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('openAddExpense')"
        >
          <Plus class="h-6 w-6" />
        </button>
      </div>
    </div>
  </div>
</template>
