<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Project, Transaction } from '@/schemas/ledgerSchema'
import type { SettleUpResult } from '@/core/settleUpEngine'
import { useLedgerStore } from '@/stores/ledgerStore'
import CategoryPieChart from '@/components/CategoryPieChart.vue'
import SettleRatePanel from '@/components/settle/SettleRatePanel.vue'

interface Props {
  project: Project
  settleUp: SettleUpResult
  baseSettleUp?: SettleUpResult | null
  expenses: Transaction[]
  rawExpenses?: Transaction[]
  settlements: Transaction[]
}

const props = withDefaults(defineProps<Props>(), {
  baseSettleUp: null,
  rawExpenses: undefined,
})

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const store = useLedgerStore()

/** 消費結構統計成員圓圈複選濾鏡（預設全選所有真人成員） */
const humanMembersForStats = computed(() => {
  const humans = props.project.members.filter((m) => !m.isPool)
  return humans.length > 0 ? humans : props.project.members
})

const selectedStatsMemberIds = ref<string[]>(
  humanMembersForStats.value.map((m) => m.id),
)

watch(
  () => [props.project.id, humanMembersForStats.value.map((m) => m.id).join(',')] as const,
  () => {
    selectedStatsMemberIds.value = humanMembersForStats.value.map((m) => m.id)
  },
)

const effectiveStatsFilterMemberSet = computed<ReadonlySet<string> | undefined>(() => {
  const allIds = humanMembersForStats.value.map((m) => m.id)
  const selectedSet = new Set(selectedStatsMemberIds.value)
  if (allIds.length > 0 && allIds.every((id) => selectedSet.has(id))) {
    return undefined
  }
  return selectedSet
})

const sourceRawExpenses = computed<Transaction[]>(
  () => props.rawExpenses ?? props.expenses,
)

const settlementCurrency = computed<string>(() =>
  store.getProjectSettlementCurrency(props.project),
)

const isCrossCurrencySettlement = computed<boolean>(
  () =>
    settlementCurrency.value !== props.project.baseCurrency.trim().toUpperCase(),
)

const resolvedSettlement = computed(() =>
  store.getProjectSettlementOptions(props.project, [
    ...props.expenses,
    ...props.settlements,
  ]),
)
</script>

<template>
  <div class="space-y-4">
    <SettleRatePanel
      v-model:selected-stats-member-ids="selectedStatsMemberIds"
      mode="stats"
      :project="project"
      :settle-up="settleUp"
      :base-settle-up="baseSettleUp"
      :expenses="expenses"
      :raw-expenses="sourceRawExpenses"
      :settlements="settlements"
      :settlement-currency="settlementCurrency"
      :is-cross-currency-settlement="isCrossCurrencySettlement"
      :base-to-settlement-rate="resolvedSettlement.baseToSettlement.rate"
      :base-to-settlement-rate-source="resolvedSettlement.baseToSettlement.source"
      @toast="emit('toast', $event)"
    >
      <template #stats>
        <CategoryPieChart
          embedded
          :transactions="expenses"
          :raw-transactions="sourceRawExpenses"
          :base-currency="settlementCurrency"
          :project-base-currency="project.baseCurrency"
          :members="project.members"
          :filter-member-ids="effectiveStatsFilterMemberSet"
        />
      </template>
    </SettleRatePanel>
  </div>
</template>
