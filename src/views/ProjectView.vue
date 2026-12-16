<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  CalendarDays,
  Check,
  ChevronDown,
  CloudOff,
  MoreHorizontal,
  Plus,
  Search,
  Users,
  Wallet,
} from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Project, ProjectMember, Transaction } from '@/schemas/ledgerSchema'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import ProjectSettleTab from '@/components/ProjectSettleTab.vue'
import TransactionListSection from '@/components/TransactionListSection.vue'
import {
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
  getProjectCardStyle,
  resolveProjectOwnerMemberId,
} from '@/views/projectCardHelpers'

export type ProjectTab = 'expenses' | 'settle'

const props = defineProps<{
  project: Project
  activeTab: ProjectTab
}>()

const emit = defineEmits<{
  'update:activeTab': [tab: ProjectTab]
  openShare: []
  openSettings: []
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

const activeProjectTotalSpent = computed(() =>
  store.getProjectTotalExpense(props.project.id),
)

const activeProjectMyMemberId = computed<string | undefined>(() => {
  const ownerId = resolveProjectOwnerMemberId(props.project)
  if (!ownerId) return undefined
  const member = props.project.members.find((m) => m.id === ownerId)
  return member?.isPool ? undefined : ownerId
})

/** 專案頂部主卡成員列（專案所有人固定置於第一位並放大顯示） */
const orderedCardMembers = computed(() =>
  getOrderedHumanMembersForCard(props.project).members,
)

/** 專案時間區段顯示文字 */
const projectDateRangeLabel = computed(() =>
  formatProjectDateRange(props.project.startDate, props.project.endDate),
)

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

async function handleTogglePreferPoolPayer() {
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
  <div class="space-y-4 pb-20">
    <section
      class="relative space-y-2 overflow-hidden rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-sm dark:bg-[#1C1C1E] sm:rounded-3xl sm:px-5 sm:py-3.5"
      :style="getProjectCardStyle(project)"
    >
      <div
        v-if="project.cardCoverImage"
        class="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/55 to-slate-950/45"
      />
      <!-- 第 1 行：累計支出與專案期間（靠左）＋ 已封存徽章與同步狀態膠囊按鈕（靠右上） -->
      <div class="relative z-10 flex items-start justify-between gap-2.5">
        <div class="min-w-0 space-y-0.5">
          <div class="flex flex-wrap items-baseline gap-1.5">
            <span class="text-[11px] text-slate-300">{{ t('project.totalSpent') }}</span>
            <span class="text-lg font-extrabold tabular-nums text-emerald-400 sm:text-xl">
              <MoneyText
                :amount="activeProjectTotalSpent"
                :currency="project.baseCurrency"
              />
            </span>
          </div>
          <div
            v-if="projectDateRangeLabel"
            class="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-slate-300/90"
          >
            <CalendarDays class="h-3 w-3 shrink-0 text-emerald-400/90" />
            <span>{{ projectDateRangeLabel }}</span>
          </div>
        </div>

        <div class="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <span
            v-if="project.isArchived"
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300"
          >
            <Archive class="h-3 w-3" />
            <span>{{ t('project.archivedBadge') }}</span>
          </span>

          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition"
            :class="
              project.syncMeta?.mode === 'firestore'
                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            "
            @click="emit('openShare')"
          >
            <template v-if="project.syncMeta?.mode === 'firestore'">
              <CloudOff
                v-if="store.syncStatusByProject[project.id] === 'offline'"
                class="h-3 w-3 text-amber-300"
              />
              <span
                v-else
                class="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
              />
              <span>
                {{
                  (store.outboxCountByProject[project.id] ?? 0) > 0
                    ? t('realtime.entryOfflineBadge', {
                        count: store.outboxCountByProject[project.id],
                      })
                    : t('realtime.entrySyncedBadge')
                }}
              </span>
            </template>
            <template v-else>
              <Users class="h-3 w-3 text-emerald-400" />
              <span>{{ t('realtime.entryInviteButton') }}</span>
            </template>
          </button>
        </div>
      </div>

      <!-- 第 2 行：成員圓圈列（專案所有人放第一位放大）＋ 公費餘額與優先墊付（靠右）＋ 右下角成員與設定（⋯） -->
      <div class="relative z-10 flex items-end justify-between gap-2 border-t border-white/10 pt-2">
        <div class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
          <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              :title="orderedCardMembers.map((m) => m.name).join('、')"
              class="inline-flex items-center gap-1.5 rounded-full text-[11px] font-medium text-emerald-400 transition hover:opacity-90"
              @click="emit('openSettings')"
            >
              <span class="inline-flex items-center -space-x-1">
                <MemberAvatar
                  v-for="(m, mIdx) in orderedCardMembers.slice(0, 6)"
                  :key="m.id"
                  :name="m.name"
                  :color="m.avatarColor"
                  :text="m.avatarText"
                  :image="m.avatarImage"
                  :size="mIdx === 0 ? 'sm' : 'xs'"
                  :class="mIdx === 0 ? 'z-10' : ''"
                  ring
                />
                <span
                  v-if="orderedCardMembers.length > 6"
                  class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-700 px-1 text-[9px] font-bold text-slate-100 ring-1 ring-slate-900"
                >
                  +{{ orderedCardMembers.length - 6 }}
                </span>
              </span>
              <span>
                {{ t('project.memberCount', { count: orderedCardMembers.length }) }}
              </span>
            </button>
          </div>

        <!-- 拆分後的兩個獨立輕量化膠囊：公費餘額狀態標籤 ＋ 優先墊付可切換設定按鈕 -->
        <div class="ml-auto flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold transition hover:brightness-110 active:scale-95"
            :class="
              activeProjectPoolSummary.netAmount > 0
                ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/35'
                : activeProjectPoolSummary.netAmount < 0
                  ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/30'
                  : 'bg-white/10 text-slate-200 ring-1 ring-white/15'
            "
            @click="emit('openPoolCollect')"
          >
            <Wallet class="h-3 w-3 shrink-0" />
            <span>{{ t('pool.balanceShort') }}</span>
            <span class="font-bold tabular-nums">
              <MoneyText
                :amount="Math.abs(activeProjectPoolSummary.netAmount)"
                :currency="activeProjectPoolSummary.currency"
                :prefix="activeProjectPoolSummary.netAmount > 0 ? '-' : ''"
              />
            </span>
          </button>

          <button
            type="button"
            :aria-pressed="activeProjectPoolSummary.preferPoolPayer"
            :title="activeProjectDefaultPayers.map((m) => m.name).join('、')"
            class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold transition active:scale-95"
            :class="
              activeProjectPoolSummary.preferPoolPayer
                ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50 hover:bg-emerald-500/35'
                : 'bg-white/12 text-slate-200 ring-1 ring-white/20 hover:bg-white/20'
            "
            @click="handleTogglePreferPoolPayer"
          >
            <Check
              v-if="activeProjectPoolSummary.preferPoolPayer"
              class="h-3 w-3 shrink-0 text-emerald-300"
            />
            <span
              v-else-if="activeProjectDefaultPayers.length > 0"
              class="inline-flex shrink-0 items-center -space-x-1"
            >
              <template
                v-for="payer in activeProjectDefaultPayers.slice(0, 3)"
                :key="payer.id"
              >
                <span
                  v-if="payer.isPool"
                  class="inline-flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white ring-1 ring-slate-900"
                >
                  <Wallet class="h-2.5 w-2.5" />
                </span>
                <MemberAvatar
                  v-else
                  :name="payer.name"
                  :color="payer.avatarColor"
                  :text="payer.avatarText"
                  :image="payer.avatarImage"
                  size="xxs"
                  ring
                />
              </template>
              <span
                v-if="activeProjectDefaultPayers.length > 3"
                class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-700 px-1 text-[9px] font-bold text-slate-100 ring-1 ring-slate-900"
              >
                +{{ activeProjectDefaultPayers.length - 3 }}
              </span>
            </span>
            <span>
              {{
                activeProjectPoolSummary.preferPoolPayer
                  ? t('pool.preferPayActive')
                  : t('pool.preferPayInactive')
              }}
            </span>
            <ChevronDown
              v-if="!activeProjectPoolSummary.preferPoolPayer"
              class="h-3 w-3 shrink-0 opacity-75"
            />
          </button>
        </div>
        </div>

        <!-- 小卡右下角「⋯」：另開成員與設定視窗 -->
        <button
          type="button"
          :aria-label="t('project.tabSettings')"
          :title="t('project.tabSettings')"
          class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-200 transition hover:bg-white/20 active:scale-95"
          @click="emit('openSettings')"
        >
          <MoreHorizontal class="h-4 w-4" />
        </button>
      </div>
    </section>

    <div class="flex items-center gap-2">
      <nav
        class="grid flex-1 grid-cols-2 rounded-xl bg-black/[0.06] p-1 text-xs font-semibold dark:bg-[#1C1C1E]"
      >
        <button
          v-for="tab in (['expenses', 'settle'] as const)"
          :key="tab"
          type="button"
          class="rounded-lg py-2 transition"
          :class="
            activeTab === tab
              ? 'bg-white text-slate-900 shadow-sm dark:bg-[#2C2C2E] dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          "
          @click="emit('update:activeTab', tab)"
        >
          {{ tab === 'expenses' ? t('project.tabExpenses') : t('project.tabSettle') }}
        </button>
      </nav>

      <button
        v-if="activeTab === 'expenses' && store.activeProjectEntriesWithPool.length > 0"
        type="button"
        class="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium transition"
        :class="
          projectTxListRef?.searchOpen || projectTxListRef?.hasActiveFilter
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            : 'text-slate-500 hover:bg-black/5 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10'
        "
        @click="projectTxListRef?.toggleSearchOpen()"
      >
        <Search class="h-3.5 w-3.5" />
        <span>{{ t('search.searchToggleShort') }}</span>
        <span
          v-if="(projectTxListRef?.activeFilterChipCount ?? 0) > 0"
          class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950"
        >
          {{ projectTxListRef?.activeFilterChipCount }}
        </span>
      </button>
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

    <!-- 分頁 B：結算、圓餅圖統計、結算匯率切換與一鍵分享 -->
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

    <!-- 浮動「+」按鈕（僅於明細分頁顯示，避免在結算分頁遮擋右側「轉帳」按鈕） -->
    <div
      v-if="activeTab === 'expenses'"
      class="safe-fab-bottom pointer-events-none fixed inset-x-0 z-40"
    >
      <div class="mx-auto flex max-w-xl justify-end px-4 md:max-w-3xl lg:max-w-5xl">
        <button
          type="button"
          :aria-label="t('project.fabAdd')"
          :title="t('project.fabAdd')"
          class="pointer-events-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl transition hover:scale-105 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('openAddExpense')"
        >
          <Plus class="h-6 w-6" />
        </button>
      </div>
    </div>
  </div>
</template>
