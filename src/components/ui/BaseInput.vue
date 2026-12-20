<script setup lang="ts">
import { computed, useSlots } from 'vue'
import { X } from 'lucide-vue-next'

export interface BaseInputProps {
  modelValue: string | number
  type?: 'text' | 'search' | 'email' | 'url' | 'password'
  size?: 'sm' | 'md'
  placeholder?: string
  clearable?: boolean
  clearAriaLabel?: string
  invalid?: boolean
  disabled?: boolean
  autocomplete?: string
  maxlength?: number
}

const props = withDefaults(defineProps<BaseInputProps>(), {
  type: 'text',
  size: 'md',
  placeholder: undefined,
  clearable: false,
  clearAriaLabel: undefined,
  invalid: false,
  disabled: false,
  autocomplete: undefined,
  maxlength: undefined,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'clear'): void
}>()

const slots = useSlots()

const hasValue = computed(() => String(props.modelValue ?? '').length > 0)
const showClear = computed(
  () => props.clearable && hasValue.value && !props.disabled,
)
const hasPrefix = computed(() => Boolean(slots.prefix))
const hasSuffix = computed(() => Boolean(slots.suffix) || showClear.value)

function handleInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

function handleClear() {
  emit('update:modelValue', '')
  emit('clear')
}
</script>

<template>
  <div class="relative flex w-full items-center">
    <span
      v-if="hasPrefix"
      class="pointer-events-none absolute left-3 inline-flex items-center text-slate-400 dark:text-slate-400"
    >
      <slot name="prefix" />
    </span>

    <input
      :value="modelValue"
      :type="type"
      :placeholder="placeholder"
      :disabled="disabled"
      :autocomplete="autocomplete"
      :maxlength="maxlength"
      :aria-invalid="invalid || undefined"
      class="w-full rounded-xl border bg-white text-slate-900 placeholder-slate-400 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-45 dark:bg-[var(--surface-elevated)] dark:text-white dark:placeholder-slate-400"
      :class="[
        size === 'sm' ? 'min-h-[36px] py-1.5 text-xs' : 'min-h-[40px] py-2 text-sm',
        hasPrefix ? 'pl-9' : 'px-3.5',
        hasSuffix ? 'pr-9' : hasPrefix ? 'pr-3.5' : '',
        invalid
          ? 'border-rose-400 focus-visible:border-rose-500 focus-visible:ring-rose-500/35 dark:border-rose-500/60'
          : 'border-slate-200/90 focus-visible:border-emerald-500 focus-visible:ring-emerald-500/35 dark:border-white/12 dark:focus-visible:border-emerald-400',
      ]"
      @input="handleInput"
    />

    <div
      v-if="hasSuffix"
      class="absolute right-2 inline-flex items-center gap-1"
    >
      <button
        v-if="showClear"
        type="button"
        :aria-label="clearAriaLabel"
        class="touch-hit-expand inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-900/5 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:hover:bg-white/10 dark:hover:text-slate-200"
        @click="handleClear"
      >
        <X class="h-3.5 w-3.5" />
      </button>
      <slot name="suffix" />
    </div>
  </div>
</template>
