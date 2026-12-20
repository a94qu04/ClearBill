<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  LayoutGrid,
  Plus,
  Sparkles,
} from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import {
  DEFAULT_HOME_PROJECT_CARD_LAYOUT,
  getHomeProjectCardLayoutMeta,
  sliceVisibleHomeProjects,
  type HomeProjectCardLayout,
} from '@/core/projectCardLayout'
import type { Transaction } from '@/schemas/ledgerSchema'
import ProjectCard from '@/components/ProjectCard.vue'
import TransactionListSection from '@/components/TransactionListSection.vue'

const props = withDefaults(
  defineProps<{
    isTouchDevice: boolean
    cardLayout?: HomeProjectCardLayout
  }>(),
  {
    cardLayout: DEFAULT_HOME_PROJECT_CARD_LAYOUT,
  },
)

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

const cardLayoutMeta = computed(() =>
  getHomeProjectCardLayoutMeta(props.cardLayout),
)

const homeProjectsSlice = computed(() =>
  sliceVisibleHomeProjects(store.activeProjects, props.cardLayout),
)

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

      <div
        v-else
        class="grid gap-2.5"
        :class="cardLayoutMeta.columns === 2 ? 'grid-cols-2' : 'grid-cols-1'"
      >
        <div
          v-for="proj in homeProjectsSlice.visibleProjects"
          :key="proj.id"
          draggable="true"
          :data-project-id="proj.id"
          class="flex rounded-2xl transition"
          :class="[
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
          <ProjectCard
            :project="proj"
            :total-expense="store.getProjectTotalExpense(proj.id)"
            :pool-balance="store.getProjectPoolBalance(proj.id)"
            :is-active="store.activeProject?.id === proj.id"
            :show-drag-handle="!isTouchDevice"
            @click="emit('openProject', proj.id)"
          />
        </div>

        <!-- 專案小卡旁虛線新增專案框（依顯示模式上限決定是否顯示） -->
        <button
          v-if="homeProjectsSlice.showAddCard"
          type="button"
          class="home-add-project-card flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-white/50 px-3 py-3 text-xs font-bold text-slate-500 transition hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-600 dark:border-slate-700 dark:bg-[#1C1C1E]/50 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-400"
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
          class="app-fab pointer-events-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl transition hover:scale-105 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
          @click="emit('openQuickAdd')"
        >
          <Plus class="h-6 w-6" />
        </button>
      </div>
    </div>
  </div>
</template>
