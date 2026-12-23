<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Users, Wallet } from 'lucide-vue-next'
import type { ProjectMember } from '@/schemas/ledgerSchema'
import {
  formatCurrencyAmount,
  fromMinorUnits,
  toMinorUnits,
} from '@/core/currency'
import CurrencyAmountInput from '@/components/CurrencyAmountInput.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MemberPillPicker from '@/components/split/MemberPillPicker.vue'

interface Props {
  members: ProjectMember[]
  currency: string
  totalAmount: number
  paidTotal: number
  payerId: string
  isMultiPayer: boolean
  selectedPayerIds: string[]
  multiPayerAmounts: Record<string, number | null>
  isRefund?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isRefund: false,
})

const emit = defineEmits<{
  (e: 'update:payerId', value: string): void
  (e: 'update:isMultiPayer', value: boolean): void
  (e: 'update:selectedPayerIds', value: string[]): void
  (
    e: 'update:memberAmount',
    payload: { memberId: string; amount: number | null },
  ): void
}>()

const { t, locale } = useI18n()

const selectedSinglePayer = computed(
  () => props.members.find((m) => m.id === props.payerId) ?? props.members[0] ?? null,
)

const selectedPayerSet = computed(() => new Set(props.selectedPayerIds))

const selectedPayerMembers = computed(() =>
  props.members.filter((m) => selectedPayerSet.value.has(m.id)),
)

function handleSelectSinglePayer(event: Event) {
  const nextId = (event.target as HTMLSelectElement).value
  if (nextId) {
    emit('update:payerId', nextId)
  }
}

function fmt(amount: number): string {
  return formatCurrencyAmount(amount, props.currency, locale.value)
}

function setMultiPayerMode(nextIsMulti: boolean) {
  if (nextIsMulti === props.isMultiPayer) return
  if (nextIsMulti) {
    const defaultId = props.members.some((m) => m.id === props.payerId)
      ? props.payerId
      : props.members[0]?.id ?? ''
    for (const member of props.members) {
      if (member.id !== defaultId && props.multiPayerAmounts[member.id] != null) {
        emit('update:memberAmount', { memberId: member.id, amount: null })
      }
    }
    emit('update:selectedPayerIds', defaultId ? [defaultId] : [])
    if (defaultId && props.totalAmount > 0 && !(props.multiPayerAmounts[defaultId] ?? 0)) {
      emit('update:memberAmount', {
        memberId: defaultId,
        amount: props.totalAmount,
      })
    }
  } else {
    // 切回單人墊付時自動以墊付金額最高者作為主墊付人
    const topPayer = props.members
      .map((m) => ({ id: m.id, amt: props.multiPayerAmounts[m.id] ?? 0 }))
      .sort((a, b) => b.amt - a.amt)[0]
    if (topPayer && topPayer.amt > 0) {
      emit('update:payerId', topPayer.id)
    } else if (props.selectedPayerIds[0]) {
      emit('update:payerId', props.selectedPayerIds[0])
    }
  }
  emit('update:isMultiPayer', nextIsMulti)
}

function togglePayerMember(memberId: string) {
  if (selectedPayerSet.value.has(memberId)) {
    emit(
      'update:selectedPayerIds',
      props.selectedPayerIds.filter((id) => id !== memberId),
    )
    if (props.multiPayerAmounts[memberId] != null) {
      emit('update:memberAmount', { memberId, amount: null })
    }
  } else {
    emit('update:selectedPayerIds', [...props.selectedPayerIds, memberId])
  }
}

function selectAllPayers() {
  emit(
    'update:selectedPayerIds',
    props.members.map((m) => m.id),
  )
}

function selectNonePayers() {
  emit('update:selectedPayerIds', [])
  for (const member of props.members) {
    if (props.multiPayerAmounts[member.id] != null) {
      emit('update:memberAmount', { memberId: member.id, amount: null })
    }
  }
}

function fillRemainingToPayer(memberId: string) {
  if (props.totalAmount <= 0) return
  const totalUnits = toMinorUnits(props.totalAmount, props.currency)
  let othersUnits = 0
  for (const member of props.members) {
    if (member.id === memberId) continue
    const val = props.multiPayerAmounts[member.id] ?? 0
    if (val > 0) {
      othersUnits += toMinorUnits(val, props.currency)
    }
  }
  const remainUnits = Math.max(0, totalUnits - othersUnits)
  emit('update:memberAmount', {
    memberId,
    amount:
      remainUnits > 0 ? fromMinorUnits(remainUnits, props.currency) : null,
  })
}
</script>

