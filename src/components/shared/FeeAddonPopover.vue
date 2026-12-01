<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, RotateCcw } from 'lucide-vue-next'
import { formatGroupedNumberInput } from '@/core/currency'
import {
  applyPercentFees,
  computeEffectiveCompoundFeePercent,
} from '@/core/ledgerHelpers'
import type { FeeBreakdown } from '@/schemas/ledgerSchema'
import { parseCustomFeeRatesJson } from '@/schemas/userPrefsSchema'

const FEE_RATES_STORAGE_KEY = 'clearbill_custom_fee_rates_v1'

function loadSavedFeeRates(): { service: number; fx: number } {
  const defaults = { service: 10, fx: 1.5 }
  if (typeof window === 'undefined') return defaults
  try {
    const raw = window.localStorage.getItem(FEE_RATES_STORAGE_KEY)
    return parseCustomFeeRatesJson(raw, defaults)
  } catch {
    return defaults
  }
}

function persistFeeRates(service: number, fx: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      FEE_RATES_STORAGE_KEY,
      JSON.stringify({ service, fx }),
    )
  } catch {
    // 忽略受限儲存環境
  }
}

interface Props {
  feeBreakdown?: FeeBreakdown | null
  expanded: boolean
  showServiceFeeButton: boolean
  showFxFeeButton: boolean
  effectiveAllowDecimals: boolean
  targetDecimals: number
  currentBaseCandidate: number | null
}

const props = withDefaults(defineProps<Props>(), {
  feeBreakdown: null,
})

const emit = defineEmits<{
  (e: 'update:expanded', value: boolean): void
  (e: 'update:feeBreakdown', value: FeeBreakdown | null): void
  (e: 'applyAmount', value: number): void
  (e: 'activeChange', active: boolean): void
}>()

const { t } = useI18n()

const savedRates = loadSavedFeeRates()

/** 可反悔的加成原價基數與各自獨立的開關／自訂百分比（可分開或同時疊加套用） */
const feeBase = ref<number | null>(null)
const serviceFeeEnabled = ref(false)
const fxFeeEnabled = ref(false)
const feeAutoClearedNotice = ref(false)
let feeNoticeTimer: ReturnType<typeof setTimeout> | null = null
const serviceFeePercentInput = ref<string>(String(savedRates.service))
const fxFeePercentInput = ref<string>(String(savedRates.fx))

const parsedServiceFeePercent = computed<number>(() => {
  const n = Number(serviceFeePercentInput.value)
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 0
})

const parsedFxFeePercent = computed<number>(() => {
  const n = Number(fxFeePercentInput.value)
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 0
})

const formattedFeeBase = computed(() => {
  if (feeBase.value === null) return ''
  return formatGroupedNumberInput(feeBase.value, props.effectiveAllowDecimals)
})

const isAnyFeeApplied = computed(
  () => feeBase.value !== null && (serviceFeeEnabled.value || fxFeeEnabled.value),
)

const hasPositiveInput = computed(() => {
  if (isAnyFeeApplied.value) return true
  return props.currentBaseCandidate !== null && props.currentBaseCandidate > 0
})

watch(
  isAnyFeeApplied,
  (active) => {
    emit('activeChange', active)
  },
  { immediate: true },
)

const appliedFeeSummary = computed(() => {
  const parts: string[] = []
  const s =
    serviceFeeEnabled.value && parsedServiceFeePercent.value > 0
      ? parsedServiceFeePercent.value
      : null
  const f =
    fxFeeEnabled.value && parsedFxFeePercent.value > 0
      ? parsedFxFeePercent.value
      : null
  if (s !== null) {
    parts.push(`${t('project.serviceFeeShort')} +${s}%`)
  }
  if (f !== null) {
    parts.push(`${t('project.fxFeeShort')} +${f}%`)
  }
  if (s !== null && f !== null) {
    const compoundPct = computeEffectiveCompoundFeePercent(s, f)
    return `${parts.join(' × ')} (= +${compoundPct}%)`
  }
  return parts.join('、')
})

function clearFeeNotice() {
  feeAutoClearedNotice.value = false
  if (feeNoticeTimer) {
    clearTimeout(feeNoticeTimer)
    feeNoticeTimer = null
  }
}

function showFeeAutoClearedNotice() {
  clearFeeNotice()
  feeAutoClearedNotice.value = true
  feeNoticeTimer = setTimeout(() => {
    feeAutoClearedNotice.value = false
    feeNoticeTimer = null
  }, 3200)
}

let lastEmittedFeeSignature = ''

function serializeFeeBreakdown(fb: FeeBreakdown | null | undefined): string {
  if (!fb) return ''
  return JSON.stringify({
    b: fb.baseAmount,
    s: fb.serviceFeePercent ?? 0,
    f: fb.fxFeePercent ?? 0,
  })
}

