<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ProjectBasicSettingsSection from '@/components/settings/ProjectBasicSettingsSection.vue'
import ProjectDataActionsSection from '@/components/settings/ProjectDataActionsSection.vue'
import ProjectMemberManager from '@/components/settings/ProjectMemberManager.vue'
import SegmentedTabs, {
  type SegmentedTabOption,
} from '@/components/ui/SegmentedTabs.vue'
import { askConfirm } from '@/composables/useConfirm'
import type { Project } from '@/schemas/ledgerSchema'

export type ProjectSettingsSectionTab = 'basic' | 'members' | 'data'

interface Props {
  project: Project
  initialTab?: ProjectSettingsSectionTab
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'basic',
})

const emit = defineEmits<{
  (e: 'projectDeleted'): void
  (e: 'projectArchived'): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()

const activeTab = ref<ProjectSettingsSectionTab>(props.initialTab)

watch(
  () => props.initialTab,
  (nextTab) => {
    activeTab.value = nextTab
  },
)
const basicSectionRef = ref<InstanceType<
  typeof ProjectBasicSettingsSection
> | null>(null)
const isConfirmingDiscard = ref(false)

const settingsTabOptions = computed<
  SegmentedTabOption<ProjectSettingsSectionTab>[]
>(() => [
  { value: 'basic', label: t('project.settingsTabBasic') },
  { value: 'members', label: t('project.settingsTabMembers') },
  { value: 'data', label: t('project.settingsTabData') },
])

async function confirmDiscardIfDirty(
  reason: 'switch_tab' | 'close_modal' = 'close_modal',
): Promise<boolean> {
  if (!basicSectionRef.value?.isDirty) return true
  if (isConfirmingDiscard.value) return false
  isConfirmingDiscard.value = true
  try {
    const confirmed = await askConfirm({
      title: t('project.discardChangesTitle'),
      message:
        reason === 'switch_tab'
          ? t('project.discardSettingsTabMessage')
          : t('project.discardSettingsCloseMessage'),
      confirmText:
        reason === 'switch_tab'
          ? t('project.discardSwitchButton')
          : t('project.discardButton'),
      tone: 'danger',
    })
    if (confirmed) {
      basicSectionRef.value?.discardDraft()
    }
    return confirmed
  } finally {
    isConfirmingDiscard.value = false
  }
}

async function handleSelectTab(nextTab: ProjectSettingsSectionTab) {
  if (nextTab === activeTab.value) return
  if (activeTab.value === 'basic') {
    const ok = await confirmDiscardIfDirty('switch_tab')
    if (!ok) return
  }
  activeTab.value = nextTab
}

defineExpose({
  confirmDiscardIfDirty,
})
</script>

<template>
  <div class="space-y-4">
    <!-- 三大設定分頁：基本與外觀 / 成員管理 / 資料與管理 -->
    <SegmentedTabs
      :model-value="activeTab"
      :options="settingsTabOptions"
      :aria-label="t('project.settingsTabsAria')"
      size="md"
      full-width
      @update:model-value="handleSelectTab"
    />

    <!-- i. 基本與外觀 -->
    <ProjectBasicSettingsSection
      v-if="activeTab === 'basic'"
      ref="basicSectionRef"
      :project="project"
      @toast="emit('toast', $event)"
    />

    <!-- ii. 成員管理 -->
    <ProjectMemberManager
      v-else-if="activeTab === 'members'"
      :project="project"
      @toast="emit('toast', $event)"
    />

    <!-- iii. 資料與管理 -->
    <ProjectDataActionsSection
      v-else
      :project="project"
      @project-archived="emit('projectArchived')"
      @project-deleted="emit('projectDeleted')"
      @toast="emit('toast', $event)"
    />
  </div>
</template>
