<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Wallet } from 'lucide-vue-next'
import type { ProjectMember, SplitMode } from '@/schemas/ledgerSchema'
import { snapWeightToHalfStep } from '@/core/ledgerHelpers'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'

export interface SplitMemberRowState {
  customAmount: number | null
  isIncludedInRemainder: boolean
  weight: number
  percent: number | null
}

defineProps<{
  members: ProjectMember[]
  mode: SplitMode
  currency: string
  memberStateMap: Record<string, SplitMemberRowState>
  shareByMemberId: Record<string, number>
}>()

const emit = defineEmits<{
  (e: 'updateCustomAmount', payload: { memberId: string; amount: number | null }): void
  (e: 'stepWeight', payload: { memberId: string; delta: number }): void
  (e: 'updateWeight', payload: { memberId: string; weight: number }): void
  (e: 'weightAdjusted', value: number): void
  (e: 'updatePercent', payload: { memberId: string; percent: number | null }): void
  (e: 'toggleRemainder', payload: { memberId: string; checked: boolean }): void
}>()

const { t } = useI18n()

function parseNumericInput(raw: string): number | null {
  if (raw.trim() === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

function commitWeightInput(memberId: string, inputEl: HTMLInputElement) {
  const parsed = parseNumericInput(inputEl.value)
  const { value: snapped, adjusted } = snapWeightToHalfStep(parsed ?? 0)
  emit('updateWeight', { memberId, weight: snapped })
  inputEl.value = String(snapped)
  if (adjusted) {
    emit('weightAdjusted', snapped)
  }
}
</script>

<template>
  <!-- 成員分攤清單（改用真實頭像 MemberAvatar ＋ 緊湊單列防爆版） -->
  <ul class="divide-y divide-slate-100 dark:divide-slate-800">
    <li
      v-for="member in members"
      :key="member.id"
      class="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0"
    >
      <div class="flex min-w-0 max-w-[140px] items-center gap-2 sm:max-w-[180px]">
        <span
          v-if="member.isPool"
          class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white"
        >
          <Wallet class="h-3.5 w-3.5" />
        </span>
        <MemberAvatar
          v-else
          :name="member.name"
          :color="member.avatarColor"
          :text="member.avatarText"
          :image="member.avatarImage"
          size="xs"
        />
        <span class="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
          {{ member.name }}
        </span>
      </div>

      <div class="flex flex-1 flex-wrap items-center justify-end gap-2">
        <!-- 平均分攤模式（整合指定金額＋剩餘均攤） -->
        <CurrencyAmountInput
          v-if="mode === 'equal' || mode === 'custom_plus_equal'"
          :model-value="memberStateMap[member.id]?.customAmount ?? null"
          :currency="currency"
          enable-expression
          size="sm"
          :placeholder="t('split.customAmountPlaceholder')"
          class="w-28 sm:w-32"
          @update:model-value="
            emit('updateCustomAmount', { memberId: member.id, amount: $event })
          "
        />

        <!-- 份數比例模式（可按 - / + 步進 0.5 或直接輸入份數） -->
        <div
          v-else-if="mode === 'weight'"
          class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
        >
          <button
            type="button"
            class="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="emit('stepWeight', { memberId: member.id, delta: -0.5 })"
          >
            −
          </button>
          <input
            :value="memberStateMap[member.id]?.weight ?? 0"
            type="number"
            min="0"
            step="0.5"
            inputmode="decimal"
            class="w-16 bg-white py-1 text-center text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white sm:w-12"
            @input="
              emit('updateWeight', {
                memberId: member.id,
                weight: Math.max(0, parseNumericInput(($event.target as HTMLInputElement).value) ?? 0),
              })
            "
            @change="commitWeightInput(member.id, $event.target as HTMLInputElement)"
            @blur="commitWeightInput(member.id, $event.target as HTMLInputElement)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <button
            type="button"
            class="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
            @click="emit('stepWeight', { memberId: member.id, delta: 0.5 })"
          >
            +
          </button>
        </div>

        <!-- 百分比模式 -->
        <div
          v-else-if="mode === 'percentage'"
          class="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
        >
          <input
            :value="memberStateMap[member.id]?.percent ?? ''"
            type="number"
            min="0"
            max="100"
            step="any"
            inputmode="decimal"
            class="w-20 bg-transparent px-2 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white sm:w-16"
            @input="
              emit('updatePercent', {
                memberId: member.id,
                percent: parseNumericInput(($event.target as HTMLInputElement).value),
              })
            "
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <span class="pr-2 text-[11px] font-bold text-slate-400">%</span>
        </div>

        <label
          v-if="mode === 'equal' || mode === 'custom_plus_equal'"
          class="inline-flex cursor-pointer select-none items-center justify-center rounded-lg border p-1.5 transition"
          :class="
            memberStateMap[member.id]?.isIncludedInRemainder
              ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/60'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'
          "
        >
          <input
            :checked="memberStateMap[member.id]?.isIncludedInRemainder ?? false"
            :aria-label="t('split.includeInEqual')"
            type="checkbox"
            class="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800"
            @change="
              emit('toggleRemainder', {
                memberId: member.id,
                checked: ($event.target as HTMLInputElement).checked,
              })
            "
          />
        </label>

        <div class="min-w-[74px] text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          <MoneyText
            :amount="shareByMemberId[member.id] ?? 0"
            :currency="currency"
          />
        </div>
      </div>
    </li>
  </ul>
</template>
