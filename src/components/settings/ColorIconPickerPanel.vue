<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronDown, Palette } from 'lucide-vue-next'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import {
  SELECTABLE_CATEGORY_ICONS,
  type CategoryIconKey,
} from '@/core/categoryIcons'

interface Props {
  color: string
  icon: CategoryIconKey
  activePicker: 'color' | 'icon' | null
  palette: readonly string[]
  surface?: 'subtle' | 'card'
  checkLightColor?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  surface: 'card',
  checkLightColor: false,
})

const emit = defineEmits<{
  (e: 'update:color', color: string): void
  (e: 'update:icon', icon: CategoryIconKey): void
  (e: 'togglePicker', mode: 'color' | 'icon'): void
}>()

const { t } = useI18n()

function isLightHexColor(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}

function handleCustomColorInput(event: Event) {
  const value = (event.target as HTMLInputElement | null)?.value
  if (value) emit('update:color', value)
}
</script>

<template>
  <div class="space-y-2.5">
    <!-- 底色／圖案觸發膠囊 -->
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
        :class="
          activePicker === 'color'
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
            : surface === 'subtle'
              ? 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300'
              : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
        "
        @click="emit('togglePicker', 'color')"
      >
        <span
          class="h-3 w-3 rounded-full ring-1 ring-black/15"
          :style="{ backgroundColor: color }"
        />
        <span>{{ t('settings.categoryColorLabel') }}</span>
        <ChevronDown
          class="h-3 w-3 transition-transform"
          :class="activePicker === 'color' ? 'rotate-180' : ''"
        />
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
        :class="
          activePicker === 'icon'
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
            : surface === 'subtle'
              ? 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300'
              : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
        "
        @click="emit('togglePicker', 'icon')"
      >
        <CategoryIconBadge :icon="icon" size="xs" plain />
        <span>{{ t('settings.categoryIconLabel') }}</span>
        <ChevronDown
          class="h-3 w-3 transition-transform"
          :class="activePicker === 'icon' ? 'rotate-180' : ''"
        />
      </button>
    </div>

    <!-- 色票與自訂調色盤 -->
    <div
      v-if="activePicker === 'color'"
      class="flex flex-wrap items-center gap-2 rounded-xl p-2.5"
      :class="
        surface === 'subtle'
          ? 'bg-slate-50 dark:bg-slate-800/70'
          : 'bg-white shadow-xs dark:bg-slate-900'
      "
    >
      <button
        v-for="swatch in palette"
        :key="swatch"
        type="button"
        class="h-6 w-6 rounded-full transition"
        :style="{ backgroundColor: swatch }"
        :class="
          color.toLowerCase() === swatch.toLowerCase()
            ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
            : props.checkLightColor && isLightHexColor(swatch)
              ? 'ring-1 ring-slate-300 hover:ring-slate-400'
              : 'opacity-80 hover:opacity-100'
        "
        @click="emit('update:color', swatch)"
      />
      <label
        class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
      >
        <Palette class="h-3 w-3" />
        <span>{{ t('settings.customColorPicker') }}</span>
        <input
          :value="color"
          type="color"
          class="sr-only"
          @input="handleCustomColorInput"
        />
      </label>
    </div>

    <!-- 24 款圖示網格 -->
    <div
      v-else-if="activePicker === 'icon'"
      class="grid grid-cols-6 gap-1.5 rounded-xl p-2.5"
      :class="
        surface === 'subtle'
          ? 'bg-slate-50 dark:bg-slate-800/70'
          : 'bg-white shadow-xs dark:bg-slate-900'
      "
    >
      <button
        v-for="iconKey in SELECTABLE_CATEGORY_ICONS"
        :key="iconKey"
        type="button"
        class="flex h-9 items-center justify-center rounded-xl transition active:scale-95"
        :style="icon === iconKey ? { backgroundColor: color } : undefined"
        :class="
          icon === iconKey
            ? props.checkLightColor && isLightHexColor(color)
              ? 'text-slate-900 shadow-sm ring-1 ring-slate-300'
              : 'text-white shadow-sm'
            : surface === 'subtle'
              ? 'bg-white text-slate-600 hover:bg-slate-200/80 dark:bg-slate-900 dark:text-slate-300'
              : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
        "
        @click="emit('update:icon', iconKey)"
      >
        <CategoryIconBadge :icon="iconKey" size="md" plain />
      </button>
    </div>
  </div>
</template>
