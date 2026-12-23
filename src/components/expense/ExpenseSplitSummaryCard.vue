<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ChevronRight, Wallet } from 'lucide-vue-next'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import QuickSplitPanel from '@/components/QuickSplitPanel.vue'
import type { SplitSummaryMeta } from '@/composables/expenseFormHelpers'
import type { Project, SplitConfig } from '@/schemas/ledgerSchema'

interface PoolBalanceInfo {
  hasPoolPayer: boolean
  remainingAmount: number
  currency: string
}

defineProps<{
  project: Project
  amount: number | null
  currency: string
  txType: 'expense' | 'refund'
  splitPreset: SplitConfig | null
  splitResetKey: number
  expanded: boolean
  splitSummaryMeta: SplitSummaryMeta
  poolBalanceInfo: PoolBalanceInfo
}>()

const emit = defineEmits<{
  (e: 'update:expanded', value: boolean): void
  (e: 'update:splitConfig', value: SplitConfig | null): void
  (e: 'update:splitPreview', value: SplitConfig | null): void
  (e: 'validityChange', value: boolean): void
  (e: 'errorChange', value: string | null): void
  (e: 'saveSplitGroup', payload: { name: string; memberIds: string[] }): void
  (e: 'removeSplitGroup', groupId: string): void
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
</script>

<template>
  <!-- 分組 3：墊付人（常駐展開不收合）與分攤人員（按需展開；移除 overflow-hidden 以免裁切浮動算式列） -->
  <div
    class="rounded-2xl border bg-[var(--surface-card)] shadow-sm transition-colors"
    :class="
      expanded
        ? 'border-emerald-500/40 dark:border-emerald-400/35'
        : 'border-slate-200/80 dark:border-white/15'
    "
  >
    <QuickSplitPanel
      :total-amount="amount ?? 0"
      :currency="currency"
      :members="project.members"
      :split-groups="project.splitGroups"
      :default-payer-id="project.defaultPayerId"
      :default-payer-ids="project.defaultPayerIds"
      :initial-mode="project.defaultSplitMode"
      :initial-split-config="splitPreset"
      :default-split-weights="project.defaultSplitWeights"
      :default-split-percents="project.defaultSplitPercents"
      :show-payer-section="true"
      :show-split-section="expanded"
      :is-refund="txType === 'refund'"
      :reset-key="splitResetKey"
      @update:split-config="emit('update:splitConfig', $event)"
      @update:split-preview="emit('update:splitPreview', $event)"
      @validity-change="emit('validityChange', $event)"
      @error-change="emit('errorChange', $event)"
      @save-split-group="emit('saveSplitGroup', $event)"
      @remove-split-group="emit('removeSplitGroup', $event)"
      @toast="emit('toast', $event)"
    >
      <template #payer-footer>
        <!-- 若為公費付款，於墊付人區塊下方顯示公費餘額 -->
        <div
          v-if="poolBalanceInfo.hasPoolPayer"
          class="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
          :class="
            poolBalanceInfo.remainingAmount < 0
              ? 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
              : 'bg-teal-500/10 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400'
          "
        >
          <Wallet class="h-3 w-3 shrink-0" />
          <span>{{ t('pool.balanceShort') }}</span>
          <MoneyText
            :amount="poolBalanceInfo.remainingAmount"
            :currency="poolBalanceInfo.currency"
          />
        </div>
      </template>

      <template #split-header>
        <button
          type="button"
          :aria-expanded="expanded"
          class="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-[#2C2C2E]"
          @click="emit('update:expanded', !expanded)"
        >
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
            <span class="font-semibold text-slate-800 dark:text-slate-100">
              {{ splitSummaryMeta.modeLabel }}
            </span>
            <span
              v-if="splitSummaryMeta.equalPerPersonAmount !== null"
              class="font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
            >
              <MoneyText
                :amount="splitSummaryMeta.equalPerPersonAmount"
                :currency="currency"
              />
            </span>
            <span
              v-else-if="splitSummaryMeta.weightPerShareAmount !== null"
              class="inline-flex items-center gap-1 font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
            >
              <span>{{ t('split.perShareShort') }}</span>
              <MoneyText
                :amount="splitSummaryMeta.weightPerShareAmount"
                :currency="currency"
              />
            </span>
            <span
              v-if="splitSummaryMeta.groupBadgeLabel"
              class="font-medium text-slate-500 dark:text-slate-400"
            >
              ({{ splitSummaryMeta.groupBadgeLabel }})
            </span>
            <span
              v-else
              class="inline-flex items-center -space-x-1"
            >
              <template
                v-for="member in splitSummaryMeta.shareMembers.slice(0, 5)"
                :key="member.id"
              >
                <span
                  v-if="member.isPool"
                  class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white ring-1 ring-white dark:ring-[#1C1C1E]"
                >
                  <Wallet class="h-2.5 w-2.5" />
                </span>
                <MemberAvatar
                  v-else
                  :name="member.name"
                  :color="member.avatarColor"
                  :text="member.avatarText"
                  :image="member.avatarImage"
                  size="xs"
                  ring
                />
              </template>
              <span
                v-if="splitSummaryMeta.shareMembers.length > 5"
                class="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-slate-200 px-1 text-[9px] font-bold text-slate-700 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-[#1C1C1E]"
              >
                +{{ splitSummaryMeta.shareMembers.length - 5 }}
              </span>
            </span>
          </div>
          <span class="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <span>{{ expanded ? t('home.showLess') : t('project.adjustShort') }}</span>
            <ChevronRight
              class="h-3 w-3 transition-transform"
              :class="expanded ? 'rotate-90' : ''"
            />
          </span>
        </button>
      </template>
    </QuickSplitPanel>
  </div>
</template>