function buildCurrentFeeBreakdown(): FeeBreakdown | null {
  if (feeBase.value === null || feeBase.value <= 0) return null
  const s =
    serviceFeeEnabled.value && parsedServiceFeePercent.value > 0
      ? parsedServiceFeePercent.value
      : undefined
  const f =
    fxFeeEnabled.value && parsedFxFeePercent.value > 0
      ? parsedFxFeePercent.value
      : undefined
  if (s === undefined && f === undefined) return null
  return {
    baseAmount: feeBase.value,
    ...(s !== undefined ? { serviceFeePercent: s } : {}),
    ...(f !== undefined ? { fxFeePercent: f } : {}),
  }
}

function emitFeeBreakdown(value: FeeBreakdown | null) {
  const sig = serializeFeeBreakdown(value)
  if (sig === lastEmittedFeeSignature) return
  lastEmittedFeeSignature = sig
  emit('update:feeBreakdown', value)
}

function resetFeeState(notifyIfCleared = false, emitUpdate = true) {
  const hadAppliedFee =
    feeBase.value !== null && (serviceFeeEnabled.value || fxFeeEnabled.value)
  feeBase.value = null
  serviceFeeEnabled.value = false
  fxFeeEnabled.value = false
  if (emitUpdate) {
    emitFeeBreakdown(null)
  }
  if (notifyIfCleared && hadAppliedFee) {
    showFeeAutoClearedNotice()
  }
}

function hydrateFromFeeBreakdown(fb: FeeBreakdown | null | undefined) {
  const sig = serializeFeeBreakdown(fb)
  if (sig === lastEmittedFeeSignature) return
  lastEmittedFeeSignature = sig
  clearFeeNotice()
  if (!fb || fb.baseAmount <= 0) {
    feeBase.value = null
    serviceFeeEnabled.value = false
    fxFeeEnabled.value = false
    return
  }
  const hasService =
    typeof fb.serviceFeePercent === 'number' && fb.serviceFeePercent > 0
  const hasFx = typeof fb.fxFeePercent === 'number' && fb.fxFeePercent > 0
  if (!hasService && !hasFx) {
    feeBase.value = null
    serviceFeeEnabled.value = false
    fxFeeEnabled.value = false
    return
  }
  feeBase.value = fb.baseAmount
  serviceFeeEnabled.value = hasService
  fxFeeEnabled.value = hasFx
  if (hasService) {
    serviceFeePercentInput.value = String(fb.serviceFeePercent)
  }
  if (hasFx) {
    fxFeePercentInput.value = String(fb.fxFeePercent)
  }
  emit('update:expanded', true)
}

watch(
  () => props.feeBreakdown,
  (nextFb) => {
    hydrateFromFeeBreakdown(nextFb)
  },
  { immediate: true, deep: true },
)

onBeforeUnmount(() => {
  clearFeeNotice()
})

function recalculateWithCurrentFees() {
  if (feeBase.value === null) return
  if (!serviceFeeEnabled.value && !fxFeeEnabled.value) {
    const original = feeBase.value
    feeBase.value = null
    emitFeeBreakdown(null)
    emit('applyAmount', original)
    return
  }

  const nextVal = applyPercentFees(
    feeBase.value,
    serviceFeeEnabled.value ? parsedServiceFeePercent.value : null,
    fxFeeEnabled.value ? parsedFxFeePercent.value : null,
    props.targetDecimals,
  )
  emitFeeBreakdown(buildCurrentFeeBreakdown())
  emit('applyAmount', nextVal)
}

function ensureFeeBase(): boolean {
  if (feeBase.value !== null) return true
  const currentVal = props.currentBaseCandidate
  if (currentVal === null || currentVal <= 0) return false
  feeBase.value = currentVal
  return true
}

function toggleServiceFee() {
  clearFeeNotice()
  if (serviceFeeEnabled.value) {
    serviceFeeEnabled.value = false
    recalculateWithCurrentFees()
    return
  }
  if (parsedServiceFeePercent.value <= 0) return
  if (!ensureFeeBase()) return
  serviceFeeEnabled.value = true
  persistFeeRates(
    parsedServiceFeePercent.value || savedRates.service,
    parsedFxFeePercent.value || savedRates.fx,
  )
  recalculateWithCurrentFees()
}

function toggleFxFee() {
  clearFeeNotice()
  if (fxFeeEnabled.value) {
    fxFeeEnabled.value = false
    recalculateWithCurrentFees()
    return
  }
  if (parsedFxFeePercent.value <= 0) return
  if (!ensureFeeBase()) return
  fxFeeEnabled.value = true
  persistFeeRates(
    parsedServiceFeePercent.value || savedRates.service,
    parsedFxFeePercent.value || savedRates.fx,
  )
  recalculateWithCurrentFees()
}

function handleServiceFeeRateChange() {
  if (parsedServiceFeePercent.value > 0) {
    persistFeeRates(
      parsedServiceFeePercent.value,
      parsedFxFeePercent.value || savedRates.fx,
    )
  }
  if (serviceFeeEnabled.value) {
    // 編輯期間暫時清空數字時不主動取消勾選，避免使用者改填新 % 數卻意外未套用
    recalculateWithCurrentFees()
  }
}

function handleFxFeeRateChange() {
  if (parsedFxFeePercent.value > 0) {
    persistFeeRates(
      parsedServiceFeePercent.value || savedRates.service,
      parsedFxFeePercent.value,
    )
  }
  if (fxFeeEnabled.value) {
    recalculateWithCurrentFees()
  }
}

