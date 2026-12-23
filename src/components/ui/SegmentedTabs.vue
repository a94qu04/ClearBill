<script setup lang="ts" generic="T extends string = string">
export interface SegmentedTabOption<V extends string = string> {
  value: V
  label: string
  badge?: number
  disabled?: boolean
}

export interface SegmentedTabsProps<V extends string = string> {
  modelValue: V
  options: ReadonlyArray<SegmentedTabOption<V>>
  size?: 'sm' | 'md'
  fullWidth?: boolean
  ariaLabel?: string
}

const props = withDefaults(defineProps<SegmentedTabsProps<T>>(), {
  size: 'md',
  fullWidth: true,
  ariaLabel: undefined,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: T): void
}>()

function handleSelect(option: SegmentedTabOption<T>) {
  if (option.disabled || option.value === props.modelValue) return
  emit('update:modelValue', option.value)
}
</script>

<template>
  <nav
    role="tablist"
    :aria-label="ariaLabel"
    class="rounded-xl bg-[var(--surface-track)] p-1"
    :class="fullWidth ? 'grid gap-1' : 'inline-flex items-center gap-1'"
    :style="
      fullWidth
        ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
        : undefined
    "
  >
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === opt.value"
      :disabled="opt.disabled"
      class="inline-flex select-none items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:pointer-events-none disabled:opacity-45"
      :class="[
        size === 'sm'
          ? 'min-h-[32px] px-1.5 sm:px-2.5 py-1 text-xs touch-hit-expand'
          : 'min-h-[38px] px-3 py-1.5 text-xs sm:text-sm',
        modelValue === opt.value
          ? 'bg-white text-slate-900 shadow-sm dark:bg-[var(--surface-elevated)] dark:text-white'
          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
      ]"
      @click="handleSelect(opt)"
    >
      <span class="truncate">{{ opt.label }}</span>
      <span
        v-if="typeof opt.badge === 'number' && opt.badge > 0"
        class="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold leading-none text-white dark:bg-emerald-500 dark:text-slate-950"
      >
        {{ opt.badge }}
      </span>
    </button>
  </nav>
</template>
