<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Calendar, Clock, X } from 'lucide-vue-next'
import {
  clampIsoDateYearToFourDigits,
  formatCompactHeaderDate,
  getCurrentTimeHHmm,
  getTodayIso,
  ISO_DATE_MAX,
  ISO_DATE_MIN,
} from '@/core/ledgerHelpers'
import type { Project } from '@/schemas/ledgerSchema'
import EntryModeSelector, { type EntryMode } from '@/components/EntryModeSelector.vue'

interface Props {
  date: string
  time?: string
  showTime?: boolean
  dateExpanded?: boolean
  isEditing?: boolean
  editTitle: string
  entryMode: EntryMode
  allowProjectSwitch?: boolean
  projectId?: string
  projects?: Project[]
}

const props = withDefaults(defineProps<Props>(), {
  time: '',
  showTime: false,
  dateExpanded: false,
  isEditing: false,
  allowProjectSwitch: false,
  projectId: '',
  projects: () => [],
})

const emit = defineEmits<{
  (e: 'update:date', value: string): void
  (e: 'update:time', value: string): void
  (e: 'update:dateExpanded', value: boolean): void
  (e: 'switchEntryMode', mode: EntryMode): void
  (e: 'switchProject', projectId: string): void
  (e: 'close'): void
}>()

const { t } = useI18n()

const headerDateLabel = computed(() =>
  formatCompactHeaderDate(
    props.date,
    getTodayIso(),
    t('project.todayShort'),
    props.showTime ? props.time : undefined,
  ),
)

const isDateBadgeHighlighted = computed(() => {
  if (props.dateExpanded) return true
  if (props.date !== getTodayIso()) return true
  if (props.showTime && Boolean(props.time && props.time !== '00:00')) return true
  return false
})

function handleDateInput(event: Event) {
  const input = event.target as HTMLInputElement
  const normalized = clampIsoDateYearToFourDigits(input.value)
  if (normalized !== input.value) {
    input.value = normalized
  }
  emit('update:date', normalized)
}

function handleTimeInput(event: Event) {
  emit('update:time', (event.target as HTMLInputElement).value)
}

function handleProjectSelect(event: Event) {
  emit('switchProject', (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <!-- Apple 風格頂部 Sheet 標題列（左日期膠囊、中可切換帳務類型／標題、右關閉） -->
  <div
    class="relative z-20 flex shrink-0 items-center justify-between gap-2 border-b border-black/5 bg-white/90 px-4 py-3 backdrop-blur-md dark:border-white/10 dark:bg-[#1C1C1E]/95"
  >
    <button
      type="button"
      :aria-expanded="dateExpanded"
      class="inline-flex max-w-[116px] shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition active:scale-95"
      :class="
        isDateBadgeHighlighted
          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#2C2C2E] dark:text-slate-300'
      "
      @mousedown.prevent
      @click="emit('update:dateExpanded', !dateExpanded)"
    >
      <Calendar class="h-3.5 w-3.5 shrink-0" />
      <span class="truncate tabular-nums">{{ headerDateLabel }}</span>
    </button>

    <h2
      v-if="isEditing"
      class="truncate text-[15px] font-bold text-slate-900 dark:text-white"
    >
      {{ editTitle }}
    </h2>
    <EntryModeSelector
      v-else
      :model-value="entryMode"
      @select="emit('switchEntryMode', $event)"
    />

    <button
      type="button"
      :aria-label="t('settings.close')"
      class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 dark:bg-[#2C2C2E] dark:text-slate-300"
      @mousedown.prevent
      @click.stop="emit('close')"
    >
      <X class="h-4 w-4" />
    </button>
  </div>

  <!-- 展開：日期（與選填時間）選擇列 -->
  <div
    v-if="dateExpanded"
    class="shrink-0 border-b border-black/5 bg-white px-4 py-2.5 dark:border-white/10 dark:bg-[#1C1C1E]"
    :class="showTime ? 'grid grid-cols-1 gap-2 sm:grid-cols-2' : ''"
  >
    <input
      :value="date"
      type="date"
      :min="ISO_DATE_MIN"
      :max="ISO_DATE_MAX"
      class="w-full min-w-0 rounded-xl bg-[#F2F2F7] px-3 py-2 text-xs text-slate-800 dark:bg-[#2C2C2E] dark:text-slate-200"
      @input="handleDateInput"
    />
    <div v-if="showTime" class="flex min-w-0 items-center gap-1.5">
      <input
        :value="time"
        type="time"
        class="min-w-0 flex-1 rounded-xl bg-[#F2F2F7] px-2.5 py-2 text-xs text-slate-800 dark:bg-[#2C2C2E] dark:text-slate-200"
        @input="handleTimeInput"
      />
      <button
        type="button"
        class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
        @click="emit('update:time', getCurrentTimeHHmm())"
      >
        <Clock class="h-3.5 w-3.5 shrink-0" />
        <span>{{ t('daily.useNowTime') }}</span>
      </button>
    </div>
  </div>

  <!-- 首頁快速記一筆時顯示目標專案並支援即時切換 -->
  <div
    v-if="allowProjectSwitch && !isEditing && projects.length > 0"
    class="shrink-0 border-b border-black/5 bg-[#F2F2F7] px-4 py-2.5 dark:border-white/10 dark:bg-[#0D0D0F]"
  >
    <div
      class="flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2 shadow-sm dark:bg-[#1C1C1E]"
    >
      <span class="shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400">
        {{ t('project.targetProjectLabel') }}
      </span>
      <select
        :value="projectId"
        class="min-w-0 max-w-[230px] truncate rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:bg-[#2C2C2E] dark:text-white"
        @change="handleProjectSelect"
      >
        <option
          v-for="p in projects"
          :key="p.id"
          :value="p.id"
        >
          {{ p.name }} ({{ p.baseCurrency }})
        </option>
      </select>
    </div>
  </div>
</template>
