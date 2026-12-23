<script setup lang="ts">
import { computed, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  ProjectMember,
  ProjectSplitGroup,
  SplitConfig,
  SplitMode,
} from '@/schemas/ledgerSchema'
import { useQuickSplit } from '@/composables/useQuickSplit'
import MemberPillPicker from '@/components/split/MemberPillPicker.vue'
import MultiPayerEditor from '@/components/split/MultiPayerEditor.vue'
import SplitGroupToolbar from '@/components/split/SplitGroupToolbar.vue'
import SplitMemberList from '@/components/split/SplitMemberList.vue'
import SplitModeHeader from '@/components/split/SplitModeHeader.vue'

interface Props {
  totalAmount: number
  currency: string
  members: ProjectMember[]
  splitGroups?: ProjectSplitGroup[]
  defaultPayerId?: string
  defaultPayerIds?: string[]
  initialMode?: SplitMode
  initialSplitConfig?: SplitConfig | null
  defaultSplitWeights?: Record<string, number>
  defaultSplitPercents?: Record<string, number>
  showPayerSection?: boolean
  showSplitSection?: boolean
  isRefund?: boolean
  resetKey?: number
}

const props = withDefaults(defineProps<Props>(), {
  splitGroups: () => [],
  defaultPayerId: undefined,
  defaultPayerIds: undefined,
  initialMode: 'equal',
  initialSplitConfig: null,
  defaultSplitWeights: undefined,
  defaultSplitPercents: undefined,
  showPayerSection: true,
  showSplitSection: true,
  isRefund: false,
  resetKey: 0,
})

const emit = defineEmits<{
  (e: 'update:splitConfig', value: SplitConfig | null): void
  (e: 'update:splitPreview', value: SplitConfig | null): void
  (e: 'validityChange', isValid: boolean): void
  (e: 'errorChange', message: string | null): void
  (e: 'saveSplitGroup', payload: { name: string; memberIds: string[] }): void
  (e: 'removeSplitGroup', groupId: string): void
  (e: 'toast', message: string): void
}>()

const { t, locale } = useI18n()
const slots = useSlots()

const hasHeaderSlots = computed(
  () => Boolean(slots['payer-header'] || slots['split-header']),
)

const {
  mode,
  payerId,
  isMultiPayer,
  selectedMultiPayerIds,
  multiPayerAmounts,
  memberStateMap,
  normalizedTotal,
  nonPoolMembers,
  effectiveSplitMode,
  selectedSplitMemberIds,
  displayedSplitMembers,
  multiPayerCheck,
  shareByMemberId,
  dynamicHint,
  splitTabOptions,
  showResetButton,
  handleUpdateSelectedMultiPayerIds,
  handleUpdateMultiPayerAmount,
  resetAllSharesToEqual,
  toggleSplitMember,
  selectAllMembers,
  selectNoneMembers,
  applySplitGroup,
  handleUpdateMemberCustomAmount,
  handleUpdateMemberWeight,
  handleUpdateMemberPercent,
  handleToggleMemberRemainder,
  stepMemberWeight,
  handleSwitchMode,
} = useQuickSplit({
  getTotalAmount: () => props.totalAmount,
  getCurrency: () => props.currency,
  getMembers: () => props.members,
  getDefaultPayerId: () => props.defaultPayerId,
  getDefaultPayerIds: () => props.defaultPayerIds,
  getInitialMode: () => props.initialMode,
  getInitialSplitConfig: () => props.initialSplitConfig,
  getDefaultSplitWeights: () => props.defaultSplitWeights,
  getDefaultSplitPercents: () => props.defaultSplitPercents,
  getIsRefund: () => props.isRefund,
  getResetKey: () => props.resetKey,
  getLocale: () => locale.value,
  t,
  onUpdateSplitConfig: (value) => emit('update:splitConfig', value),
  onUpdateSplitPreview: (value) => emit('update:splitPreview', value),
  onValidityChange: (isValid) => emit('validityChange', isValid),
  onErrorChange: (message) => emit('errorChange', message),
})
</script>

<template>
  <section
    :class="
      hasHeaderSlots
        ? 'divide-y divide-slate-100 dark:divide-white/10'
        : 'rounded-2xl border border-slate-200 bg-white p-4 transition-colors dark:border-slate-800 dark:bg-slate-900'
    "
  >
    <div>
      <slot name="payer-header" />
      <div
        v-show="showPayerSection"
        :class="
          hasHeaderSlots
            ? slots['payer-header']
              ? 'border-t border-slate-100 px-3.5 py-3 dark:border-white/10'
              : 'px-3.5 py-3'
            : 'mb-3.5'
        "
      >
        <MultiPayerEditor
          :members="members"
          :currency="currency"
          :total-amount="normalizedTotal"
          :paid-total="multiPayerCheck.paidTotal"
          :payer-id="payerId"
          :is-multi-payer="isMultiPayer"
          :selected-payer-ids="selectedMultiPayerIds"
          :multi-payer-amounts="multiPayerAmounts"
          :is-refund="isRefund"
          @update:payer-id="payerId = $event"
          @update:is-multi-payer="isMultiPayer = $event"
          @update:selected-payer-ids="handleUpdateSelectedMultiPayerIds"
          @update:member-amount="handleUpdateMultiPayerAmount"
        />
        <slot name="payer-footer" />
      </div>
    </div>

    <div>
      <slot name="split-header" />
      <div
        v-show="showSplitSection"
        :class="
          hasHeaderSlots
            ? 'border-t border-slate-100 px-3.5 py-3 dark:border-white/10'
            : ''
        "
      >
        <SplitModeHeader
          :mode="mode"
          :options="splitTabOptions"
          :show-reset="showResetButton"
          :hint="dynamicHint"
          @update:mode="handleSwitchMode"
          @reset="resetAllSharesToEqual"
        />

        <SplitGroupToolbar
          v-if="members.length >= 2"
          :members="members"
          :non-pool-count="nonPoolMembers.length"
          :selected-member-ids="selectedSplitMemberIds"
          :split-groups="splitGroups"
          @select-all="selectAllMembers"
          @select-none="selectNoneMembers"
          @apply-group="applySplitGroup"
          @save-group="emit('saveSplitGroup', $event)"
          @remove-group="emit('removeSplitGroup', $event)"
        />

        <MemberPillPicker
          v-if="mode === 'equal'"
          :members="members"
          :selected-ids="selectedSplitMemberIds"
          :show-header="false"
          collapsible
          prioritize-selected
          class="mb-2.5"
          @toggle="toggleSplitMember"
        />

        <SplitMemberList
          v-if="displayedSplitMembers.length > 0"
          :members="displayedSplitMembers"
          :mode="effectiveSplitMode"
          :currency="currency"
          :member-state-map="memberStateMap"
          :share-by-member-id="shareByMemberId"
          @update-custom-amount="handleUpdateMemberCustomAmount"
          @step-weight="stepMemberWeight($event.memberId, $event.delta)"
          @update-weight="handleUpdateMemberWeight"
          @weight-adjusted="emit('toast', t('split.weightSnappedToast', { value: $event }))"
          @update-percent="handleUpdateMemberPercent"
          @toggle-remainder="handleToggleMemberRemainder"
        />
      </div>
    </div>
  </section>
</template>
