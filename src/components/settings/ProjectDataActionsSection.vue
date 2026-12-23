<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CircleAlert,
  FileJson,
  Trash2,
} from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { getTodayIso, sanitizeExportFilename } from '@/core/ledgerHelpers'
import { triggerTextFileDownload } from '@/platform/download'
import type { Project } from '@/schemas/ledgerSchema'
import BaseButton from '@/components/ui/BaseButton.vue'

interface Props {
  project: Project
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'projectArchived'): void
  (e: 'projectDeleted'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const projectVisibleTransactions = computed(() =>
  store.visibleTransactions.filter((tx) => tx.projectId === props.project.id),
)

const isDeletingAllTx = ref(false)
const isTogglingArchive = ref(false)
const isDeletingProject = ref(false)

type HintKey = 'backup' | 'archive'
const pinnedHint = ref<HintKey | null>(null)
const hoveredHint = ref<HintKey | null>(null)
const backupHintRef = ref<HTMLElement | null>(null)
const archiveHintRef = ref<HTMLElement | null>(null)

function isHintVisible(key: HintKey): boolean {
  return pinnedHint.value === key || hoveredHint.value === key
}

function toggleHint(key: HintKey) {
  pinnedHint.value = pinnedHint.value === key ? null : key
}

function handleDocumentPointerDown(event: MouseEvent) {
  if (!pinnedHint.value) return
  const target = event.target as Node | null
  const activeEl =
    pinnedHint.value === 'backup' ? backupHintRef.value : archiveHintRef.value
  if (activeEl && target && !activeEl.contains(target)) {
    pinnedHint.value = null
  }
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && (pinnedHint.value || hoveredHint.value)) {
    pinnedHint.value = null
    hoveredHint.value = null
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

async function handleDeleteAllTransactions() {
  const txs = projectVisibleTransactions.value
  if (txs.length === 0 || isDeletingAllTx.value) return
  const confirmed = await askConfirm({
    title: t('project.deleteAllTxTitle'),
    message: t('project.deleteAllTxConfirm', {
      name: props.project.name,
      count: txs.length,
    }),
    confirmText: t('project.deleteAllTxButton'),
    tone: 'danger',
  })
  if (!confirmed) return
  isDeletingAllTx.value = true
  try {
    const deletedIds = await store.softDeleteTransactionsBatch(
      txs.map((tx) => tx.id),
    )
    if (deletedIds.length > 0) {
      emit(
        'toast',
        t('project.deleteAllTxSuccessToast', { count: deletedIds.length }),
      )
    }
  } finally {
    isDeletingAllTx.value = false
  }
}

function handleExportProjectJson() {
  const backup = store.exportProjectBackup(props.project.id)
  if (!backup) return
  const safeName = sanitizeExportFilename(props.project.name)
  triggerTextFileDownload(
    JSON.stringify(backup, null, 2),
    `clearbill-${safeName}-${getTodayIso()}.json`,
    'application/json;charset=utf-8',
  )
  emit('toast', t('export.projectJsonExportedToast'))
}

async function handleToggleArchive() {
  if (isTogglingArchive.value) return
  isTogglingArchive.value = true
  try {
    const updated = await store.toggleArchiveProject(props.project.id)
    if (!updated) return
    if (updated.isArchived) {
      emit('toast', t('project.archivedToast', { name: updated.name }))
      emit('projectArchived')
    } else {
      emit('toast', t('project.unarchivedToast', { name: updated.name }))
    }
  } finally {
    isTogglingArchive.value = false
  }
}

async function handleDeleteProject() {
  if (isDeletingProject.value) return
  const confirmed = await askConfirm({
    title: t('project.deleteProject'),
    message: t('project.deleteProjectConfirm', { name: props.project.name }),
    confirmText: t('home.deleteTx'),
    tone: 'danger',
  })
  if (!confirmed) return
  isDeletingProject.value = true
  try {
    await store.softDeleteProject(props.project.id)
    emit('toast', t('project.projectDeletedToast'))
    emit('projectDeleted')
  } finally {
    isDeletingProject.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- 1 & 2. 匯出備份 ＋ 封存專案（並排） -->
    <div class="grid grid-cols-2 gap-3">
      <!-- 匯出備份（匯出 JSON 備份檔） -->
      <section
        class="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--surface-card)] p-3.5 shadow-sm sm:p-4"
      >
        <div class="flex min-w-0 items-center gap-1">
          <h3 class="truncate text-xs font-bold text-slate-700 dark:text-slate-200">
            {{ t('export.projectBackupTitle') }}
          </h3>
          <div
            ref="backupHintRef"
            class="relative inline-flex shrink-0 items-center"
            @mouseenter="hoveredHint = 'backup'"
            @mouseleave="hoveredHint = hoveredHint === 'backup' ? null : hoveredHint"
          >
            <button
              type="button"
              :aria-label="t('export.projectBackupDesc')"
              :aria-expanded="isHintVisible('backup')"
              class="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
              :class="isHintVisible('backup') ? 'text-emerald-600 dark:text-emerald-400' : ''"
              @click.stop="toggleHint('backup')"
              @focus="hoveredHint = 'backup'"
              @blur="hoveredHint = hoveredHint === 'backup' ? null : hoveredHint"
            >
              <CircleAlert class="h-3.5 w-3.5" />
            </button>
            <div
              v-if="isHintVisible('backup')"
              role="tooltip"
              class="absolute left-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-slate-200/90 bg-[var(--surface-card)] px-3 py-2 text-[11px] leading-relaxed text-slate-600 shadow-lg dark:border-white/10 dark:bg-[var(--surface-elevated)] dark:text-slate-200 sm:w-56"
            >
              {{ t('export.projectBackupDesc') }}
            </div>
          </div>
        </div>
        <BaseButton
          variant="secondary"
          size="md"
          class="shrink-0"
          @click="handleExportProjectJson"
        >
          <FileJson class="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <span>{{ t('export.projectJsonButton') }}</span>
        </BaseButton>
      </section>

      <!-- 封存專案 -->
      <section
        class="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--surface-card)] p-3.5 shadow-sm sm:p-4"
      >
        <div class="flex min-w-0 items-center gap-1">
          <h3 class="truncate text-xs font-bold text-slate-700 dark:text-slate-200">
            {{ t('project.lifecycleTitle') }}
          </h3>
          <div
            ref="archiveHintRef"
            class="relative inline-flex shrink-0 items-center"
            @mouseenter="hoveredHint = 'archive'"
            @mouseleave="hoveredHint = hoveredHint === 'archive' ? null : hoveredHint"
          >
            <button
              type="button"
              :aria-label="
                project.isArchived
                  ? t('project.unarchiveDesc')
                  : t('project.archiveDesc')
              "
              :aria-expanded="isHintVisible('archive')"
              class="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
              :class="isHintVisible('archive') ? 'text-emerald-600 dark:text-emerald-400' : ''"
              @click.stop="toggleHint('archive')"
              @focus="hoveredHint = 'archive'"
              @blur="hoveredHint = hoveredHint === 'archive' ? null : hoveredHint"
            >
              <CircleAlert class="h-3.5 w-3.5" />
            </button>
            <div
              v-if="isHintVisible('archive')"
              role="tooltip"
              class="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-slate-200/90 bg-[var(--surface-card)] px-3 py-2 text-[11px] leading-relaxed text-slate-600 shadow-lg dark:border-white/10 dark:bg-[var(--surface-elevated)] dark:text-slate-200 sm:left-0 sm:right-auto sm:w-56"
            >
              {{
                project.isArchived
                  ? t('project.unarchiveDesc')
                  : t('project.archiveDesc')
              }}
            </div>
          </div>
        </div>
        <BaseButton
          variant="secondary"
          size="md"
          :loading="isTogglingArchive"
          class="shrink-0"
          @click="handleToggleArchive"
        >
          <ArchiveRestore
            v-if="!isTogglingArchive && project.isArchived"
            class="h-4 w-4 text-amber-600 dark:text-amber-400"
          />
          <Archive
            v-else-if="!isTogglingArchive"
            class="h-4 w-4 text-amber-600 dark:text-amber-400"
          />
          <span>{{
            project.isArchived
              ? t('project.unarchiveButton')
              : t('project.archiveButton')
          }}</span>
        </BaseButton>
      </section>
    </div>

    <!-- 3. 危險區域（Danger Zone）：刪除全部明細 ＋ 刪除此專案 -->
    <section
      class="overflow-hidden rounded-2xl border border-rose-200/80 bg-[var(--surface-card)] shadow-sm dark:border-rose-900/50"
    >
      <div
        class="flex items-center gap-1.5 border-b border-rose-200/70 bg-rose-50/70 px-4 py-2.5 dark:border-rose-900/40 dark:bg-rose-950/30"
      >
        <AlertTriangle class="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
        <h3 class="text-xs font-bold text-rose-700 dark:text-rose-300">
          {{ t('project.dangerZoneTitle') }}
        </h3>
      </div>

      <div class="divide-y divide-rose-100/80 dark:divide-rose-900/30">
        <!-- 刪除全部明細 -->
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <div class="min-w-0 flex-1">
            <h4 class="text-xs font-bold text-slate-800 dark:text-slate-100">
              {{ t('project.deleteAllTxTitle') }}
            </h4>
            <p class="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {{
                projectVisibleTransactions.length > 0
                  ? t('project.deleteAllTxDesc', {
                      count: projectVisibleTransactions.length,
                    })
                  : t('project.deleteAllTxEmptyDesc')
              }}
            </p>
          </div>
          <BaseButton
            variant="danger-soft"
            size="md"
            :loading="isDeletingAllTx"
            :disabled="projectVisibleTransactions.length === 0"
            class="shrink-0"
            @click="handleDeleteAllTransactions"
          >
            <Trash2 v-if="!isDeletingAllTx" class="h-4 w-4" />
            <span>{{ t('project.deleteAllTxButton') }}</span>
          </BaseButton>
        </div>

        <!-- 刪除此專案 -->
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <div class="min-w-0 flex-1">
            <h4 class="text-xs font-bold text-rose-600 dark:text-rose-400">
              {{ t('project.deleteProject') }}
            </h4>
            <p class="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {{ t('project.deleteProjectDesc') }}
            </p>
          </div>
          <BaseButton
            variant="danger"
            size="md"
            :loading="isDeletingProject"
            class="shrink-0"
            @click="handleDeleteProject"
          >
            <Trash2 v-if="!isDeletingProject" class="h-4 w-4" />
            <span>{{ t('project.deleteProject') }}</span>
          </BaseButton>
        </div>
      </div>
    </section>
  </div>
</template>
