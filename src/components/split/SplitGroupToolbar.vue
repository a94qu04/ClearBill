<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, X } from 'lucide-vue-next'
import type { ProjectMember, ProjectSplitGroup } from '@/schemas/ledgerSchema'

const props = defineProps<{
  members: ProjectMember[]
  nonPoolCount: number
  selectedMemberIds: string[]
  splitGroups: ProjectSplitGroup[]
}>()

const emit = defineEmits<{
  (e: 'selectAll'): void
  (e: 'selectNone'): void
  (e: 'invert'): void
  (e: 'selectOnlyPayer'): void
  (e: 'applyGroup', group: ProjectSplitGroup): void
  (e: 'saveGroup', payload: { name: string; memberIds: string[] }): void
  (e: 'removeGroup', groupId: string): void
}>()

const { t } = useI18n()

const saveGroupInputOpen = ref(false)
const newGroupName = ref('')
const newGroupInputRef = ref<HTMLInputElement | null>(null)

function toggleSaveGroupInput() {
  saveGroupInputOpen.value = !saveGroupInputOpen.value
  if (saveGroupInputOpen.value) {
    void nextTick(() => {
      newGroupInputRef.value?.focus()
    })
  }
}

function isGroupActive(group: ProjectSplitGroup): boolean {
  const current = new Set(props.selectedMemberIds)
  const validGroupIds = group.memberIds.filter((id) =>
    props.members.some((m) => m.id === id),
  )
  if (validGroupIds.length === 0 || current.size !== validGroupIds.length) {
    return false
  }
  return validGroupIds.every((id) => current.has(id))
}

function confirmSaveCurrentAsGroup() {
  const trimmed = newGroupName.value.trim()
  if (!trimmed || props.selectedMemberIds.length === 0) return
  emit('saveGroup', {
    name: trimmed,
    memberIds: [...props.selectedMemberIds],
  })
  newGroupName.value = ''
  saveGroupInputOpen.value = false
}
</script>

<template>
  <!-- 大團一鍵快選與常用子群組工具列（採自動換行呈現，已存群組與「+ 存群組」於電腦與手機皆完整可見不裁切） -->
  <div class="mb-2.5 space-y-2">
    <div class="flex flex-wrap items-center gap-1.5">
      <span
        class="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-500 dark:bg-slate-800 dark:text-slate-400"
      >
        {{ selectedMemberIds.length }}/{{ nonPoolCount || members.length }}
      </span>
      <button
        type="button"
        class="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        @click="emit('selectAll')"
      >
        {{ t('split.quickSelectAll') }}
      </button>
      <button
        type="button"
        class="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        @click="emit('selectNone')"
      >
        {{ t('split.quickSelectNone') }}
      </button>
      <button
        type="button"
        class="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        @click="emit('invert')"
      >
        {{ t('split.quickSelectInvert') }}
      </button>
      <button
        type="button"
        class="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        @click="emit('selectOnlyPayer')"
      >
        {{ t('split.quickSelectPayerOnly') }}
      </button>

      <!-- 選取至少一位成員即可將目前名單存為常用子群組 -->
      <button
        v-if="selectedMemberIds.length >= 1"
        type="button"
        class="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-dashed border-emerald-400 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
        @click="toggleSaveGroupInput"
      >
        <Plus class="h-3 w-3 shrink-0" />
        <span>{{ t('split.saveAsGroupButton') }}</span>
      </button>
    </div>

    <!-- 已存常用拆帳子群組膠囊列（獨立呈現，存完立即顯眼可見） -->
    <div v-if="splitGroups.length > 0" class="flex flex-wrap items-center gap-1.5">
      <span
        v-for="grp in splitGroups"
        :key="grp.id"
        class="inline-flex shrink-0 items-center overflow-hidden rounded-full border text-[11px] font-semibold transition"
        :class="
          isGroupActive(grp)
            ? 'border-emerald-500 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
            : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300'
        "
      >
        <button
          type="button"
          class="whitespace-nowrap py-0.5 pl-2.5 pr-1"
          @click="emit('applyGroup', grp)"
        >
          {{ grp.name }} ({{ grp.memberIds.length }})
        </button>
        <button
          type="button"
          :aria-label="t('home.deleteTx')"
          class="px-1.5 py-0.5 opacity-70 hover:opacity-100"
          @click.stop="emit('removeGroup', grp.id)"
        >
          <X class="h-2.5 w-2.5" />
        </button>
      </span>
    </div>

    <div
      v-if="saveGroupInputOpen"
      class="flex items-center gap-1.5 rounded-xl bg-slate-50 p-1.5 dark:bg-slate-800/70"
    >
      <input
        ref="newGroupInputRef"
        v-model="newGroupName"
        type="text"
        maxlength="24"
        :placeholder="t('split.groupNamePlaceholder')"
        class="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        @keydown.enter.prevent.stop="confirmSaveCurrentAsGroup"
      />
      <button
        type="button"
        :disabled="!newGroupName.trim() || selectedMemberIds.length === 0"
        class="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40 dark:bg-emerald-500 dark:text-slate-950"
        @click="confirmSaveCurrentAsGroup"
      >
        {{ t('daily.saveButton') }}
      </button>
      <button
        type="button"
        class="shrink-0 rounded-lg p-1 text-slate-400 hover:text-slate-600"
        @click="saveGroupInputOpen = false"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
</template>