function cancelAllFees() {
  if (feeBase.value === null) return
  serviceFeeEnabled.value = false
  fxFeeEnabled.value = false
  recalculateWithCurrentFees()
}

defineExpose({ resetFeeState })
</script>

<template>
  <div
    v-if="expanded"
    class="grid gap-1.5"
    :class="showServiceFeeButton && showFxFeeButton ? 'grid-cols-2' : 'grid-cols-1'"
  >
    <!-- 服務費自訂 % 與確認／取消鈕 -->
    <div
      v-if="showServiceFeeButton"
      class="flex items-center justify-between gap-1 rounded-xl border px-1.5 py-1.5 transition sm:px-2"
      :class="
        serviceFeeEnabled
          ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500/80 dark:bg-emerald-950/50 dark:text-emerald-200'
          : 'border-slate-200 bg-slate-50/80 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
      "
    >
      <button
        type="button"
        :disabled="!serviceFeeEnabled && (!hasPositiveInput || parsedServiceFeePercent <= 0)"
        :aria-pressed="serviceFeeEnabled"
        class="flex min-w-0 flex-1 items-center gap-1 text-left text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45"
        @mousedown.prevent
        @click="toggleServiceFee"
      >
        <span
          class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition"
          :class="
            serviceFeeEnabled
              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950'
              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
          "
        >
          <Check v-if="serviceFeeEnabled" class="h-3 w-3" />
        </span>
        <span class="truncate">{{ t('project.serviceFeeShort') }}</span>
      </button>

      <div
        class="flex shrink-0 items-center rounded-lg border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900 sm:px-1.5"
      >
        <input
          v-model="serviceFeePercentInput"
          type="number"
          min="0"
          max="100"
          step="any"
          inputmode="decimal"
          :aria-label="t('project.serviceFeeShort')"
          class="w-14 bg-transparent text-right text-[11px] font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white sm:w-11"
          @input="handleServiceFeeRateChange"
          @keydown.enter.prevent.stop="!serviceFeeEnabled && toggleServiceFee()"
        />
        <span class="ml-0.5 text-[10px] font-bold text-slate-400">%</span>
      </div>
    </div>

    <!-- 刷卡手續費自訂 % 與確認／取消鈕 -->
    <div
      v-if="showFxFeeButton"
      class="flex items-center justify-between gap-1 rounded-xl border px-1.5 py-1.5 transition sm:px-2"
      :class="
        fxFeeEnabled
          ? 'border-amber-500 bg-amber-50 text-amber-950 dark:border-amber-500/80 dark:bg-amber-950/50 dark:text-amber-200'
          : 'border-slate-200 bg-slate-50/80 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
      "
    >
      <button
        type="button"
        :disabled="!fxFeeEnabled && (!hasPositiveInput || parsedFxFeePercent <= 0)"
        :aria-pressed="fxFeeEnabled"
        class="flex min-w-0 flex-1 items-center gap-1 text-left text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45"
        @mousedown.prevent
        @click="toggleFxFee"
      >
        <span
          class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition"
          :class="
            fxFeeEnabled
              ? 'border-amber-500 bg-amber-500 text-slate-950'
              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
          "
        >
          <Check v-if="fxFeeEnabled" class="h-3 w-3" />
        </span>
        <span class="truncate">{{ t('project.fxFeeShort') }}</span>
      </button>

      <div
        class="flex shrink-0 items-center rounded-lg border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900 sm:px-1.5"
      >
        <input
          v-model="fxFeePercentInput"
          type="number"
          min="0"
          max="100"
          step="any"
          inputmode="decimal"
          :aria-label="t('project.fxFeeShort')"
          class="w-14 bg-transparent text-right text-[11px] font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white sm:w-11"
          @input="handleFxFeeRateChange"
          @keydown.enter.prevent.stop="!fxFeeEnabled && toggleFxFee()"
        />
        <span class="ml-0.5 text-[10px] font-bold text-slate-400">%</span>
      </div>
    </div>
  </div>

  <!-- 已套用費用時顯示於下方的「點一下取消還原」按鈕條 -->
  <button
    v-if="isAnyFeeApplied"
    type="button"
    class="flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100/80 active:scale-[0.99] dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
    @mousedown.prevent
    @click="cancelAllFees"
  >
    <span class="truncate">
      {{
        t('project.feeAppliedTapToCancel', {
          base: formattedFeeBase,
          summary: appliedFeeSummary,
        })
      }}
    </span>
    <span class="inline-flex shrink-0 items-center gap-1 font-bold text-rose-600 dark:text-rose-400">
      <RotateCcw class="h-3 w-3" />
      <span>{{ t('project.feeCancelShort') }}</span>
    </span>
  </button>
  <!-- 手動改動主金額自動解除服務費／刷卡費時的輕量提醒 -->
  <p
    v-else-if="feeAutoClearedNotice"
    class="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
  >
    {{ t('project.feeAutoClearedHint') }}
  </p>
</template>
