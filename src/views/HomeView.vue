<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CalendarDays,
  Cloud,
  GripVertical,
  LayoutGrid,
  Plus,
  Sparkles,
} from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import type { Transaction } from '@/schemas/ledgerSchema'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import TransactionListSection from '@/components/TransactionListSection.vue'
import {
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
  getProjectCardStyle,
  hasCustomProjectCardBg,
} from '@/views/projectCardHelpers'

defineProps<{
  isTouchDevice: boolean
}>()

const emit = defineEmits<{
  openProject: [projectId: string]
  openCreateProject: []
  openAllProjects: []
  openQuickAdd: []
  demoCreated: []
  editTx: [tx: Transaction]
  duplicateTx: [tx: Transaction]
  deleteTx: [id: string]
  previewPhotos: [payload: { photos: string[]; index: number }]
  toast: [message: string]
}>()

const { t } = useI18n()
const store = useLedgerStore()

// 專案網格拖曳排序狀態（桌機）
const draggingProjectId = ref<string | null>(null)
const dragOverProjectId = ref<string | null>(null)

const homeTxListRef = ref<InstanceType<typeof TransactionListSection> | null>(null)

const homeProjectTransactions = computed(() =>
  store.visibleTransactions.filter((tx) => {
    if (!tx.projectId) return false
    const proj = store.getProjectById(tx.projectId)
    return Boolean(proj && !proj.isArchived)
  }),
)

function onProjectDragStart(projectId: string, event: DragEvent) {
  draggingProjectId.value = projectId
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', projectId)
  }
}

function onProjectDragOver(projectId: string, event: DragEvent) {
  event.preventDefault()
  if (draggingProjectId.value && draggingProjectId.value !== projectId) {
    dragOverProjectId.value = projectId
  }
}

function onProjectDrop(targetId: string, event: DragEvent) {
  event.preventDefault()
  const sourceId =
    draggingProjectId.value || event.dataTransfer?.getData('text/plain') || ''
  if (sourceId && sourceId !== targetId) {
    store.reorderProjects(sourceId, targetId)
  }
  draggingProjectId.value = null
  dragOverProjectId.value = null
}

function onProjectDragEnd() {
  draggingProjectId.value = null
  dragOverProjectId.value = null
}

async function handleCreateDemoProject() {
  try {
    await store.createDemoProject({
      projectName: t('demo.projectName'),
      members: [t('demo.member1'), t('demo.member2'), t('demo.member3')],
      hotelNote: t('demo.hotelNote'),
      dinnerNote: t('demo.dinnerNote'),
      shoppingNote: t('demo.shoppingNote'),
      taxRefundNote: t('demo.taxRefundNote'),
      repaymentNote: t('demo.repaymentNote'),
    })
    emit('demoCreated')
    emit('toast', t('demo.createdToast'))
  } catch {
    emit('toast', t('home.saveFailed'))
  }
}

function resetFilters() {
  homeTxListRef.value?.resetFilters()
}

defineExpose({
  resetFilters,
})
</script>

