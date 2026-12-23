<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCurrencyParts } from '@/core/currency'

interface Props {
  amount: number
  currency: string
  /** 選填：於金額前加上正負號（如 '+' 或 '-'） */
  prefix?: string
  /** 選填：讓幣別文字與金額數字維持相同字級 */
  sameSizeCurrency?: boolean
  /** 選填：將負號置於幣別符號之前（例如 -NT$100） */
  signBeforeCurrency?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  prefix: '',
  sameSizeCurrency: true,
  signBeforeCurrency: false,
})

const { locale } = useI18n()

const isMinusPrefix = computed(
  () => props.prefix === '-' || props.prefix === '−',
)

const isNegativeAmount = computed(
  () => props.amount < 0 || isMinusPrefix.value,
)

const leadingPrefix = computed(() => {
  if (props.signBeforeCurrency && isNegativeAmount.value) {
    return isMinusPrefix.value ? props.prefix : '-'
  }
  return isMinusPrefix.value ? '' : props.prefix
})

const parts = computed(() => {
  if (props.signBeforeCurrency && isNegativeAmount.value) {
    return formatCurrencyParts(
      Math.abs(props.amount),
      props.currency,
      locale.value,
    )
  }
  const effectiveAmount =
    isMinusPrefix.value && props.amount > 0 ? -props.amount : props.amount
  const rawParts = formatCurrencyParts(
    effectiveAmount,
    props.currency,
    locale.value,
  )
  // 若外部傳入 prefix="-" 但 amount === 0，仍將 "-" 置於幣別後、金額前
  if (isMinusPrefix.value && props.amount === 0) {
    const currencyIdx = rawParts.findIndex((p) => p.type === 'currency')
    if (currencyIdx !== -1) {
      let insertIdx = currencyIdx + 1
      while (
        insertIdx < rawParts.length &&
        rawParts[insertIdx].type === 'text' &&
        /^\s+$/.test(rawParts[insertIdx].value)
      ) {
        insertIdx += 1
      }
      return [
        ...rawParts.slice(0, insertIdx),
        { type: 'text' as const, value: '-' },
        ...rawParts.slice(insertIdx),
      ]
    }
    return [{ type: 'text' as const, value: '-' }, ...rawParts]
  }
  return rawParts
})
</script>

<template>
  <span class="inline whitespace-nowrap tabular-nums">
    <span v-if="leadingPrefix">{{ leadingPrefix }}</span>
    <template v-for="(part, idx) in parts" :key="idx">
      <span
        v-if="part.type === 'currency'"
        :class="
          sameSizeCurrency
            ? ''
            : 'text-[0.5em] font-semibold leading-none tracking-tight opacity-85'
        "
      >{{ part.value }}</span>
      <span v-else>{{ part.value }}</span>
    </template>
  </span>
</template>
