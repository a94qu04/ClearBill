<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCcw } from 'lucide-vue-next'
import type { SplitMode } from '@/schemas/ledgerSchema'

interface Props {
  defaultSplitMode: SplitMode
  totalWeight: number
  totalPercent: number
  isPercentValid: boolean
}

defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:defaultSplitMode', mode: SplitMode): void
  (e: 'resetSplitEqual'): void
}>()

const { t } = useI18n()

const splitModeOptions = computed<Array<{ value: SplitMode; label: string }>>(
  () => [
    { value: 'equal', label: t('split.tabEqualShort') },
    { value: 'weight', label: t('split.tabWeight') },
    { value: 'percentage', label: t('split.tabPercent') },
  ],
)
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-xs font-bold text-slate-700 dark:text-slate-200">
        {{ t('project.membersManageTitle') }}
      </h3>

      <!-- 整合：預設拆帳方式切換（膠囊選取） -->
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {{ t('project.defaultSplitModeLabel') }}
        </span>
        <div
          role="radiogroup"
          :aria-label="t('project.defaultSplitModeLabel')"
          class="inline-flex flex-wrap items-center gap-1"
        >
          <button
            v-for="opt in splitModeOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="defaultSplitMode === opt.value"
            class="touch-hit-expand inline-flex min-h-[28px] items-center rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            :class="
              defaultSplitMode === opt.value
                ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[var(--surface-elevated)] dark:text-slate-300 dark:hover:bg-[var(--surface-subtle)]'
            "
            @click="emit('update:defaultSplitMode', opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 份數／百分比模式合計與重設提示列 -->
    <div
      v-if="defaultSplitMode === 'weight' || defaultSplitMode === 'percentage'"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-800/60"
    >
      <span
        class="font-semibold"
        :class="
          (defaultSplitMode === 'weight' && totalWeight <= 0) ||
          (defaultSplitMode === 'percentage' && !isPercentValid)
            ? 'text-rose-500'
            : 'text-slate-600 dark:text-slate-300'
        "
      >
        {{
          defaultSplitMode === 'weight'
            ? t('split.defaultWeightConfigLabel', { total: totalWeight })
            : t('split.defaultPercentConfigLabel', { total: totalPercent })
        }}
      </span>
      <button
        type="button"
        class="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
        @click="emit('resetSplitEqual')"
      >
        <RotateCcw class="h-3 w-3" />
        <span>{{ t('split.resetShares') }}</span>
      </button>
    </div>
  </div>
</template>
