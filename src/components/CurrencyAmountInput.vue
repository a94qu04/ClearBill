<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Percent } from 'lucide-vue-next'
import {
  formatGroupedNumberInput,
  getCurrencyDecimals,
  parseGroupedNumberInput,
} from '@/core/currency'
import {
  evaluateAmountExpression,
  hasMathExpression,
} from '@/core/expressionEvaluator'
import type { FeeBreakdown } from '@/schemas/ledgerSchema'
import FeeAddonPopover from '@/components/shared/FeeAddonPopover.vue'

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
  /** 改採浮動展開算式列，避免佔用版面或被小螢幕裁切 */
  floatingMathToolbar?: boolean
  /** 浮動算式列展開方向：'top' 向上浮動（預設，適合表單中下方避免鍵盤遮擋）；'bottom' 向下浮動（適合表單頂部避免被捲動容器裁切） */
  floatingMathPlacement?: 'top' | 'bottom'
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
  floatingMathPlacement: 'top',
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

const inputElRef = ref<HTMLInputElement | null>(null)
const feePopoverRef = ref<InstanceType<typeof FeeAddonPopover> | null>(null)
const isFocused = ref(false)
const feePanelExpanded = ref(false)
const isAnyFeeApplied = ref(false)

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

const currentBaseCandidate = computed<number | null>(() =>
  isExpressionInput.value
    ? evaluatedExpressionValue.value
    : parseGroupedNumberInput(displayValue.value),
)

let lastEmittedModelValue: number | null | undefined = props.modelValue

function emitModelValue(value: number | null) {
  lastEmittedModelValue = value
  emit('update:modelValue', value)
}

function resetFeeState(notifyIfCleared = false, emitUpdate = true) {
  feePopoverRef.value?.resetFeeState(notifyIfCleared, emitUpdate)
}

function handleFeeAmountApplied(nextVal: number) {
  displayValue.value = formatGroupedNumberInput(
    nextVal,
    effectiveAllowDecimals.value,
  )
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

  if (/^\s*-/.test(raw) || /[eE]/.test(raw)) {
    if (target.value !== displayValue.value) {
      target.value = displayValue.value
    }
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
    if (el.value !== replaced) {
      el.value = replaced
    }
    el.focus()
    try {
      el.setSelectionRange(replaced.length, replaced.length)
    } catch {
      // 忽略不支援 selectionRange 之環境
    }
  }
}

function handleCurrencyChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:currency', target.value)
}

const isFloatingMathMode = computed(
  () =>
    props.enableExpression &&
    (props.floatingMathToolbar || props.size === 'sm'),
)

const sizeClasses = computed(() => {
  if (props.size === 'lg') {
    return {
      wrapper: 'rounded-2xl',
      select: 'min-w-[78px] max-w-[116px] sm:max-w-[144px] py-2 pl-2.5 pr-1.5 text-xs font-bold',
      input: 'px-3.5 py-2 text-xl font-bold',
    }
  }
  if (props.size === 'sm') {
    return {
      wrapper: 'rounded-lg',
      select: 'min-w-[76px] max-w-[128px] py-1 pl-2 pr-1 text-[11px] font-bold',
      input: 'px-2.5 py-1 text-sm font-medium',
    }
  }
  return {
    wrapper: 'rounded-xl',
    select: 'min-w-[82px] max-w-[136px] py-2 pl-2 pr-1.5 text-xs font-bold',
    input: 'px-3 py-2 text-base font-bold',
  }
})
</script>

<template>
  <div class="space-y-2">
    <div class="relative">
      <!-- 浮動算式符號列：聚焦或輸入算式時依指定方向浮出，不佔用表單高度 -->
      <div
        v-if="
          isFloatingMathMode &&
          (showMathToolbar || isFocused || isExpressionInput)
        "
        class="absolute right-0 z-30 flex w-max max-w-[calc(100vw-2rem)] items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
        :class="
          floatingMathPlacement === 'bottom'
            ? 'top-full mt-1.5'
            : 'bottom-full mb-1.5'
        "
        @mousedown.prevent
      >
        <button
          v-for="op in (['+', '-', '×', '÷'] as const)"
          :key="`float-${op}`"
          type="button"
          class="inline-flex h-8 min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          @mousedown.prevent
          @touchstart.prevent.stop="appendOperator(op)"
          @click="appendOperator(op)"
        >
          {{ op }}
        </button>
        <button
          v-if="isExpressionInput && evaluatedExpressionValue !== null"
          type="button"
          class="inline-flex h-8 min-w-[34px] items-center justify-center rounded-lg bg-emerald-600 px-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
          @mousedown.prevent
          @touchstart.prevent.stop="commitExpressionIfValid"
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
        <span
          v-else-if="isExpressionInput"
          class="max-w-[110px] truncate pl-1 pr-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
        >
          {{ t('project.expressionIncomplete') }}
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

        <!-- 始終保留手機友善數字鍵盤 inputmode="decimal"，搭配算式按鈕列支援算式 -->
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
            class="inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-sm font-bold text-slate-700 shadow-xs transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @mousedown.prevent
            @touchstart.prevent.stop="appendOperator(op)"
            @click="appendOperator(op)"
          >
            {{ op }}
          </button>
          <button
            v-if="isExpressionInput && evaluatedExpressionValue !== null"
            type="button"
            class="inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg bg-emerald-600 px-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-slate-950"
            @mousedown.prevent
            @touchstart.prevent.stop="commitExpressionIfValid"
            @click="commitExpressionIfValid"
          >
            =
          </button>
        </div>

        <button
          v-if="showServiceFeeButton || showFxFeeButton"
          type="button"
          class="ml-auto inline-flex h-9 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition active:scale-95"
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

      <!-- 算式即時求值預覽（僅於非浮動模式輸入算式時顯示） -->
      <div
        v-if="!isFloatingMathMode && enableExpression && isExpressionInput"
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

      <FeeAddonPopover
        v-if="showServiceFeeButton || showFxFeeButton"
        ref="feePopoverRef"
        v-model:expanded="feePanelExpanded"
        :fee-breakdown="feeBreakdown"
        :show-service-fee-button="showServiceFeeButton"
        :show-fx-fee-button="showFxFeeButton"
        :effective-allow-decimals="effectiveAllowDecimals"
        :target-decimals="targetDecimals"
        :current-base-candidate="currentBaseCandidate"
        @update:fee-breakdown="emit('update:feeBreakdown', $event)"
        @apply-amount="handleFeeAmountApplied"
        @active-change="isAnyFeeApplied = $event"
      />
    </div>
  </div>
</template>
