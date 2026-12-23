<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown } from 'lucide-vue-next'
import { resolveEntryTypeIconComponent } from '@/core/categoryIcons'
import { formatCurrencyAmount } from '@/core/currency'
import type { Transaction } from '@/schemas/ledgerSchema'
import type { TxRowPresentation } from '@/composables/useTxRowPresentation'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'
import SwipeableTxRow from '@/components/SwipeableTxRow.vue'
import TxExpandedDetailPanel from '@/components/tx/TxExpandedDetailPanel.vue'

interface Props {
  tx: Transaction
  context: 'home' | 'project'
  expanded: boolean
  presentation: TxRowPresentation
  projectBaseCurrency?: string
  projectName?: string
}

const props = withDefaults(defineProps<Props>(), {
  projectBaseCurrency: undefined,
  projectName: undefined,
})

const emit = defineEmits<{
  (e: 'toggleExpand', txId: string): void
  (e: 'edit', tx: Transaction): void
  (e: 'duplicate', tx: Transaction): void
  (e: 'delete', id: string): void
  (e: 'openProject', projectId: string): void
  (e: 'previewPhotos', payload: { photos: string[]; index: number }): void
}>()

const { t, locale } = useI18n()

const entryType = computed(() => props.presentation.resolveEntryType(props.tx))
const isPoolDeposit = computed(() =>
  props.presentation.isPoolDepositTx(props.tx),
)
const isNonExpense = computed(() => props.presentation.isNonExpense(props.tx))
const isTintNeutral = computed(() =>
  props.presentation.isTintNeutral(props.tx),
)
const rowStyle = computed(() => props.presentation.getEntryRowStyle(props.tx))
const payerIndicatorMembers = computed(() =>
  props.presentation.getPayerIndicatorMembers(props.tx),
)
const splitIndicatorMembers = computed(() =>
  props.presentation.getSplitIndicatorMembers(props.tx),
)
const firstTransferTarget = computed(() => {
  const firstShare = props.presentation.getShareBreakdown(props.tx)[0]
  if (!firstShare) return null
  return {
    memberId: firstShare.memberId,
    ...props.presentation.getMemberProfile(
      firstShare.memberId,
      props.tx.projectId,
    ),
  }
})
const firstPoolTarget = computed(() => {
  const firstShare = props.tx.splitConfig?.shares[0]
  if (!firstShare) return null
  return {
    memberId: firstShare.memberId,
    ...props.presentation.getMemberProfile(
      firstShare.memberId,
      props.tx.projectId,
    ),
  }
})
const singlePayerProfile = computed(() => {
  if (!props.tx.splitConfig) return null
  return props.presentation.getMemberProfile(
    props.tx.splitConfig.payerId,
    props.tx.projectId,
  )
})

function fmt(amount: number, currency: string): string {
  return formatCurrencyAmount(amount, currency, locale.value)
}
</script>

