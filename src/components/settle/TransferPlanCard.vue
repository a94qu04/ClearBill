<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Coins, Copy, Wallet } from 'lucide-vue-next'
import BaseButton from '@/components/ui/BaseButton.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import SegmentedTabs from '@/components/ui/SegmentedTabs.vue'
import type { SegmentedTabOption } from '@/components/ui/SegmentedTabs.vue'
import type { Project, ProjectMember } from '@/schemas/ledgerSchema'
import type { SettlementTransfer } from '@/core/settleUpEngine'
import { isPoolMemberId } from '@/core/poolFund'
import { formatCurrencyNumber } from '@/core/currency'
import { useClipboardShare } from '@/composables/useClipboardShare'

interface Props {
  project: Project
  filterMembers: ProjectMember[]
  selectedMemberIds: string[]
  effectiveTransfers: SettlementTransfer[]
  visibleTransfers: SettlementTransfer[]
  isCrossCurrencySettlement: boolean
  settlementToBaseRate: number | null
  hasPoolBalances: boolean
  transferPlanMode: 'min_transfers' | 'hub'
  resolvedHubMemberId: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:transferPlanMode', mode: 'min_transfers' | 'hub'): void
  (e: 'update:hubMemberId', memberId: string): void
  (e: 'update:selectedMemberIds', ids: string[]): void
  (e: 'openPoolCollect'): void
  (
    e: 'recordPayment',
    payload: {
      fromMemberId: string
      toMemberId: string
      amount: number
      currency: string
    },
  ): void
  (e: 'toast', message: string): void
}>()

const { t, locale } = useI18n()
const { copyText } = useClipboardShare()

const planModeOptions = computed<SegmentedTabOption<'min_transfers' | 'hub'>[]>(
  () => [
    { value: 'min_transfers', label: t('settle.planModeMin') },
    { value: 'hub', label: t('settle.planModeHub') },
  ],
)

const selectedMemberIdSet = computed(() => new Set(props.selectedMemberIds))

const isAllFilterMembersSelected = computed(() => {
  if (props.filterMembers.length === 0) return true
  return props.filterMembers.every((m) => selectedMemberIdSet.value.has(m.id))
})

function toggleFilterMember(memberId: string) {
  if (isAllFilterMembersSelected.value && props.filterMembers.length > 1) {
    emit('update:selectedMemberIds', [memberId])
    return
  }
  const next = new Set(props.selectedMemberIds)
  if (next.has(memberId)) {
    next.delete(memberId)
  } else {
    next.add(memberId)
  }
  emit('update:selectedMemberIds', Array.from(next))
}

function toggleSelectAllFilterMembers() {
  if (isAllFilterMembersSelected.value) {
    emit('update:selectedMemberIds', [])
  } else {
    emit(
      'update:selectedMemberIds',
      props.filterMembers.map((m) => m.id),
    )
  }
}

function fmtNum(amount: number, currency: string): string {
  return formatCurrencyNumber(amount, currency, locale.value)
}

function convertSettleAmountToBase(amount: number): number | null {
  const rate = props.settlementToBaseRate
  if (rate === null || !Number.isFinite(rate) || rate <= 0) return null
  return amount * rate
}

function getMemberName(memberId: string): string {
  const found = props.project.members.find((m) => m.id === memberId)
  if (found) return found.name
  if (isPoolMemberId(memberId)) return t('pool.defaultName')
  return memberId
}

function getMemberColor(memberId: string): string {
  return (
    props.project.members.find((m) => m.id === memberId)?.avatarColor ??
    '#10b981'
  )
}

function getMemberPaymentInfo(memberId: string): string {
  return (
    props.project.members.find((m) => m.id === memberId)?.paymentInfo?.trim() ??
    ''
  )
}

async function copyPaymentInfo(memberId: string) {
  const info = getMemberPaymentInfo(memberId)
  if (!info) return
  const copied = await copyText(info)
  emit(
    'toast',
    copied ? t('profile.paymentInfoCopiedToast') : t('share.failedToast'),
  )
}
</script>

