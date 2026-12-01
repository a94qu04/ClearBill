<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileJson, Trash2 } from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'
import { getTodayIso, sanitizeExportFilename } from '@/core/ledgerHelpers'
import { triggerTextFileDownload } from '@/platform/download'
import type { Project } from '@/schemas/ledgerSchema'

interface Props {
  project: Project
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const projectVisibleTransactions = computed(() =>
  store.visibleTransactions.filter((tx) => tx.projectId === props.project.id),
)

const isDeletingAllTx = ref(false)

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
</script>

<template>
  <!-- 單一專案本地 JSON 備份 ＋ 刪除全部明細 -->
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <!-- 單一專案本地 JSON 備份（報表 Excel 與長截圖統一收斂於「結算」分頁） -->
    <section
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-[#1C1C1E]"
    >
      <div class="min-w-0 flex-1">
        <h3 class="text-xs font-bold text-slate-700 dark:text-slate-200">
          {{ t('export.projectBackupTitle') }}
        </h3>
        <p class="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {{ t('export.projectBackupDesc') }}
        </p>
      </div>
      <button
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        @click="handleExportProjectJson"
      >
        <FileJson class="h-4 w-4 text-sky-600 dark:text-sky-400" />
        <span>{{ t('export.projectJsonButton') }}</span>
      </button>
    </section>

    <!-- 刪除全部明細（保留專案與成員設定，明細移至回收桶可復原） -->
    <section
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/70 bg-white p-4 shadow-sm dark:border-rose-900/40 dark:bg-[#1C1C1E]"
    >
      <div class="min-w-0 flex-1">
        <h3 class="text-xs font-bold text-rose-600 dark:text-rose-400">
          {{ t('project.deleteAllTxTitle') }}
        </h3>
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
      <button
        type="button"
        :disabled="projectVisibleTransactions.length === 0 || isDeletingAllTx"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
        @click="handleDeleteAllTransactions"
      >
        <Trash2 class="h-4 w-4" />
        <span>{{ t('project.deleteAllTxButton') }}</span>
      </button>
    </section>
  </div>
</template>
