<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, ShieldAlert } from 'lucide-vue-next'
import { useLedgerStore } from '@/stores/ledgerStore'
import { useModalLayer } from '@/composables/useModalLayer'
import MoneyText from '@/components/MoneyText.vue'
import BaseButton from '@/components/ui/BaseButton.vue'

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const isHandling = ref(false)
const guard = computed(() => store.pendingDeletionGuard)
const dialogRef = ref<HTMLElement | null>(null)

useModalLayer(() => Boolean(guard.value), undefined, dialogRef)

const ratioPercent = computed(() => {
  if (!guard.value) return 0
  return Math.round(guard.value.deletionRatio * 100)
})

function resolveCategoryLabel(categoryKey: string): string {
  const found = store.categories.find((c) => c.key === categoryKey)
  if (found?.customLabel) return found.customLabel
  const translated = t(`categories.${categoryKey}`)
  return translated === `categories.${categoryKey}` ? categoryKey : translated
}

async function handleRejectAndProtect() {
  if (isHandling.value || !guard.value) return
  const targetProjectId = guard.value.projectId
  isHandling.value = true
  try {
    const count = await store.rejectPendingRemoteDeletes(targetProjectId)
    emit('toast', t('realtime.guardRejectedToast', { count }))
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isHandling.value = false
  }
}

async function handleApproveDeletes() {
  if (isHandling.value || !guard.value) return
  const targetProjectId = guard.value.projectId
  isHandling.value = true
  try {
    const count = await store.approvePendingRemoteDeletes(targetProjectId)
    emit('toast', t('realtime.guardApprovedToast', { count }))
  } catch {
    emit('toast', t('home.saveFailed'))
  } finally {
    isHandling.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="guard"
      ref="dialogRef"
      role="alertdialog"
      aria-modal="true"
      :aria-label="t('realtime.guardTitle')"
      class="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        class="w-full max-w-md rounded-t-3xl border border-rose-200 bg-[var(--surface-card)] p-5 shadow-2xl dark:border-rose-800/70 sm:rounded-3xl"
      >
        <div class="flex items-start gap-3">
          <span
            class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/80 dark:text-rose-400"
          >
            <ShieldAlert class="h-5 w-5" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-sm font-extrabold text-rose-700 dark:text-rose-300">
                {{ t('realtime.guardTitle') }}
              </h2>
              <span
                v-if="store.pendingDeletionGuardCount > 1"
                class="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-rose-700 dark:bg-rose-950/80 dark:text-rose-300"
              >
                1 / {{ store.pendingDeletionGuardCount }}
              </span>
            </div>
            <p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {{
                t('realtime.guardDesc', {
                  project: guard.projectName,
                  count: guard.newlyDeletedCount,
                  percent: ratioPercent,
                })
              }}
            </p>
          </div>
        </div>

        <!-- 預覽受影響之前 5 筆明細 -->
        <ul
          class="mt-3 max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <li
            v-for="tx in guard.pendingDeletes.slice(0, 5)"
            :key="tx.id"
            class="flex items-center justify-between gap-2 py-1.5"
          >
            <span class="truncate font-medium text-slate-700 dark:text-slate-200">
              {{ tx.date }} · {{ tx.note || resolveCategoryLabel(tx.categoryKey) }}
            </span>
            <span class="shrink-0 font-bold tabular-nums text-rose-600 dark:text-rose-400">
              <MoneyText :amount="tx.amount" :currency="tx.currency" />
            </span>
          </li>
          <li
            v-if="guard.pendingDeletes.length > 5"
            class="py-1 text-center text-[11px] text-slate-400"
          >
            +{{ guard.pendingDeletes.length - 5 }} ...
          </li>
        </ul>

        <div class="mt-4 space-y-2">
          <BaseButton
            variant="primary"
            size="lg"
            block
            :loading="isHandling"
            @click="handleRejectAndProtect"
          >
            <AlertTriangle v-if="!isHandling" class="h-4 w-4 shrink-0" />
            <span>{{ t('realtime.guardRejectButton') }}</span>
          </BaseButton>

          <BaseButton
            variant="danger-soft"
            size="md"
            block
            :loading="isHandling"
            @click="handleApproveDeletes"
          >
            <span>{{ t('realtime.guardApproveButton') }}</span>
          </BaseButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>
