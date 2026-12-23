<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  AlertCircle,
  CheckCircle2,
  Info,
  RotateCcw,
} from 'lucide-vue-next'
import BaseButton from '@/components/ui/BaseButton.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'
import type { SplitHint, SplitTabMode } from '@/composables/quickSplitHelpers'

defineProps<{
  mode: SplitTabMode
  options: SegmentedTabOption<SplitTabMode>[]
  showReset: boolean
  hint: SplitHint | null
}>()

const emit = defineEmits<{
  (e: 'update:mode', value: SplitTabMode): void
  (e: 'reset'): void
}>()

const { t } = useI18n()
</script>

<template>
  <!-- 三模式頁籤切換：平均分攤（整合指定額＋均攤） / 按份數比例 / 按百分比(%) -->
  <div class="mb-3 flex items-center gap-1.5">
    <SegmentedTabs
      :model-value="mode"
      :options="options"
      size="sm"
      class="flex-1"
      @update:model-value="emit('update:mode', $event)"
    />

    <BaseButton
      v-if="showReset"
      variant="secondary"
      size="sm"
      icon-only
      :title="t('split.resetShares')"
      :aria-label="t('split.resetShares')"
      @click="emit('reset')"
    >
      <RotateCcw class="h-3.5 w-3.5" />
    </BaseButton>
  </div>

  <!-- 動態白話提示橫幅（未輸入金額時隱藏不佔位） -->
  <div
    v-if="hint"
    :role="hint.tone === 'error' ? 'alert' : 'status'"
    class="mb-3 flex items-start gap-2 rounded-xl px-3 py-2 text-xs leading-relaxed"
    :class="{
      'border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300':
        hint.tone === 'info',
      'border border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200':
        hint.tone === 'success',
      'border border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200':
        hint.tone === 'error',
    }"
  >
    <Info
      v-if="hint.tone === 'info'"
      class="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
    />
    <CheckCircle2
      v-else-if="hint.tone === 'success'"
      class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
    />
    <AlertCircle
      v-else
      class="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
    />
    <p>{{ hint.text }}</p>
  </div>
</template>