<template>
  <!-- 極簡首頁（桌機雙欄／平板寬版／手機精簡） -->
  <div class="space-y-5 pb-20 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5 lg:space-y-0">
    <!-- 分帳專案區（依裝置調整排序提示，提供「全部 (N)」開啟上移/下移與拖曳排序） -->
    <section class="space-y-2.5 lg:col-span-5">
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <h2 class="whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-400">
            {{ t('home.myProjects') }}
          </h2>

          <div class="flex shrink-0 items-center gap-2">
            <button
              v-if="
                store.activeProjects.length >= 2 ||
                store.archivedProjects.length > 0
              "
              type="button"
              class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              @click="emit('openAllProjects')"
            >
              <LayoutGrid class="h-3 w-3 shrink-0" />
              <span>{{
                t('home.viewAllProjects', {
                  count: store.allNonDeletedProjects.length,
                })
              }}</span>
            </button>
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              @click="emit('openCreateProject')"
            >
              <Plus class="h-3.5 w-3.5 shrink-0" />
              <span>{{ t('home.addProjectShort') }}</span>
            </button>
          </div>
        </div>
      </div>

      <div v-if="store.activeProjects.length === 0" class="space-y-2.5">
        <button
          type="button"
          class="flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 py-6 text-sm font-semibold text-emerald-600 shadow-sm transition hover:bg-white/80 dark:bg-[#1C1C1E] dark:text-emerald-400"
          @click="emit('openCreateProject')"
        >
          <Plus class="h-4 w-4" />
          <span>{{ t('home.createFirstProject') }}</span>
        </button>

        <button
          type="button"
          class="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500/12 px-4 py-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300"
          @click="handleCreateDemoProject"
        >
          <Sparkles class="h-4 w-4" />
          <span>{{ t('demo.tryButton') }}</span>
        </button>
      </div>

      <div v-else class="grid grid-cols-2 gap-2.5 md:grid-cols-1">
        <div
          v-for="(proj, idx) in store.activeProjects.slice(0, 6)"
          :key="proj.id"
          draggable="true"
          :data-project-id="proj.id"
          class="relative overflow-hidden rounded-2xl px-3 py-3 text-left shadow-sm transition"
          :style="getProjectCardStyle(proj)"
          :class="[
            idx >= 2 ? 'hidden md:block' : 'block',
            hasCustomProjectCardBg(proj)
              ? store.activeProject?.id === proj.id
                ? 'text-white ring-2 ring-emerald-400/70'
                : 'text-white hover:brightness-105'
              : store.activeProject?.id === proj.id
                ? 'bg-white text-slate-900 ring-2 ring-emerald-500/60 dark:bg-[#1C1C1E] dark:text-white'
                : 'bg-white text-slate-800 hover:bg-slate-50/90 dark:bg-[#1C1C1E] dark:text-slate-100 dark:hover:bg-[#2C2C2E]',
            dragOverProjectId === proj.id
              ? 'ring-2 ring-dashed ring-emerald-500'
              : '',
            draggingProjectId === proj.id ? 'opacity-50' : '',
          ]"
          @dragstart="onProjectDragStart(proj.id, $event)"
          @dragover="onProjectDragOver(proj.id, $event)"
          @drop="onProjectDrop(proj.id, $event)"
          @dragend="onProjectDragEnd"
        >
          <!-- 封面照片暗色漸層遮罩，確保白色字體清晰可讀 -->
          <div
            v-if="proj.cardCoverImage"
            class="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-slate-950/35"
          />
          <button
            type="button"
            class="relative z-10 flex w-full min-w-0 flex-col gap-1.5 text-left"
            @click="emit('openProject', proj.id)"
          >
            <div class="flex w-full items-center justify-between gap-1.5">
              <span class="flex min-w-0 items-center gap-1">
                <span
                  class="shrink-0 cursor-grab active:cursor-grabbing"
                  :class="
                    hasCustomProjectCardBg(proj)
                      ? 'text-white/55'
                      : 'text-slate-300 dark:text-slate-600'
                  "
                  :title="t('home.dragProjectHint')"
                >
                  <GripVertical class="h-3.5 w-3.5" />
                </span>
                <Cloud
                  v-if="proj.syncMeta?.mode === 'firestore'"
                  class="h-3 w-3 shrink-0"
                  :class="
                    hasCustomProjectCardBg(proj)
                      ? 'text-emerald-300'
                      : 'text-emerald-600 dark:text-emerald-400'
                  "
                />
                <span class="truncate text-xs font-bold">{{ proj.name }}</span>
              </span>
              <span
                class="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold"
                :class="
                  hasCustomProjectCardBg(proj)
                    ? 'bg-black/35 text-white/90 backdrop-blur-sm'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                "
              >
                {{ proj.baseCurrency }}
              </span>
            </div>
            <div class="flex w-full flex-wrap items-center gap-1.5">
              <div
                class="inline-flex max-w-full items-baseline gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-sm"
                :class="
                  hasCustomProjectCardBg(proj)
                    ? 'bg-black/50'
                    : 'bg-slate-900/75 dark:bg-black/50'
                "
              >
                <span class="shrink-0 font-medium text-white/80">
                  {{ t('project.spentShort') }}
                </span>
                <span class="truncate font-extrabold text-emerald-300">
                  <MoneyText
                    :amount="store.getProjectTotalExpense(proj.id)"
                    :currency="proj.baseCurrency"
                  />
                </span>
              </div>
              <div
                v-if="store.getProjectPoolBalance(proj.id) !== 0"
                class="inline-flex max-w-full items-baseline gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-sm"
                :class="
                  hasCustomProjectCardBg(proj)
                    ? 'bg-black/50'
                    : 'bg-slate-900/75 dark:bg-black/50'
                "
              >
                <span class="shrink-0 font-medium text-white/80">
                  {{ t('pool.poolShort') }}
                </span>
                <span
                  class="truncate font-extrabold"
                  :class="
                    store.getProjectPoolBalance(proj.id) > 0
                      ? 'text-rose-300'
                      : 'text-teal-300'
                  "
                >
                  <MoneyText
                    :amount="Math.abs(store.getProjectPoolBalance(proj.id))"
                    :currency="proj.baseCurrency"
                    :prefix="store.getProjectPoolBalance(proj.id) > 0 ? '-' : ''"
                  />
                </span>
              </div>
            </div>
            <div
              v-if="formatProjectDateRange(proj.startDate, proj.endDate)"
              class="inline-flex items-center gap-1 truncate text-[10px] font-medium tabular-nums"
              :class="
                hasCustomProjectCardBg(proj)
                  ? 'text-white/80'
                  : 'text-slate-400 dark:text-slate-500'
              "
            >
              <CalendarDays class="h-2.5 w-2.5 shrink-0" />
              <span class="truncate">
                {{ formatProjectDateRange(proj.startDate, proj.endDate) }}
              </span>
            </div>
            <div
              class="flex w-full items-center justify-between gap-1.5"
              :title="
                getOrderedHumanMembersForCard(proj)
                  .members.map((m) => m.name)
                  .join('、')
              "
            >
              <div class="flex items-center -space-x-1">
                <MemberAvatar
                  v-for="(m, mIdx) in getOrderedHumanMembersForCard(proj).members.slice(0, 4)"
                  :key="m.id"
                  :name="m.name"
                  :color="m.avatarColor"
                  :text="m.avatarText"
                  :image="m.avatarImage"
                  :size="mIdx === 0 ? 'sm' : 'xxs'"
                  :class="mIdx === 0 ? 'z-10' : ''"
                  ring
                />
                <span
                  v-if="getOrderedHumanMembersForCard(proj).members.length > 4"
                  class="inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-slate-200 px-1 text-[8px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900"
                >
                  +{{ getOrderedHumanMembersForCard(proj).members.length - 4 }}
                </span>
              </div>
              <span
                class="shrink-0 text-[10px] font-medium"
                :class="
                  hasCustomProjectCardBg(proj)
                    ? 'text-white/85'
                    : 'text-slate-400 dark:text-slate-500'
                "
              >
                {{
                  t('project.memberCount', {
                    count: getOrderedHumanMembersForCard(proj).members.length,
                  })
                }}
              </span>
            </div>
          </button>
        </div>

        <!-- 專案小卡旁虛線新增專案框（窄版含此卡最多顯示 2 張） -->
        <button
          type="button"
          class="min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-white/50 px-3 py-3 text-xs font-bold text-slate-500 transition hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-600 dark:border-slate-700 dark:bg-[#1C1C1E]/50 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-400"
          :class="store.activeProjects.length >= 2 ? 'hidden md:flex' : 'flex'"
          @click="emit('openCreateProject')"
        >
          <span>{{ t('home.addProjectCard') }}</span>
        </button>
      </div>
    </section>

    <!-- 首頁近期帳目（支援專案快速篩選、左滑修改／右滑刪除，完成或關閉皆留在首頁） -->
    <TransactionListSection
      ref="homeTxListRef"
      class="lg:col-span-7"
      context="home"
      :title="t('home.recentTransactions')"
      :transactions="homeProjectTransactions"
      :filter-projects="store.activeProjects"
      :empty-text="t('home.noTransactionsYet')"
      :collapsible-limit="8"
      @edit="emit('editTx', $event)"
      @duplicate="emit('duplicateTx', $event)"
      @delete="emit('deleteTx', $event)"
      @open-project="emit('openProject', $event)"
      @preview-photos="emit('previewPhotos', $event)"
      @toast="emit('toast', $event)"
    />

    <!-- 首頁浮動「+」按鈕（自動帶入最後一筆之專案、幣別與分攤明細） -->
    <div
      v-if="store.activeProjects.length > 0"
      class="safe-fab-bottom pointer-events-none fixed inset-x-0 z-40"
    >
      <div class="mx-auto flex max-w-xl justify-end px-4 md:max-w-3xl lg:max-w-5xl">
        <button
          type="button"
          :aria-label="t('project.fabAdd')"
          :title="t('project.fabAdd')"
          class="pointer-events-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl transition hover:scale-105 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('openQuickAdd')"
        >
          <Plus class="h-6 w-6" />
        </button>
      </div>
    </div>
  </div>
</template>
