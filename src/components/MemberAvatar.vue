<script setup lang="ts">
import { computed } from 'vue'
import { Wallet } from 'lucide-vue-next'
import { getAvatarDisplayText, splitGraphemes } from '@/core/ledgerHelpers'

interface Props {
  name: string
  color?: string
  text?: string
  image?: string
  isPool?: boolean
  size?: 'micro' | 'xxs' | 'xs' | 'sm' | 'md' | 'lg'
  ring?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  color: '#10b981',
  text: undefined,
  image: undefined,
  isPool: false,
  size: 'sm',
  ring: false,
})

const displayText = computed(() =>
  getAvatarDisplayText(props.name, props.text, '?'),
)

const isMultiChar = computed(
  () => splitGraphemes(displayText.value).length > 1,
)

const sizeClasses = computed(() => {
  switch (props.size) {
    case 'micro':
      return isMultiChar.value
        ? 'h-3 w-3 text-[6px] tracking-tighter'
        : 'h-3 w-3 text-[7px]'
    case 'xxs':
      return isMultiChar.value
        ? 'h-3.5 w-3.5 text-[7px] tracking-tighter'
        : 'h-3.5 w-3.5 text-[8px]'
    case 'xs':
      return isMultiChar.value
        ? 'h-4 w-4 text-[7.5px] tracking-tighter'
        : 'h-4 w-4 text-[9px]'
    case 'md':
      return isMultiChar.value
        ? 'h-7 w-7 text-[10px] tracking-tighter'
        : 'h-7 w-7 text-xs'
    case 'lg':
      return isMultiChar.value
        ? 'h-12 w-12 text-sm tracking-tighter'
        : 'h-12 w-12 text-base'
    default:
      return isMultiChar.value
        ? 'h-6 w-6 text-[9px] tracking-tighter'
        : 'h-6 w-6 text-[11px]'
  }
})
const walletIconSizeClass = computed(() => {
  switch (props.size) {
    case 'micro':
      return 'h-2 w-2'
    case 'xxs':
    case 'xs':
      return 'h-2.5 w-2.5'
    case 'md':
      return 'h-4 w-4'
    case 'lg':
      return 'h-6 w-6'
    default:
      return 'h-3.5 w-3.5'
  }
})
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold leading-none text-white select-none"
    :class="[
      sizeClasses,
      isPool ? 'bg-teal-700' : '',
      ring ? 'ring-1 ring-white dark:ring-[#1C1C1E]' : '',
    ]"
    :style="isPool || image ? undefined : { backgroundColor: color || '#10b981' }"
  >
    <Wallet v-if="isPool" :class="walletIconSizeClass" />
    <img
      v-else-if="image"
      :src="image"
      :alt="name"
      class="h-full w-full object-cover"
    />
    <span v-else>{{ displayText }}</span>
  </span>
</template>
