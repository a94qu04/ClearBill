<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Percent, RotateCcw } from 'lucide-vue-next'
import {
  formatGroupedNumberInput,
  getCurrencyDecimals,
  parseGroupedNumberInput,
} from '@/core/currency'
import {
  evaluateAmountExpression,
  hasMathExpression,
} from '@/core/expressionEvaluator'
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
  modelValue: number | null
  feeBreakdown?: FeeBreakdown | null
  currency?: string
  currencies?: string[]
  currencyLabels?: Record<string, string>
  showCurrencySelect?: boolean
  allowDecimals?: boolean
  maxDecimals?: number
  enableExpression?: boolean
  showServiceFeeButton?: boolean
  showFxFeeButton?: boolean
  showMathToolbar?: boolean
  /** 於窄欄位（如多人墊付／指定金額）改採向上浮動算式列，避免小螢幕被裁切或鍵盤遮擋 */
  floatingMathToolbar?: boolean
  placeholder?: string
  size?: 'sm' | 'md' | 'lg'
  autofocus?: boolean
  align?: 'left' | 'right'
}

const props = withDefaults(defineProps<Props>(), {
  feeBreakdown: null,
  currency: 'TWD',
  currencies: undefined,
  currencyLabels: undefined,
  showCurrencySelect: false,
  allowDecimals: undefined,
  maxDecimals: 4,
  enableExpression: false,
  showServiceFeeButton: false,
  showFxFeeButton: false,
  showMathToolbar: false,
  floatingMathToolbar: false,
  placeholder: '0',
  size: 'md',
  autofocus: false,
  align: 'right',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: number | null): void
  (e: 'update:feeBreakdown', value: FeeBreakdown | null): void
  (e: 'update:currency', value: string): void
}>()

const { t } = useI18n()

const savedRates = loadSavedFeeRates()
const inputElRef = ref<HTMLInputElement | null>(null)
const isFocused = ref(false)

/** 可反悔的加成原價基數與各自獨立的開關／自訂百分比（可分開或同時疊加套用） */
const feeBase = ref<number | null>(null)
const serviceFeeEnabled = ref(false)
const fxFeeEnabled = ref(false)
const feePanelExpanded = ref(false)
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

const effectiveAllowDecimals = computed(() => {
  if (props.allowDecimals !== undefined) return props.allowDecimals
  return getCurrencyDecimals(props.currency) > 0
})

const targetDecimals = computed(() =>
  effectiveAllowDecimals.value ? Math.max(2, getCurrencyDecimals(props.currency)) : 0,
)

const displayValue = ref(
  props.modelValue !== null && props.modelValue !== undefined
    ? formatGroupedNumberInput(
        props.modelValue,
        effectiveAllowDecimals.value,
        props.maxDecimals,
      )
    : '',
)

const isExpressionInput = computed(
  () => props.enableExpression && hasMathExpression(displayValue.value),
)

const evaluatedExpressionValue = computed<number | null>(() => {
  if (!isExpressionInput.value) return null
  return evaluateAmountExpression(displayValue.value, targetDecimals.value)
})

const formattedExpressionPreview = computed(() => {
  if (evaluatedExpressionValue.value === null) return ''
  return formatGroupedNumberInput(
    evaluatedExpressionValue.value,
    effectiveAllowDecimals.value,
  )
})

const formattedFeeBase = computed(() => {
  if (feeBase.value === null) return ''
  return formatGroupedNumberInput(feeBase.value, effectiveAllowDecimals.value)
})

const isAnyFeeApplied = computed(
  () => feeBase.value !== null && (serviceFeeEnabled.value || fxFeeEnabled.value),
)

const hasPositiveInput = computed(() => {
  if (isAnyFeeApplied.value) return true
  const val = isExpressionInput.value
    ? evaluatedExpressionValue.value
    : parseGroupedNumberInput(displayValue.value)
  return val !== null && val > 0
})

