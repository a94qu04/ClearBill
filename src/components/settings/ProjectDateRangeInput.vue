<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, X } from 'lucide-vue-next'

interface Props {
  startDate: string
  endDate: string
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  compact: false,
})

const emit = defineEmits<{
  'update:startDate': [value: string]
  'update:endDate': [value: string]
}>()

const { t } = useI18n()

const hasAnyDate = computed(() =>
  Boolean(props.startDate.trim() || props.endDate.trim()),
)

const isRangeInvalid = computed(() => {
  const s = props.startDate.trim()
  const e = props.endDate.trim()
  return Boolean(s && e && e < s)
})

function handleStartInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('update:startDate', value)
}

function handleEndInput(event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('update:endDate', value)
}

function clearDates() {
  emit('update:startDate', '')
  emit('update:endDate', '')
}
</script>

<template>
  <div class="space-y-1.5">
    <div class="flex items-center justify-between gap-2">
      <label
        class="inline-flex items-center gap-1 font-semibold"
        :class="
          compact
            ? 'text-[11px] text-slate-500'
            : 'text-xs text-slate-600 dark:text-slate-300'
        "
      >
        <CalendarDays class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{{ t('project.dateRangeLabel') }}</span>
      </label>
      <button
        v-if="hasAnyDate"
        type="button"
        class="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-400 transition hover:text-rose-500"
        @click="clearDates"
      >
        <X class="h-3 w-3" />
        <span>{{ t('project.dateRangeClear') }}</span>
      </button>
    </div>

    <div class="grid grid-cols-2 gap-2.5">
      <div>
        <label class="mb-1 block text-[10px] font-medium text-slate-400 dark:text-slate-500">
          {{ t('project.startDateLabel') }}
        </label>
        <input
          :value="startDate"
          type="date"
          :max="endDate || undefined"
          class="w-full rounded-xl border bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:bg-slate-800 dark:text-white"
          :class="
            isRangeInvalid
              ? 'border-rose-400 dark:border-rose-500'
              : 'border-slate-200 dark:border-slate-700'
          "
          @input="handleStartInput"
        />
      </div>
      <div>
        <label class="mb-1 block text-[10px] font-medium text-slate-400 dark:text-slate-500">
          {{ t('project.endDateLabel') }}
        </label>
        <input
          :value="endDate"
          type="date"
          :min="startDate || undefined"
          class="w-full rounded-xl border bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:bg-slate-800 dark:text-white"
          :class="
            isRangeInvalid
              ? 'border-rose-400 dark:border-rose-500'
              : 'border-slate-200 dark:border-slate-700'
          "
          @input="handleEndInput"
        />
      </div>
    </div>

    <p v-if="isRangeInvalid" class="text-[11px] font-medium text-rose-500">
      {{ t('validation.dateRangeInvalid') }}
    </p>
  </div>
</template>