<template>
  <!-- 墊付人區塊（常駐顯示不收合；單人下拉選單置於墊付人與單人／多人切換按鈕中間） -->
  <div class="space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div
        class="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
      >
        <Users class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{{ isRefund ? t('split.receiverLabel') : t('split.payerLabel') }}</span>
      </div>

      <!-- 單人墊付：下拉式選單置於同排中間 -->
      <div
        v-if="!isMultiPayer"
        class="relative flex min-w-0 flex-1 items-center"
      >
        <span
          v-if="selectedSinglePayer"
          class="pointer-events-none absolute left-2 z-10 inline-flex items-center"
        >
          <span
            v-if="selectedSinglePayer.isPool"
            class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white"
          >
            <Wallet class="h-2.5 w-2.5" />
          </span>
          <MemberAvatar
            v-else
            :name="selectedSinglePayer.name"
            :color="selectedSinglePayer.avatarColor"
            :text="selectedSinglePayer.avatarText"
            :image="selectedSinglePayer.avatarImage"
            size="xxs"
          />
        </span>
        <select
          :value="payerId"
          :aria-label="isRefund ? t('split.receiverLabel') : t('split.payerLabel')"
          class="w-full min-w-0 cursor-pointer appearance-none truncate rounded-full border border-slate-200 bg-slate-50 py-1 pr-6 text-xs font-semibold text-slate-800 transition focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-400"
          :class="selectedSinglePayer ? 'pl-7' : 'pl-2.5'"
          @change="handleSelectSinglePayer"
        >
          <option
            v-for="member in members"
            :key="`single-payer-opt-${member.id}`"
            :value="member.id"
          >
            {{ member.name }}
          </option>
        </select>
        <ChevronDown
          class="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
        />
      </div>

      <!-- 單人墊付 / 多人墊付（退款時為單人收款 / 多人收款）兩顆同時顯示，選取項目填滿 -->
      <div
        role="group"
        :aria-label="isRefund ? t('split.receiverLabel') : t('split.payerLabel')"
        class="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 p-0.5 dark:bg-slate-800"
      >
        <button
          type="button"
          :aria-pressed="!isMultiPayer"
          class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold transition"
          :class="
            !isMultiPayer
              ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="setMultiPayerMode(false)"
        >
          {{ isRefund ? t('split.singleReceiverMode') : t('split.singlePayerMode') }}
        </button>
        <button
          type="button"
          :aria-pressed="isMultiPayer"
          class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold transition"
          :class="
            isMultiPayer
              ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500 dark:text-slate-950'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          "
          @click="setMultiPayerMode(true)"
        >
          {{ isRefund ? t('split.multiReceiverMode') : t('split.multiPayerMode') }}
        </button>
      </div>
    </div>

    <!-- 多人墊付膠囊選取與已選成員金額輸入列 -->
    <div
      v-if="isMultiPayer"
      class="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
    >
      <MemberPillPicker
        :members="members"
        :selected-ids="selectedPayerIds"
        :label="isRefund ? t('split.receiverLabel') : t('split.payerLabel')"
        collapsible
        prioritize-selected
        @toggle="togglePayerMember"
        @select-all="selectAllPayers"
        @select-none="selectNonePayers"
      />

      <div
        v-if="selectedPayerMembers.length > 0"
        class="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800"
      >
        <div
          class="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          <span>{{ isRefund ? t('split.multiReceiverHint') : t('split.multiPayerHint') }}</span>
          <span class="tabular-nums font-semibold">
            {{ fmt(paidTotal) }} / {{ fmt(totalAmount) }}
          </span>
        </div>

        <div
          v-for="member in selectedPayerMembers"
          :key="`payer-${member.id}`"
          class="flex items-center justify-between gap-2"
        >
          <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-full"
              :style="{ backgroundColor: member.avatarColor || '#10b981' }"
            />
            <span
              class="truncate text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {{ member.name }}
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <CurrencyAmountInput
              :model-value="multiPayerAmounts[member.id] ?? null"
              :currency="currency"
              enable-expression
              size="sm"
              placeholder="0"
              class="w-28"
              @update:model-value="
                emit('update:memberAmount', {
                  memberId: member.id,
                  amount: $event,
                })
              "
            />
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              @click="fillRemainingToPayer(member.id)"
            >
              {{ t('split.fillRemaining') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