const appliedFeeSummary = computed(() => {
  const parts: string[] = []
  const s = serviceFeeEnabled.value && parsedServiceFeePercent.value > 0 ? parsedServiceFeePercent.value : null
  const f = fxFeeEnabled.value && parsedFxFeePercent.value > 0 ? parsedFxFeePercent.value : null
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

let lastEmittedModelValue: number | null | undefined = props.modelValue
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

function emitModelValue(value: number | null) {
  lastEmittedModelValue = value
  emit('update:modelValue', value)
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
  feePanelExpanded.value = true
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
    displayValue.value = formatGroupedNumberInput(
      original,
      effectiveAllowDecimals.value,
    )
    emitFeeBreakdown(null)
    emitModelValue(original)
    return
  }

  const nextVal = applyPercentFees(
    feeBase.value,
    serviceFeeEnabled.value ? parsedServiceFeePercent.value : null,
    fxFeeEnabled.value ? parsedFxFeePercent.value : null,
    targetDecimals.value,
  )
  displayValue.value = formatGroupedNumberInput(
    nextVal,
    effectiveAllowDecimals.value,
  )
  emitFeeBreakdown(buildCurrentFeeBreakdown())
  emitModelValue(nextVal)
}

watch(
  () => [props.modelValue, effectiveAllowDecimals.value] as const,
  ([nextVal, allowDec], [, prevAllowDec]) => {
    if (nextVal === null || nextVal === undefined) {
      // 使用者剛輸入不完整算式（例如 "100+"）所 emit 的 null，必須保留輸入框內容不可清空
      if (
        lastEmittedModelValue === null &&
        isExpressionInput.value &&
        evaluatedExpressionValue.value === null
      ) {
        return
      }
      lastEmittedModelValue = null
      resetFeeState(false, false)
      if (displayValue.value !== '') {
        displayValue.value = ''
      }
      return
    }
    // 切換至零小數幣別（如 USD -> TWD/JPY）時，強制將殘留小數四捨五入並回寫
    if (prevAllowDec === true && allowDec === false && !Number.isInteger(nextVal)) {
      const rounded = Math.round(nextVal)
      resetFeeState()
      displayValue.value = formatGroupedNumberInput(rounded, false, 0)
      emitModelValue(rounded)
      return
    }
    const currentParsed = isExpressionInput.value
      ? evaluatedExpressionValue.value
      : parseGroupedNumberInput(displayValue.value)
    if (currentParsed !== nextVal || (allowDec === false && displayValue.value.includes('.'))) {
      lastEmittedModelValue = nextVal
      // 若外部同時提供了對應此筆交易的 feeBreakdown（例如開啟編輯視窗），保留還原的費用狀態
      if (!props.feeBreakdown) {
        resetFeeState(false, false)
      }
      displayValue.value = formatGroupedNumberInput(
        nextVal,
        allowDec,
        props.maxDecimals,
      )
    }
  },
)

function handleInput(event: Event) {
  const target = event.target as HTMLInputElement
  const raw = target.value
  // 手動修改主金額時自動解除加成鎖定，若先前已勾選費用則明確提示使用者避免漏算
  resetFeeState(true)

  if (props.enableExpression && hasMathExpression(raw)) {
    const sanitized = raw.replace(/[^\d.,+\-*/()%×÷＋－（）％xX\s]/g, '')
    displayValue.value = sanitized
    if (target.value !== sanitized) {
      target.value = sanitized
    }
    const evaluated = evaluateAmountExpression(sanitized, targetDecimals.value)
    emitModelValue(evaluated)
    return
  }

  const formatted = formatGroupedNumberInput(
    raw,
    effectiveAllowDecimals.value,
    props.maxDecimals,
  )
  displayValue.value = formatted
  if (target.value !== formatted) {
    target.value = formatted
  }
  const parsed = parseGroupedNumberInput(formatted)
  emitModelValue(parsed)
}

function commitExpressionIfValid() {
  if (!isExpressionInput.value) return
  const result = evaluatedExpressionValue.value
  if (result !== null) {
    const formatted = formatGroupedNumberInput(
      result,
      effectiveAllowDecimals.value,
      props.maxDecimals,
    )
    displayValue.value = formatted
    if (inputElRef.value && inputElRef.value.value !== formatted) {
      inputElRef.value.value = formatted
    }
    emitModelValue(result)
  }
}

function handleBlur() {
  isFocused.value = false
  commitExpressionIfValid()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && isExpressionInput.value) {
    event.preventDefault()
    commitExpressionIfValid()
  }
}

