<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from 'lucide-vue-next'
import ProjectSettingsTab, {
  type ProjectSettingsSectionTab,
} from '@/components/ProjectSettingsTab.vue'
import { useModalLayer } from '@/composables/useModalLayer'
import type { Project } from '@/schemas/ledgerSchema'

interface Props {
  open: boolean
  project: Project | null
  initialTab?: ProjectSettingsSectionTab
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'basic',
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'projectDeleted'): void
  (e: 'projectArchived'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const dialogRef = ref<HTMLElement | null>(null)
const settingsTabRef = ref<InstanceType<typeof ProjectSettingsTab> | null>(null)

async function requestClose() {
  const canClose =
    (await settingsTabRef.value?.confirmDiscardIfDirty('close_modal')) ?? true
  if (!canClose) return
  emit('close')
}

useModalLayer(
  () => props.open && Boolean(props.project),
  () => {
    void requestClose()
  },
  dialogRef,
)

function handleProjectDeleted() {
  emit('close')
  emit('projectDeleted')
}

function handleProjectArchived() {
  emit('close')
  emit('projectArchived')
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open && project"
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-label="t('project.tabSettings')"
        class="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-4"
        @click.self="requestClose"
      >
        <div
          class="safe-bottom flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-[#F2F2F7] shadow-2xl dark:bg-black sm:max-h-[88dvh] sm:rounded-3xl"
        >
          <!-- 標題列 -->
          <div
            class="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#1C1C1E]"
          >
            <div class="min-w-0">
              <h2 class="truncate text-sm font-bold text-slate-900 dark:text-white">
                {{ t('project.tabSettings') }}
              </h2>
              <p class="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {{ project.name }}
              </p>
            </div>
            <button
              type="button"
              :aria-label="t('settings.close')"
              class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              @click="requestClose"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <!-- 內容捲動區 -->
          <div class="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            <ProjectSettingsTab
              ref="settingsTabRef"
              :project="project"
              :initial-tab="initialTab"
              @project-deleted="handleProjectDeleted"
              @project-archived="handleProjectArchived"
              @toast="emit('toast', $event)"
            />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
