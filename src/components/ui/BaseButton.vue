<script setup lang="ts">
import { computed } from 'vue'
import { Loader2 } from 'lucide-vue-next'

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'danger-soft'

export type ButtonSize = 'sm' | 'md' | 'lg'

export interface BaseButtonProps {
  variant?: ButtonVariant
  size?: ButtonSize
  type?: 'button' | 'submit' | 'reset'
  block?: boolean
  iconOnly?: boolean
  pill?: boolean
  selected?: boolean
  loading?: boolean
  disabled?: boolean
}

const props = withDefaults(defineProps<BaseButtonProps>(), {
  variant: 'secondary',
  size: 'md',
  type: 'button',
  block: false,
  iconOnly: false,
  pill: false,
  selected: false,
  loading: false,
  disabled: false,
})

const isDisabled = computed(() => props.disabled || props.loading)

const variantClasses = computed(() => {
  if (props.selected) {
    if (props.variant === 'secondary') {
      return 'border border-emerald-500/50 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/18 dark:border-emerald-400/40 dark:bg-emerald-500/18 dark:text-emerald-300'
    }
    if (props.variant === 'ghost') {
      return 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:bg-emerald-500/20 dark:text-emerald-300'
    }
  }

  switch (props.variant) {
    case 'primary':
      return 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:active:bg-emerald-300'
    case 'danger':
      return 'bg-rose-600 text-white shadow-sm hover:bg-rose-700 active:bg-rose-800 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-400'
    case 'danger-soft':
      return 'border border-rose-200/80 bg-rose-50 text-rose-600 hover:bg-rose-100 active:bg-rose-200/70 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-300 dark:hover:bg-rose-500/20'
    case 'ghost':
      return 'bg-transparent text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
    case 'secondary':
    default:
      return 'border border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/12 dark:bg-[var(--surface-elevated)] dark:text-slate-100 dark:hover:bg-[var(--surface-subtle)]'
  }
})

const sizeClasses = computed(() => {
  if (props.iconOnly) {
    switch (props.size) {
      case 'sm':
        return 'h-8 w-8 shrink-0 text-xs touch-hit-expand'
      case 'lg':
        return 'h-12 w-12 shrink-0 text-base'
      case 'md':
      default:
        return 'h-10 w-10 shrink-0 text-sm'
    }
  }

  switch (props.size) {
    case 'sm':
      return 'min-h-[34px] px-3 py-1.5 text-xs font-semibold gap-1.5 touch-hit-expand'
    case 'lg':
      return 'min-h-[48px] px-5 py-3 text-sm font-bold gap-2'
    case 'md':
    default:
      return 'min-h-[40px] px-4 py-2 text-sm font-semibold gap-1.5'
  }
})

const radiusClass = computed(() => (props.pill ? 'rounded-full' : 'rounded-xl'))
</script>

<template>
  <button
    :type="type"
    :disabled="isDisabled"
    :aria-busy="loading || undefined"
    class="inline-flex select-none items-center justify-center transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 dark:focus-visible:ring-offset-[#1C1C1E]"
    :class="[
      variantClasses,
      sizeClasses,
      radiusClass,
      block ? 'w-full' : '',
    ]"
  >
    <Loader2 v-if="loading" class="h-4 w-4 shrink-0 animate-spin" />
    <slot />
  </button>
</template>