function appendOperator(op: '+' | '-' | '×' | '÷') {
  if (!props.enableExpression) return
  resetFeeState(true)
  const current = displayValue.value.trim()
  if (!current) return

  // 若尾端已是運算子，直接替換避免出現 "100+×"
  const replaced = /[+\-×÷*/]$/.test(current)
    ? `${current.slice(0, -1)}${op}`
    : `${current}${op}`

  displayValue.value = replaced
  const evaluated = evaluateAmountExpression(replaced, targetDecimals.value)
  emitModelValue(evaluated)
  const el = inputElRef.value
  if (el) {
    el.focus()
    try {
      el.setSelectionRange(replaced.length, replaced.length)
    } catch {
      // 忽略不支援 selectionRange 之環境
    }
  }
}

function ensureFeeBase(): boolean {
  if (feeBase.value !== null) return true
  const currentVal = isExpressionInput.value
    ? evaluatedExpressionValue.value
    : parseGroupedNumberInput(displayValue.value)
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

function handleCurrencyChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:currency', target.value)
}

const isFloatingMathMode = computed(
  () =>
    props.enableExpression &&
    !props.showServiceFeeButton &&
    !props.showFxFeeButton &&
    (props.floatingMathToolbar || props.size === 'sm'),
)

const sizeClasses = computed(() => {
  if (props.size === 'lg') {
    return {
      wrapper: 'rounded-2xl',
      select: 'min-w-[86px] max-w-[144px] py-3 pl-2.5 pr-1.5 text-xs font-bold',
      input: 'px-3.5 py-3 text-xl font-bold',
    }
  }
  if (props.size === 'sm') {
    return {
      wrapper: 'rounded-lg',
      select: 'min-w-[76px] max-w-[128px] py-1.5 pl-2 pr-1 text-[11px] font-bold',
      input: 'px-2.5 py-1.5 text-sm font-medium',
    }
  }
  return {
    wrapper: 'rounded-xl',
    select: 'min-w-[82px] max-w-[136px] py-2.5 pl-2 pr-1.5 text-xs font-bold',
    input: 'px-3 py-2.5 text-base font-bold',
  }
})
</script>

