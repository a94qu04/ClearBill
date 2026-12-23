<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronUp, Wallet } from 'lucide-vue-next'
import type { ProjectMember } from '@/schemas/ledgerSchema'
import MemberAvatar from '@/components/MemberAvatar.vue'
import BaseButton from '@/components/ui/BaseButton.vue'

interface Props {
  members: ProjectMember[]
  selectedIds: string[]
  label?: string
  totalCount?: number
  showHeader?: boolean
  tone?: 'emerald' | 'teal'
  collapsible?: boolean
  prioritizeSelected?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  label: '',
  totalCount: undefined,
  showHeader: true,
  tone: 'emerald',
  collapsible: false,
  prioritizeSelected: false,
})

const emit = defineEmits<{
  (e: 'toggle', memberId: string): void
  (e: 'selectAll'): void
  (e: 'selectNone'): void
}>()

const { t } = useI18n()

const isCollapsed = ref(false)

const selectedSet = computed(() => new Set(props.selectedIds))

const orderedMembers = computed(() => {
  if (!props.prioritizeSelected) return props.members
  const selected: ProjectMember[] = []
  const unselected: ProjectMember[] = []
  for (const member of props.members) {
    if (selectedSet.value.has(member.id)) {
      selected.push(member)
    } else {
      unselected.push(member)
    }
  }
  return [...selected, ...unselected]
})

const displayTotal = computed(
  () => props.totalCount ?? props.members.length,
)

const isAllSelected = computed(
  () => displayTotal.value > 0 && props.selectedIds.length >= displayTotal.value,
)

function handleToggleSelectAll() {
  if (isAllSelected.value) {
    emit('selectNone')
  } else {
    emit('selectAll')
  }
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-if="showHeader"
      class="flex items-center justify-between gap-2"
    >
      <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {{ label }} ({{ selectedIds.length }}/{{ displayTotal }})
      </span>
      <BaseButton
        variant="secondary"
        size="sm"
        class="shrink-0 whitespace-nowrap"
        @click="handleToggleSelectAll"
      >
        {{
          isAllSelected
            ? t('split.quickSelectNone')
            : t('split.quickSelectAll')
        }}
      </BaseButton>
    </div>

    <div class="flex items-start gap-1.5">
      <div
        class="min-w-0 flex-1 gap-1.5"
        :class="
          collapsible && isCollapsed
            ? 'no-scrollbar flex flex-nowrap items-center overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x py-0.5'
            : 'flex flex-wrap'
        "
      >
        <button
          v-for="m in orderedMembers"
          :key="m.id"
          type="button"
          :aria-pressed="selectedSet.has(m.id)"
          class="touch-hit-expand inline-flex min-h-[32px] max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2"
          :class="[
            tone === 'teal'
              ? 'focus-visible:ring-teal-500/60'
              : 'focus-visible:ring-emerald-500/60',
            selectedSet.has(m.id)
              ? tone === 'teal'
                ? 'bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950'
                : 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]',
          ]"
          @click="emit('toggle', m.id)"
        >
          <span
            v-if="m.isPool"
            class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white ring-1 ring-white/40"
          >
            <Wallet class="h-3 w-3" />
          </span>
          <MemberAvatar
            v-else
            :name="m.name"
            :color="m.avatarColor"
            :text="m.avatarText"
            :image="m.avatarImage"
            size="xxs"
            class="shrink-0"
            ring
          />
          <span class="min-w-0 truncate">{{ m.name }}</span>
        </button>
      </div>

      <button
        v-if="collapsible"
        type="button"
        :aria-expanded="!isCollapsed"
        :aria-label="
          isCollapsed ? t('split.expandMembers') : t('split.collapseMembers')
        "
        :title="
          isCollapsed ? t('split.expandMembers') : t('split.collapseMembers')
        "
        class="touch-hit-expand inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        @click="isCollapsed = !isCollapsed"
      >
        <span>{{
          isCollapsed ? t('split.expandMembers') : t('split.collapseMembers')
        }}</span>
        <ChevronDown v-if="isCollapsed" class="h-3.5 w-3.5 shrink-0" />
        <ChevronUp v-else class="h-3.5 w-3.5 shrink-0" />
      </button>
    </div>
  </div>
</template>
