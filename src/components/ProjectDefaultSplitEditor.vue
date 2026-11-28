<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCcw } from 'lucide-vue-next'
import type { SplitMode } from '@/schemas/ledgerSchema'
import { snapWeightToHalfStep, stepWeightToHalfStep } from '@/core/ledgerHelpers'

export interface DefaultSplitMemberItem {
  key: string
  name: string
  color?: string
}

const props = defineProps<{
  mode: SplitMode
  members: DefaultSplitMemberItem[]
  weights: Record<string, number>
  percents: Record<string, number | null>
}>()

const emit = defineEmits<{
  (e: 'update:weight', payload: { key: string; value: number }): void
  (e: 'update:percent', payload: { key: string; value: number | null }): void
  (e: 'resetEqual'): void
  (e: 'weightAdjusted', value: number): void
}>()

const { t } = useI18n()

const totalWeight = computed(() =>
  Number(
    props.members
      .reduce((acc, m) => {
        const w = Number(props.weights[m.key] ?? 0)
        return acc + (Number.isFinite(w) && w > 0 ? w : 0)
      }, 0)
      .toFixed(2),
  ),
)

const totalPercent = computed(() =>
  Number(
    props.members
      .reduce((acc, m) => {
        const p = Number(props.percents[m.key] ?? 0)
        return acc + (Number.isFinite(p) && p > 0 ? p : 0)
      }, 0)
      .toFixed(2),
  ),
)

const isPercentValid = computed(() => Math.abs(totalPercent.value - 100) <= 0.01)

function parseNum(raw: string): number | null {
  if (raw.trim() === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

function stepWeight(key: string, delta: number) {
  const cur = Number(props.weights[key] ?? 0)
  const next = stepWeightToHalfStep(cur, delta)
  emit('update:weight', { key, value: next })
}

function commitWeightInput(key: string, inputEl: HTMLInputElement) {
  const parsed = parseNum(inputEl.value)
  const { value: snapped, adjusted } = snapWeightToHalfStep(parsed ?? 0)
  emit('update:weight', { key, value: snapped })
  inputEl.value = String(snapped)
  if (adjusted) {
    emit('weightAdjusted', snapped)
  }
}
</script>

<template>
  <div
    v-if="(mode === 'weight' || mode === 'percentage') && members.length > 0"
    class="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/60"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        {{
          mode === 'weight'
            ? t('split.defaultWeightConfigLabel', { total: totalWeight })
            : t('split.defaultPercentConfigLabel', { total: totalPercent })
        }}
      </span>
      <button
        type="button"
        class="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
        @click="emit('resetEqual')"
      >
        <RotateCcw class="h-3 w-3" />
        <span>{{ t('split.resetShares') }}</span>
      </button>
    </div>

    <ul class="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white px-3 dark:divide-slate-800 dark:border-slate-700/80 dark:bg-slate-900">
      <li
        v-for="m in members"
        :key="m.key"
        class="flex items-center justify-between gap-2 py-2"
      >
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <span
            class="h-2.5 w-2.5 shrink-0 rounded-full"
            :style="{ backgroundColor: m.color || '#10b981' }"
          />
          <span class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            {{ m.name }}
          </span>
        </div>

        <!-- 份數比例輸入 -->
        <div
          v-if="mode === 'weight'"
          class="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            class="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="stepWeight(m.key, -0.5)"
          >
            −
          </button>
          <input
            :value="weights[m.key] ?? 0"
            type="number"
            min="0"
            step="0.5"
            inputmode="decimal"
            class="w-14 bg-white py-1 text-center text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
            @input="
              emit('update:weight', {
                key: m.key,
                value: Math.max(0, parseNum(($event.target as HTMLInputElement).value) ?? 0),
              })
            "
            @change="commitWeightInput(m.key, $event.target as HTMLInputElement)"
            @blur="commitWeightInput(m.key, $event.target as HTMLInputElement)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <button
            type="button"
            class="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="stepWeight(m.key, 0.5)"
          >
            +
          </button>
        </div>

        <!-- 百分比輸入 -->
        <div
          v-else
          class="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
        >
          <input
            :value="percents[m.key] ?? ''"
            type="number"
            min="0"
            max="100"
            step="any"
            inputmode="decimal"
            class="w-16 bg-transparent px-2 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
            @input="
              emit('update:percent', {
                key: m.key,
                value: parseNum(($event.target as HTMLInputElement).value),
              })
            "
          />
          <span class="pr-2 text-[11px] font-bold text-slate-400">%</span>
        </div>
      </li>
    </ul>

    <p
      v-if="mode === 'weight' && totalWeight <= 0"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errInvalidWeights') }}
    </p>
    <p
      v-else-if="mode === 'percentage' && !isPercentValid"
      class="text-[11px] font-medium text-rose-500"
    >
      {{ t('split.errPercentTotal', { total: totalPercent }) }}
    </p>
  </div>
</template>