<template>
  <div class="relative space-y-2">
    <!-- 窄欄位／小尺寸輸入框專用：向上浮動展開完整算式符號列，避免小螢幕被外框裁切或手機鍵盤遮住 -->
    <div
      v-if="
        isFloatingMathMode &&
        (showMathToolbar || isFocused || isExpressionInput)
      "
      class="absolute bottom-full right-0 z-30 mb-1.5 flex w-max max-w-[calc(100vw-2rem)] items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
      @mousedown.prevent
      @touchstart.prevent
    >
      <button
        v-for="op in (['+', '-', '×', '÷'] as const)"
        :key="`float-${op}`"
        type="button"
        class="inline-flex h-8 min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        @mousedown.prevent
        @touchstart.prevent
        @click="appendOperator(op)"
      >
        {{ op }}
      </button>
      <button
        v-if="isExpressionInput && evaluatedExpressionValue !== null"
        type="button"
        class="inline-flex h-8 min-w-[34px] items-center justify-center rounded-lg bg-emerald-600 px-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
        @mousedown.prevent
        @touchstart.prevent
        @click="commitExpressionIfValid"
      >
        =
      </button>
      <span
        v-if="isExpressionInput && evaluatedExpressionValue !== null"
        class="max-w-[96px] truncate pl-1 pr-1.5 text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
      >
        {{ formattedExpressionPreview }}
      </span>
    </div>

    <div
      class="flex items-stretch overflow-hidden border border-slate-200 bg-slate-50 transition focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:focus-within:bg-slate-950"
      :class="sizeClasses.wrapper"
    >
      <select
        v-if="showCurrencySelect && currencies && currencies.length > 0"
        :value="currency"
        class="max-w-[140px] shrink-0 truncate border-r border-slate-200 bg-slate-100/80 text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200"
        :class="sizeClasses.select"
        @change="handleCurrencyChange"
      >
        <option v-for="code in currencies" :key="code" :value="code">
          {{ currencyLabels?.[code] ?? code }}
        </option>
      </select>

      <!-- 始終保留手機友善數字鍵盤 inputmode="decimal"，搭配下方迷你運算按鈕列支援算式 -->
      <input
        ref="inputElRef"
        :value="displayValue"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :autofocus="autofocus"
        :placeholder="placeholder"
        class="min-w-0 flex-1 bg-transparent tabular-nums text-slate-900 placeholder-slate-400 focus:outline-none dark:text-white dark:placeholder-slate-500"
        :class="[
          sizeClasses.input,
          align === 'right' ? 'text-right' : 'text-left',
        ]"
        @focus="isFocused = true"
        @input="handleInput"
        @blur="handleBlur"
        @keydown="handleKeydown"
      />
    </div>

    <!-- 同一排整合：加減乘除算式按鈕 ＋ 服務費／刷卡費按需展開膠囊 -->
    <div
      v-if="
        (!isFloatingMathMode &&
          enableExpression &&
          (showMathToolbar || isFocused || isExpressionInput)) ||
        showServiceFeeButton ||
        showFxFeeButton
      "
      class="space-y-1.5"
    >
      <div class="flex flex-wrap items-center justify-between gap-1.5 px-0.5">
        <div
          v-if="
            !isFloatingMathMode &&
            enableExpression &&
            (showMathToolbar || isFocused || isExpressionInput)
          "
          class="flex items-center gap-1"
        >
          <button
            v-for="op in (['+', '-', '×', '÷'] as const)"
            :key="op"
            type="button"
            class="inline-flex h-7 min-w-[30px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @mousedown.prevent
            @click="appendOperator(op)"
          >
            {{ op }}
          </button>
          <button
            v-if="isExpressionInput && evaluatedExpressionValue !== null"
            type="button"
            class="inline-flex h-7 items-center justify-center rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
            @mousedown.prevent
            @click="commitExpressionIfValid"
          >
            =
          </button>
        </div>

        <button
          v-if="showServiceFeeButton || showFxFeeButton"
          type="button"
          class="ml-auto inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition active:scale-95"
          :class="
            isAnyFeeApplied
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
              : feePanelExpanded
                ? 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100'
                : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:text-emerald-300'
          "
          @mousedown.prevent
          @click="feePanelExpanded = !feePanelExpanded"
        >
          <Percent class="h-3 w-3 shrink-0" />
          <span>{{ t('project.feePanelToggle') }}</span>
          <ChevronDown
            class="h-3 w-3 shrink-0 transition-transform duration-200"
            :class="feePanelExpanded ? 'rotate-180' : ''"
          />
        </button>
      </div>

      <!-- 算式即時求值預覽（僅於輸入算式時顯示） -->
      <div
        v-if="enableExpression && isExpressionInput"
        class="px-0.5 text-right text-[11px]"
      >
        <span
          v-if="evaluatedExpressionValue !== null"
          class="font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
        >
          = {{ formattedExpressionPreview }}
        </span>
        <span
          v-else
          class="font-medium text-amber-600 dark:text-amber-400"
        >
          {{ t('project.expressionIncomplete') }}
        </span>
      </div>

      <div
        v-if="(showServiceFeeButton || showFxFeeButton) && feePanelExpanded"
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
    </div>
  </div>
</template>