<template>
  <section class="space-y-3 rounded-2xl bg-[var(--surface-card)] p-4 shadow-sm">
    <!-- 頂部平行列：待轉帳結算 ＋ 最少轉帳／集中收付 -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
        <span class="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <Coins class="h-3.5 w-3.5" />
        </span>
        <span>{{ t('settle.suggestionsTitle') }}</span>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-1.5">
        <SegmentedTabs
          v-if="effectiveTransfers.length > 0"
          :model-value="transferPlanMode"
          :options="planModeOptions"
          size="sm"
          :full-width="false"
          @update:model-value="emit('update:transferPlanMode', $event)"
        />

        <!-- 僅於尚未建立公費袋且無待轉帳時於此顯示「收公費」入口 -->
        <button
          v-if="!hasPoolBalances && effectiveTransfers.length === 0"
          type="button"
          class="touch-hit-expand inline-flex min-h-[32px] items-center gap-1 rounded-full bg-teal-500/12 px-3 py-1 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 dark:bg-teal-400/15 dark:text-teal-300"
          @click="emit('openPoolCollect')"
        >
          <Wallet class="h-3.5 w-3.5" />
          <span>{{ t('pool.collectButtonShort') }}</span>
        </button>
      </div>
    </div>

    <!-- 成員圓圈複選篩選列（與消費結構統計相同模式）＋ 收公費入口（未建立公費袋時） -->
    <div v-if="effectiveTransfers.length > 0" class="space-y-2">
      <div
        v-if="filterMembers.length > 0 || !hasPoolBalances"
        class="flex flex-wrap items-center justify-between gap-2"
      >
        <div
          v-if="filterMembers.length > 0"
          class="flex flex-wrap items-center gap-1.5"
        >
          <div class="flex flex-wrap items-center gap-1">
            <button
              v-for="m in filterMembers"
              :key="m.id"
              type="button"
              :title="m.name"
              :aria-label="m.name"
              :aria-pressed="selectedMemberIdSet.has(m.id)"
              class="rounded-full transition active:scale-95"
              :class="
                selectedMemberIdSet.has(m.id)
                  ? 'ring-2 ring-emerald-500 ring-offset-1 ring-offset-white dark:ring-emerald-400 dark:ring-offset-[#1C1C1E]'
                  : 'opacity-35 grayscale hover:opacity-70'
              "
              @click="toggleFilterMember(m.id)"
            >
              <MemberAvatar
                :name="m.name"
                :color="m.avatarColor"
                :text="m.avatarText"
                :image="m.avatarImage"
                size="xs"
              />
            </button>
          </div>
          <button
            type="button"
            class="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-[#2C2C2E] dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-300"
            @click="toggleSelectAllFilterMembers"
          >
            {{
              isAllFilterMembersSelected
                ? t('split.quickSelectNone')
                : t('split.quickSelectAll')
            }}
          </button>
        </div>

        <button
          v-if="!hasPoolBalances"
          type="button"
          class="touch-hit-expand ml-auto inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full bg-teal-500/12 px-2.5 py-1 text-[11px] font-semibold text-teal-700 transition-colors hover:bg-teal-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60 dark:bg-teal-400/15 dark:text-teal-300"
          @click="emit('openPoolCollect')"
        >
          <Wallet class="h-3.5 w-3.5" />
          <span>{{ t('pool.collectButtonShort') }}</span>
        </button>
      </div>

      <!-- 集中收付模式窗口選擇 -->
      <div
        v-if="transferPlanMode === 'hub'"
        class="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-elevated)] px-3 py-2 text-xs"
      >
        <span class="shrink-0 font-medium text-slate-500 dark:text-slate-400">
          {{ t('settle.hubMemberLabel') }}
        </span>
        <select
          :value="resolvedHubMemberId"
          class="min-w-0 max-w-[180px] rounded-xl border border-slate-200/80 bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:border-white/12 dark:text-white"
          @change="
            emit('update:hubMemberId', ($event.target as HTMLSelectElement).value)
          "
        >
          <option v-for="m in project.members" :key="m.id" :value="m.id">
            {{ m.name }}
          </option>
        </select>
      </div>
    </div>

    <p
      v-if="effectiveTransfers.length === 0"
      class="rounded-xl bg-emerald-500/10 px-3.5 py-3 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
    >
      {{ t('settle.allSettled') }}
    </p>

    <p
      v-else-if="visibleTransfers.length === 0"
      class="rounded-xl bg-[var(--surface-elevated)] px-3.5 py-3 text-xs font-medium text-slate-500 dark:text-slate-400"
    >
      {{ t('settle.noFilteredTransfers') }}
    </p>

    <ul v-else class="divide-y divide-slate-100 dark:divide-white/10">
      <li
        v-for="(transfer, idx) in visibleTransfers"
        :key="idx"
        class="flex items-center justify-between gap-2 py-3 first:pt-1 last:pb-0"
      >
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
            <span class="inline-flex max-w-full min-w-0 items-center gap-1.5">
              <span
                class="h-2 w-2 shrink-0 rounded-full"
                :style="{ backgroundColor: getMemberColor(transfer.fromMemberId) }"
              />
              <span class="min-w-0 truncate">{{ getMemberName(transfer.fromMemberId) }}</span>
            </span>
            <span class="shrink-0 text-slate-400">→</span>
            <span class="inline-flex max-w-full min-w-0 items-center gap-1.5">
              <span
                class="h-2 w-2 shrink-0 rounded-full"
                :style="{ backgroundColor: getMemberColor(transfer.toMemberId) }"
              />
              <span class="min-w-0 truncate">{{ getMemberName(transfer.toMemberId) }}</span>
            </span>
          </div>
          <div class="mt-1 flex flex-wrap items-baseline gap-1.5 tabular-nums">
            <span class="inline-flex items-baseline gap-1 text-base font-bold text-emerald-700 dark:text-emerald-400">
              <span class="rounded bg-emerald-500/15 px-1 py-0.5 font-extrabold leading-none tracking-wide text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                {{ transfer.currency }}
              </span>
              <span>
                {{ fmtNum(transfer.amount, transfer.currency) }}
              </span>
            </span>
            <span
              v-if="isCrossCurrencySettlement && convertSettleAmountToBase(transfer.amount) !== null"
              class="inline-flex items-baseline gap-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500"
            >
              <span>≈</span>
              <span class="font-semibold leading-none">{{ project.baseCurrency }}</span>
              <span>{{ fmtNum(convertSettleAmountToBase(transfer.amount) ?? 0, project.baseCurrency) }}</span>
            </span>
          </div>
          <button
            v-if="getMemberPaymentInfo(transfer.toMemberId)"
            type="button"
            class="touch-hit-expand mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:text-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:text-slate-300"
            @click="copyPaymentInfo(transfer.toMemberId)"
          >
            <Copy class="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span class="truncate">{{ getMemberPaymentInfo(transfer.toMemberId) }}</span>
          </button>
        </div>
        <BaseButton
          variant="primary"
          size="sm"
          class="shrink-0"
          @click="
            emit('recordPayment', {
              fromMemberId: transfer.fromMemberId,
              toMemberId: transfer.toMemberId,
              amount: transfer.amount,
              currency: transfer.currency,
            })
          "
        >
          {{ t('settle.recordButton') }}
        </BaseButton>
      </li>
    </ul>
  </section>
</template>
