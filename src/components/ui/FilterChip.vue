<script setup lang="ts">
import { computed } from 'vue'

export type ChipTone = 'primary' | 'neutral' | 'accent'
export type ChipSize = 'sm' | 'md'

export interface FilterChipProps {
  selected?: boolean
  tone?: ChipTone
  size?: ChipSize
  disabled?: boolean
  count?: number
}

const props = withDefaults(defineProps<FilterChipProps>(), {
  selected: false,
  tone: 'primary',
  size: 'sm',
  disabled: false,
  count: undefined,
})

const stateClasses = computed(() => {
  if (!props.selected) {
    return 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
  }

  switch (props.tone) {
    case 'neutral':
      return 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
    case 'accent':
      return 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:bg-emerald-500/20 dark:text-emerald-300'
    case 'primary':
    default:
      return 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400'
  }
})

const sizeClasses = computed(() =>
  props.size === 'md'
    ? 'min-h-[40px] px-3.5 py-2 text-sm font-semibold gap-1.5'
    : 'min-h-[32px] px-3 py-1 text-xs font-semibold gap-1.5 touch-hit-expand',
)

const badgeClasses = computed(() => {
  if (!props.selected) {
    return 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
  }
  if (props.tone === 'accent') {
    return 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
  }
  return 'bg-white/25 text-current dark:bg-slate-950/20'
})
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :aria-pressed="selected"
    class="inline-flex shrink-0 select-none items-center justify-center rounded-full transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 dark:focus-visible:ring-offset-[#1C1C1E]"
    :class="[stateClasses, sizeClasses]"
  >
    <slot />
    <span
      v-if="typeof count === 'number' && count > 0"
      class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none"
      :class="badgeClasses"
    >
      {{ count }}
    </span>
  </button>
</template>
