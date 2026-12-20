<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Droplets, Heart, LayoutGrid, Moon, Palette, Sun } from 'lucide-vue-next'
import type { AppTheme } from '@/core/theme'
import {
  HOME_PROJECT_CARD_LAYOUT_OPTIONS,
  type HomeProjectCardLayout,
} from '@/core/projectCardLayout'

defineProps<{
  theme: AppTheme
  cardLayout: HomeProjectCardLayout
}>()

const emit = defineEmits<{
  (e: 'setTheme', theme: AppTheme): void
  (e: 'setCardLayout', layout: HomeProjectCardLayout): void
}>()

const { t } = useI18n()
</script>

<template>
  <div class="space-y-6">
    <!-- 外觀主題選擇（淺色 / 深色 / 可愛風 / Liquid Glass） -->
    <section>
      <div
        class="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400"
      >
        <Palette class="h-3.5 w-3.5" />
        <span>{{ t('settings.appearance') }}</span>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          :aria-pressed="theme === 'light'"
          class="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
          :class="
            theme === 'light'
              ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/40 dark:border-emerald-400 dark:bg-emerald-950/50'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
          "
          @click="emit('setTheme', 'light')"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F2F2F7] text-amber-500 shadow-xs"
          >
            <Sun class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-bold text-slate-900 dark:text-white">
              {{ t('settings.themeLight') }}
            </span>
            <span class="mt-1 flex items-center gap-1">
              <span class="h-1.5 w-4 rounded-full bg-white ring-1 ring-slate-300" />
              <span class="h-1.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
          </span>
        </button>

        <button
          type="button"
          :aria-pressed="theme === 'dark'"
          class="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
          :class="
            theme === 'dark'
              ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/40 dark:border-emerald-400 dark:bg-emerald-950/50'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
          "
          @click="emit('setTheme', 'dark')"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#0F131C] text-emerald-400 shadow-xs"
          >
            <Moon class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-bold text-slate-900 dark:text-white">
              {{ t('settings.themeDark') }}
            </span>
            <span class="mt-1 flex items-center gap-1">
              <span class="h-1.5 w-4 rounded-full bg-slate-800 ring-1 ring-slate-600" />
              <span class="h-1.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
          </span>
        </button>

        <button
          type="button"
          :aria-pressed="theme === 'cute'"
          class="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
          :class="
            theme === 'cute'
              ? 'border-rose-400 bg-[#FFF5F7] ring-1 ring-rose-300/60 dark:border-rose-400 dark:bg-rose-950/40'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
          "
          @click="emit('setTheme', 'cute')"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#F0B8C9] bg-[#FDF6E9] text-rose-500 shadow-xs"
          >
            <Heart class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-bold text-slate-900 dark:text-white">
              {{ t('settings.themeCute') }}
            </span>
            <span class="mt-1 flex items-center gap-1">
              <span class="h-1.5 w-2.5 rounded-full bg-[#F9C6D4]" />
              <span class="h-1.5 w-2.5 rounded-full bg-[#D8C5F8]" />
              <span class="h-1.5 w-2.5 rounded-full bg-[#FFE29A]" />
              <span class="h-1.5 w-2.5 rounded-full bg-[#A8E6CF]" />
            </span>
          </span>
        </button>

        <button
          type="button"
          :aria-pressed="theme === 'glass'"
          class="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
          :class="
            theme === 'glass'
              ? 'border-sky-400 bg-sky-50/80 ring-1 ring-sky-400/50 dark:border-sky-400 dark:bg-sky-950/40'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
          "
          @click="emit('setTheme', 'glass')"
        >
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/80 bg-gradient-to-br from-sky-200 via-indigo-100 to-teal-100 text-sky-600 shadow-xs"
          >
            <Droplets class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-bold text-slate-900 dark:text-white">
              {{ t('settings.themeGlass') }}
            </span>
            <span class="mt-1 flex items-center gap-1">
              <span class="h-1.5 w-4 rounded-full bg-gradient-to-r from-sky-300 via-indigo-200 to-teal-200" />
              <span class="h-1.5 w-2.5 rounded-full bg-sky-500" />
            </span>
          </span>
        </button>
      </div>
    </section>

    <!-- 首頁專案小卡顯示模式（1×1 / 1×2 / 2×1 / 2×2 / 1×n / 2×n） -->
    <section>
      <div
        class="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400"
      >
        <LayoutGrid class="h-3.5 w-3.5" />
        <span>{{ t('settings.projectCardLayoutTitle') }}</span>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="opt in HOME_PROJECT_CARD_LAYOUT_OPTIONS"
          :key="opt.id"
          type="button"
          :aria-pressed="cardLayout === opt.id"
          class="flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition"
          :class="
            cardLayout === opt.id
              ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/40 dark:border-emerald-400 dark:bg-emerald-950/50'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
          "
          @click="emit('setCardLayout', opt.id)"
        >
          <!-- 視覺化小格預覽 -->
          <span
            class="inline-flex h-9 w-9 shrink-0 flex-col justify-center gap-0.5 rounded-lg border p-1"
            :class="
              cardLayout === opt.id
                ? 'border-emerald-300 bg-white dark:border-emerald-700 dark:bg-slate-900'
                : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/70'
            "
          >
            <span
              v-for="rowIdx in opt.rows ?? 3"
              :key="rowIdx"
              class="grid gap-0.5"
              :class="opt.columns === 2 ? 'grid-cols-2' : 'grid-cols-1'"
            >
              <span
                v-for="colIdx in opt.columns"
                :key="colIdx"
                class="rounded-[2px]"
                :class="[
                  opt.rows === 1
                    ? 'h-3'
                    : opt.rows === 2
                      ? 'h-2'
                      : rowIdx === 3
                        ? 'h-1 opacity-45'
                        : 'h-1.5',
                  cardLayout === opt.id
                    ? 'bg-emerald-500 dark:bg-emerald-400'
                    : 'bg-slate-400/80 dark:bg-slate-500',
                ]"
              />
            </span>
          </span>

          <span class="min-w-0 flex-1">
            <span class="block text-xs font-bold tabular-nums text-slate-900 dark:text-white">
              {{ opt.label }}
            </span>
            <span class="block truncate text-[10px] text-slate-500 dark:text-slate-400">
              {{
                opt.rows === null
                  ? t('settings.projectCardLayoutAllRows', { cols: opt.columns })
                  : t('settings.projectCardLayoutFixedRows', {
                      cols: opt.columns,
                      rows: opt.rows,
                    })
              }}
            </span>
          </span>
        </button>
      </div>
    </section>
  </div>
</template>
