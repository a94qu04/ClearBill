<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowUpDown, ChevronRight } from 'lucide-vue-next'
import type { Project } from '@/schemas/ledgerSchema'
import type { MemberNetBalance } from '@/core/settleUpEngine'
import { isPoolMemberId } from '@/core/poolFund'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import FilterChip from '@/components/ui/FilterChip.vue'

export interface MemberBalanceRow {
  balance: MemberNetBalance
  baseBalance: MemberNetBalance | null
}

interface Props {
  project: Project
  memberBalanceRows: MemberBalanceRow[]
  selectedMemberDetailId: string | null
  settlementCurrency: string
  isCrossCurrencySettlement: boolean
  myMemberId?: string
  memberSortMode: 'project' | 'net_desc'
}

const props = withDefaults(defineProps<Props>(), {
  myMemberId: undefined,
})

const emit = defineEmits<{
  (e: 'update:memberSortMode', mode: 'project' | 'net_desc'): void
  (e: 'toggleMemberDetail', memberId: string): void
}>()

const { t } = useI18n()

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
</script>

<template>
  <section class="rounded-2xl bg-[var(--surface-card)] p-4 shadow-sm">
    <div class="mb-3 flex items-center justify-between gap-2">
      <h3 class="text-sm font-bold text-slate-900 dark:text-white">
        {{ t('settle.balancesTitle') }}
      </h3>
      <FilterChip
        v-if="memberBalanceRows.length >= 5"
        :selected="memberSortMode === 'net_desc'"
        tone="accent"
        size="sm"
        @click="
          emit(
            'update:memberSortMode',
            memberSortMode === 'project' ? 'net_desc' : 'project',
          )
        "
      >
        <ArrowUpDown class="h-3.5 w-3.5" />
        <span>{{
          memberSortMode === 'project'
            ? t('settle.sortByMemberOrder')
            : t('settle.sortByNetAmount')
        }}</span>
      </FilterChip>
    </div>

    <!-- 整合：公費餘額置於最上面一格 -->
    <div v-if="$slots.pool" class="mb-2.5">
      <slot name="pool" />
    </div>

    <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <template
        v-for="{ balance: bal, baseBalance } in memberBalanceRows"
        :key="bal.memberId"
      >
        <button
          type="button"
          class="flex flex-col overflow-hidden rounded-2xl border text-left transition-colors duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          :class="
            selectedMemberDetailId === bal.memberId
              ? 'border-emerald-500/60 bg-emerald-500/10 ring-2 ring-emerald-500/40 dark:border-emerald-400/60 dark:bg-emerald-500/15'
              : 'border-slate-200/90 bg-[var(--surface-elevated)]/80 hover:border-slate-300 hover:bg-[var(--surface-elevated)] dark:border-white/12 dark:hover:border-white/20'
          "
          @click="emit('toggleMemberDetail', bal.memberId)"
        >
          <div class="w-full flex-1 p-3">
            <!-- 上排：左上成員名稱，右上總支出 -->
            <div class="flex items-start justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <MemberAvatar
                  :name="getMemberName(bal.memberId)"
                  :color="getMemberColor(bal.memberId)"
                  :text="project.members.find((m) => m.id === bal.memberId)?.avatarText"
                  :image="project.members.find((m) => m.id === bal.memberId)?.avatarImage"
                  size="sm"
                />
                <span class="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {{ getMemberName(bal.memberId) }}
                </span>
                <span
                  v-if="myMemberId && bal.memberId === myMemberId"
                  class="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300"
                >
                  {{ t('settle.meBadge') }}
                </span>
              </div>

              <div class="shrink-0 text-right">
                <div class="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                  🧾 {{ t('settle.memberTotalExpense') }}
                </div>
                <div class="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  <MoneyText
                    :amount="bal.totalExpense"
                    :currency="settlementCurrency"
                    sign-before-currency
                  />
                </div>
                <div
                  v-if="isCrossCurrencySettlement && baseBalance"
                  class="text-[10px] font-medium tabular-nums text-slate-400 dark:text-slate-500"
                >
                  <MoneyText
                    :amount="baseBalance.totalExpense"
                    :currency="project.baseCurrency"
                    sign-before-currency
                  />
                </div>
              </div>
            </div>

            <!-- 下排：左下已墊付金額，右下應支付／應收回／已結清 -->
            <div class="mt-2.5 grid grid-cols-2 gap-2 border-t border-black/[0.06] pt-2 text-[11px] dark:border-white/10">
              <div class="min-w-0">
                <span class="text-slate-400 dark:text-slate-500">
                  💳 {{ t('settle.memberTotalPaid') }}
                </span>
                <div class="truncate font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  <MoneyText
                    :amount="bal.totalPaid"
                    :currency="settlementCurrency"
                    sign-before-currency
                  />
                </div>
                <div
                  v-if="isCrossCurrencySettlement && baseBalance"
                  class="truncate text-[10px] tabular-nums text-slate-400"
                >
                  <MoneyText
                    :amount="baseBalance.totalPaid"
                    :currency="project.baseCurrency"
                    sign-before-currency
                  />
                </div>
              </div>
              <div class="min-w-0 text-right">
                <span
                  :class="
                    bal.netAmount > 0
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : bal.netAmount < 0
                        ? 'font-semibold text-rose-600 dark:text-rose-400'
                        : 'text-slate-400 dark:text-slate-500'
                  "
                >
                  <template v-if="bal.netAmount > 0">
                    📥 {{ t('settle.shouldReceive') }}
                  </template>
                  <template v-else-if="bal.netAmount < 0">
                    📤 {{ t('settle.shouldPay') }}
                  </template>
                  <template v-else>
                    {{ t('settle.settled') }}
                  </template>
                </span>
                <div
                  class="truncate font-bold tabular-nums"
                  :class="
                    bal.netAmount > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : bal.netAmount < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-400'
                  "
                >
                  <MoneyText
                    :amount="bal.netAmount"
                    :currency="settlementCurrency"
                    :prefix="bal.netAmount > 0 ? '+' : ''"
                    sign-before-currency
                  />
                </div>
                <div
                  v-if="isCrossCurrencySettlement && baseBalance"
                  class="truncate text-[10px] tabular-nums text-slate-400"
                >
                  <MoneyText
                    :amount="baseBalance.netAmount"
                    :currency="project.baseCurrency"
                    :prefix="baseBalance.netAmount > 0 ? '+' : ''"
                    sign-before-currency
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 底部微亮分隔列：查看對帳明細 -->
          <div class="flex w-full items-center justify-end gap-0.5 border-t border-slate-200/70 bg-slate-900/[0.025] px-3 py-2 text-[10px] font-semibold text-emerald-600 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-emerald-400">
            <span>{{
              selectedMemberDetailId === bal.memberId
                ? t('settle.hideMemberDetails')
                : t('settle.viewMemberDetails')
            }}</span>
            <ChevronRight
              class="h-3 w-3 transition-transform"
              :class="selectedMemberDetailId === bal.memberId ? 'rotate-90' : ''"
            />
          </div>
        </button>

        <!-- 點擊明細直接展開於該成員卡片正下方 -->
        <div
          v-if="selectedMemberDetailId === bal.memberId"
          class="sm:col-span-2"
        >
          <slot name="statement" />
        </div>
      </template>
    </div>
  </section>
</template>