<template>
  <li
    class="tx-entry-item overflow-hidden rounded-2xl bg-white shadow-sm dark:bg-[#1C1C1E]"
    :data-tx-neutral="isTintNeutral ? 'true' : 'false'"
    :data-tx-type="entryType"
    :style="rowStyle"
  >
    <SwipeableTxRow
      @edit="emit('edit', tx)"
      @delete="emit('delete', tx.id)"
    >
      <!-- 收合狀態極簡交易列（點擊展開詳情；分類／收支配色套用於獨立卡片底色） -->
      <div
        class="tx-entry-card cursor-pointer px-2.5 py-2.5 transition hover:brightness-[0.98] active:brightness-95"
        :data-tx-neutral="isTintNeutral ? 'true' : 'false'"
        :data-tx-type="entryType"
        :style="rowStyle"
        @click="emit('toggleExpand', tx.id)"
      >
        <div class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <!-- 全部類別圖示統一置於左側：有收據顯示縮圖，否則顯示非支出專屬圖示或分類圖標 -->
            <button
              v-if="tx.receiptImages && tx.receiptImages.length > 0"
              type="button"
              class="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-[#2C2C2E]"
              @click.stop="
                emit('previewPhotos', {
                  photos: tx.receiptImages,
                  index: 0,
                })
              "
            >
              <img
                :src="tx.receiptImages[0]"
                alt="receipt"
                class="h-full w-full object-cover"
              />
              <span
                v-if="tx.receiptImages.length > 1"
                class="absolute bottom-0 right-0 rounded-tl-md bg-black/70 px-1 text-[9px] font-bold text-white"
              >
                +{{ tx.receiptImages.length - 1 }}
              </span>
            </button>
            <span
              v-else-if="isNonExpense"
              class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs"
              :class="
                presentation.isEntryIconLight(tx)
                  ? 'text-slate-800 ring-1 ring-slate-300/80'
                  : 'text-white'
              "
              :style="{ backgroundColor: presentation.getEntryTypeColor(tx) }"
            >
              <component
                :is="
                  resolveEntryTypeIconComponent(
                    entryType,
                    presentation.getEntryTypeIcon(tx),
                  )
                "
                class="h-5 w-5"
              />
            </span>
            <CategoryIconBadge
              v-else
              :icon="presentation.getCategoryIcon(tx.categoryKey)"
              :category-key="tx.categoryKey"
              :color="presentation.getCategoryColor(tx.categoryKey)"
              size="lg"
            />

            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span
                  v-if="tx.type === 'refund'"
                  class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  {{ t('project.refundBadge') }}
                </span>
                <span
                  v-else-if="isPoolDeposit"
                  class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  {{ t('pool.badgeLabel') }}
                </span>
                <span
                  v-else-if="tx.type === 'transfer'"
                  class="tx-entry-badge shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  {{ t('home.settlementBadge') }}
                </span>
                <span class="tx-entry-title truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                  {{ tx.note || presentation.getCategoryLabel(tx.categoryKey) }}
                </span>
              </div>

              <!-- 清爽副標（手機版允許自然折行，確保所屬專案與墊付者名稱完整可讀） -->
              <div class="tx-entry-sub mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300/90">
                <button
                  v-if="context === 'home' && tx.projectId && projectName"
                  type="button"
                  class="tx-project-pill inline-block max-w-[100px] shrink-0 truncate rounded-full bg-slate-900/70 px-2 py-0.5 text-[10px] font-semibold leading-tight text-white transition hover:bg-slate-900/85 dark:bg-white/15 dark:text-slate-100 dark:hover:bg-white/25 sm:max-w-[132px]"
                  @click.stop="emit('openProject', tx.projectId)"
                >
                  {{ projectName }}
                </button>
                <span
                  v-if="tx.type === 'transfer' && !isPoolDeposit && singlePayerProfile"
                  class="inline-flex min-w-0 max-w-full items-center gap-1"
                >
                  <MemberAvatar
                    :name="singlePayerProfile.name"
                    :color="singlePayerProfile.color"
                    :text="singlePayerProfile.avatarText"
                    :image="singlePayerProfile.image"
                    :is-pool="singlePayerProfile.isPool"
                    size="micro"
                    ring
                  />
                  <span class="truncate">{{ singlePayerProfile.name }}</span>
                  <template v-if="firstTransferTarget">
                    <span class="shrink-0">→</span>
                    <MemberAvatar
                      :name="firstTransferTarget.name"
                      :color="firstTransferTarget.color"
                      :text="firstTransferTarget.avatarText"
                      :image="firstTransferTarget.image"
                      :is-pool="firstTransferTarget.isPool"
                      size="micro"
                      ring
                    />
                    <span class="truncate">{{ firstTransferTarget.name }}</span>
                  </template>
                </span>
                <span
                  v-else-if="isPoolDeposit && tx.splitConfig"
                  class="inline-flex min-w-0 max-w-full items-center gap-1"
                >
                  <span class="inline-flex shrink-0 items-center -space-x-1">
                    <MemberAvatar
                      v-for="pm in payerIndicatorMembers.slice(0, 3)"
                      :key="pm.memberId"
                      :name="pm.name"
                      :color="pm.color"
                      :text="pm.avatarText"
                      :image="pm.image"
                      :is-pool="pm.isPool"
                      size="micro"
                      ring
                    />
                  </span>
                  <span class="truncate">{{ presentation.getPoolDepositPayerLabel(tx) }}</span>
                  <template v-if="firstPoolTarget">
                    <span class="shrink-0">→</span>
                    <MemberAvatar
                      :name="firstPoolTarget.name"
                      :color="firstPoolTarget.color"
                      :text="firstPoolTarget.avatarText"
                      :image="firstPoolTarget.image"
                      :is-pool="firstPoolTarget.isPool"
                      size="micro"
                      ring
                    />
                    <span class="truncate">{{ firstPoolTarget.name }}</span>
                  </template>
                </span>
                <span
                  v-else-if="tx.splitConfig"
                  class="inline-flex min-w-0 max-w-full items-center gap-1"
                >
                  <span class="inline-flex shrink-0 items-center -space-x-1">
                    <MemberAvatar
                      v-for="pm in payerIndicatorMembers.slice(0, 3)"
                      :key="pm.memberId"
                      :name="pm.name"
                      :color="pm.color"
                      :text="pm.avatarText"
                      :image="pm.image"
                      :is-pool="pm.isPool"
                      size="micro"
                      ring
                    />
                  </span>
                  <span class="truncate">{{ presentation.getPayerBadgeText(tx) }}</span>
                </span>
                <span v-else-if="context !== 'home'">
                  {{ presentation.getCategoryLabel(tx.categoryKey) }}
                </span>
                <span v-if="tx.time !== '00:00'" class="shrink-0">· {{ tx.time }}</span>
                <span
                  v-if="
                    context === 'project' &&
                    projectBaseCurrency &&
                    tx.currency !== projectBaseCurrency
                  "
                  class="shrink-0 tabular-nums"
                >
                  · {{
                    t('project.convertedPreview', {
                      amount: fmt(
                        tx.type === 'refund'
                          ? -(tx.amount * tx.exchangeRateToBase)
                          : tx.amount * tx.exchangeRateToBase,
                        projectBaseCurrency,
                      ),
                    })
                  }}
                </span>
              </div>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <div class="flex flex-col items-end">
              <span
                class="tx-entry-amount text-[15px] font-bold tabular-nums leading-tight"
                :class="
                  tx.type === 'refund'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-white'
                "
              >
                <MoneyText
                  :amount="tx.amount"
                  :currency="tx.currency"
                  :prefix="tx.type === 'income' ? '+' : tx.type === 'refund' ? '-' : ''"
                  same-size-currency
                />
              </span>
              <!-- 金額下方精巧分攤成員小圈圈（首頁與專案明細皆顯示） -->
              <div
                v-if="splitIndicatorMembers.length > 0"
                :title="presentation.getSplitIndicatorTooltip(tx)"
                class="mt-1 flex items-center justify-end"
              >
                <div class="flex items-center -space-x-1">
                  <MemberAvatar
                    v-for="m in splitIndicatorMembers.slice(0, 4)"
                    :key="m.memberId"
                    :name="m.name"
                    :color="m.color"
                    :text="m.avatarText"
                    :image="m.image"
                    :is-pool="m.isPool"
                    size="micro"
                    ring
                  />
                  <span
                    v-if="splitIndicatorMembers.length > 4"
                    class="inline-flex h-3 min-w-[12px] items-center justify-center rounded-full bg-slate-200 px-1 text-[7px] font-bold text-slate-600 ring-1 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-[#1C1C1E]"
                  >
                    +{{ splitIndicatorMembers.length - 4 }}
                  </span>
                </div>
              </div>
            </div>
            <ChevronDown
              class="h-3.5 w-3.5 text-slate-400/80 transition-transform dark:text-slate-400"
              :class="expanded ? 'rotate-180 text-emerald-600 dark:text-emerald-400' : ''"
            />
          </div>
        </div>

        <TxExpandedDetailPanel
          v-if="expanded"
          :tx="tx"
          :presentation="presentation"
          :project-base-currency="projectBaseCurrency"
          @edit="emit('edit', $event)"
          @duplicate="emit('duplicate', $event)"
          @delete="emit('delete', $event)"
          @preview-photos="emit('previewPhotos', $event)"
        />
      </div>
    </SwipeableTxRow>
  </li>
</template>
