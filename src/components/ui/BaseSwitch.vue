<script setup lang="ts">
export interface BaseSwitchProps {
  modelValue: boolean
  label?: string
  ariaLabel?: string
  disabled?: boolean
  size?: 'sm' | 'md'
}

const props = withDefaults(defineProps<BaseSwitchProps>(), {
  label: undefined,
  ariaLabel: undefined,
  disabled: false,
  size: 'md',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="ariaLabel || label"
    :disabled="disabled"
    class="touch-hit-expand relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 dark:focus-visible:ring-offset-[#1C1C1E]"
    :class="[
      size === 'sm' ? 'h-5 w-9' : 'h-6 w-11',
      modelValue
        ? 'bg-emerald-600 dark:bg-emerald-500'
        : 'bg-slate-300 dark:bg-slate-700',
    ]"
    @click="toggle"
  >
    <span
      class="pointer-events-none inline-block transform rounded-full bg-white shadow-sm transition-transform duration-200"
      :class="[
        size === 'sm' ? 'h-4 w-4' : 'h-5 w-5',
        modelValue
          ? size === 'sm'
            ? 'translate-x-[18px]'
            : 'translate-x-[22px]'
          : 'translate-x-0.5',
      ]"
    />
  </button>
</template>
