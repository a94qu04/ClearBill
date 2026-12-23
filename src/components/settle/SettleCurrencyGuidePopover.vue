<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Info } from 'lucide-vue-next'

interface Props {
  currentRateModeLabel: string
  currentRateBasisDescription: string
  baseCurrency: string
  settlementCurrency: string
}

defineProps<Props>()

const { t } = useI18n()

const currencyGuidePinned = ref(false)
const currencyGuideHovered = ref(false)
const currencyGuideRef = ref<HTMLElement | null>(null)

const isCurrencyGuideVisible = computed(
  () => currencyGuidePinned.value || currencyGuideHovered.value,
)

function handleDocumentPointerDown(event: MouseEvent) {
  if (!currencyGuidePinned.value) return
  const target = event.target as Node | null
  if (currencyGuideRef.value && target && !currencyGuideRef.value.contains(target)) {
    currencyGuidePinned.value = false
  }
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isCurrencyGuideVisible.value) {
    currencyGuidePinned.value = false
    currencyGuideHovered.value = false
    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      currencyGuideRef.value?.contains(active)
    ) {
      active.blur()
    }
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <!-- 換算基準 Hover/Click Tooltip -->
  <div
    ref="currencyGuideRef"
    class="inline-flex items-center sm:relative"
    @mouseenter="currencyGuideHovered = true"
    @mouseleave="currencyGuideHovered = false"
  >
    <button
      type="button"
      :aria-label="t('rates.currencyGuideToggle')"
      :aria-expanded="isCurrencyGuideVisible"
      class="touch-hit-expand inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-slate-500 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:text-slate-400 dark:hover:text-slate-100"
      :class="isCurrencyGuideVisible ? 'ring-1 ring-emerald-500/40 text-emerald-600 dark:text-emerald-400' : ''"
      @click.stop="currencyGuidePinned = !currencyGuidePinned"
      @focus="currencyGuideHovered = true"
      @blur="currencyGuideHovered = false"
    >
      <Info class="h-3.5 w-3.5" />
    </button>

    <!-- Hover / Click 浮動 Tooltip：說明目前換算基準與雙幣別定位 -->
    <div
      v-if="isCurrencyGuideVisible"
      role="tooltip"
      class="absolute inset-x-0 top-full z-30 mt-2 space-y-2 rounded-xl border border-slate-200/90 bg-[var(--surface-card)] p-3 text-left text-[11px] leading-relaxed text-slate-600 shadow-lg dark:border-white/10 dark:bg-[var(--surface-elevated)] dark:text-slate-200 sm:left-auto sm:right-0 sm:w-72"
    >
      <div class="space-y-0.5">
        <div class="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
          {{ t('rates.currentBasisLabel') }} · {{ currentRateModeLabel }}
        </div>
        <p class="font-medium text-slate-800 dark:text-slate-100">
          {{ currentRateBasisDescription }}
        </p>
      </div>
      <div class="space-y-1.5 border-t border-slate-100 pt-2 dark:border-white/10">
        <div class="flex items-start gap-1.5">
          <span class="mt-0.5 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {{ t('rates.guideBaseLabel', { currency: baseCurrency }) }}
          </span>
          <span class="min-w-0 flex-1 text-[10px] text-slate-500 dark:text-slate-300">
            {{ t('rates.guideBaseDesc') }}
          </span>
        </div>
        <div class="flex items-start gap-1.5">
          <span class="mt-0.5 shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            {{ t('rates.guideSettleLabel', { currency: settlementCurrency }) }}
          </span>
          <span class="min-w-0 flex-1 text-[10px] text-slate-500 dark:text-slate-300">
            {{ t('rates.guideSettleDesc') }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
