<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CopyPlus, ExternalLink, Pencil, Trash2 } from 'lucide-vue-next'
import type { Transaction } from '@/schemas/ledgerSchema'
import type { TxRowPresentation } from '@/composables/useTxRowPresentation'
import MemberAvatar from '@/components/MemberAvatar.vue'
import MoneyText from '@/components/MoneyText.vue'

interface Props {
  tx: Transaction
  presentation: TxRowPresentation
  projectBaseCurrency?: string
}

const props = withDefaults(defineProps<Props>(), {
  projectBaseCurrency: undefined,
})

const emit = defineEmits<{
  (e: 'edit', tx: Transaction): void
  (e: 'duplicate', tx: Transaction): void
  (e: 'delete', id: string): void
  (e: 'previewPhotos', payload: { photos: string[]; index: number }): void
}>()

const { t } = useI18n()

const isPoolDeposit = computed(() =>
  props.presentation.isPoolDepositTx(props.tx),
)

const payerBreakdown = computed(() =>
  props.presentation.getPayerBreakdown(props.tx),
)

const shareBreakdown = computed(() =>
  props.presentation.getShareBreakdown(props.tx),
)

const resolvedBaseCurrency = computed(() =>
  props.presentation.getTxBaseCurrency(props.tx, props.projectBaseCurrency),
)

const lastEditedByName = computed(() =>
  props.presentation.getLastEditedByName(props.tx),
)
</script>

<template>
  <!-- 展開之帳目詳情面板（點擊展開資訊開啟編輯頁面；收據／連結／操作按鈕獨立阻止冒泡） -->
  <div
    class="mt-3 cursor-pointer space-y-2.5 rounded-xl bg-[#F2F2F7]/90 p-3 text-xs transition hover:bg-[#E8E8ED] dark:bg-[#2C2C2E] dark:hover:bg-[#3A3A3C]/90"
    @click.stop="emit('edit', tx)"
  >
    <!-- 墊付明細（多人墊付或公費明細展開顯示；公費移除「墊付人」標題） -->
    <div
      v-if="isPoolDeposit ? payerBreakdown.length > 0 : payerBreakdown.length > 1"
      class="space-y-1"
    >
      <div
        v-if="!isPoolDeposit"
        class="text-[10px] font-semibold uppercase tracking-wide text-slate-400"
      >
        {{ tx.type === 'refund' ? t('split.receiverLabel') : t('split.payerLabel') }}
      </div>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="payer in payerBreakdown"
          :key="payer.memberId"
          class="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-[#1C1C1E] dark:text-slate-200"
        >
          <MemberAvatar
            :name="presentation.getMemberProfile(payer.memberId, tx.projectId).name"
            :color="presentation.getMemberProfile(payer.memberId, tx.projectId).color"
            :text="presentation.getMemberProfile(payer.memberId, tx.projectId).avatarText"
            :image="presentation.getMemberProfile(payer.memberId, tx.projectId).image"
            :is-pool="presentation.getMemberProfile(payer.memberId, tx.projectId).isPool"
            size="xs"
            class="shrink-0"
          />
          <span class="min-w-0 truncate">
            {{ presentation.getMemberName(payer.memberId, tx.projectId) }}
          </span>
          <span class="shrink-0 tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
            <MoneyText :amount="payer.amount" :currency="tx.currency" same-size-currency />
          </span>
        </span>
      </div>
    </div>

    <!-- 分攤明細（一般轉帳與公費明細不顯示分攤／公費成員圓圈） -->
    <div
      v-if="!isPoolDeposit && tx.type !== 'transfer' && shareBreakdown.length > 0"
    >
      <div class="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2 sm:grid-cols-3">
        <div
          v-for="share in shareBreakdown"
          :key="share.memberId"
          class="flex min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-lg bg-white px-2 py-1 text-[11px] dark:bg-[#1C1C1E]"
        >
          <span class="flex min-w-0 items-center gap-1.5">
            <MemberAvatar
              :name="presentation.getMemberProfile(share.memberId, tx.projectId).name"
              :color="presentation.getMemberProfile(share.memberId, tx.projectId).color"
              :text="presentation.getMemberProfile(share.memberId, tx.projectId).avatarText"
              :image="presentation.getMemberProfile(share.memberId, tx.projectId).image"
              :is-pool="presentation.getMemberProfile(share.memberId, tx.projectId).isPool"
              size="xs"
            />
            <span class="truncate font-medium text-slate-700 dark:text-slate-200">
              {{ presentation.getMemberName(share.memberId, tx.projectId) }}
            </span>
          </span>
          <span class="shrink-0 tabular-nums font-bold text-slate-900 dark:text-white">
            <MoneyText :amount="share.finalAmount" :currency="tx.currency" same-size-currency />
          </span>
        </div>
      </div>
    </div>

    <!-- 跨幣別匯率說明（首頁展開外幣帳目時亦自動帶出所屬專案記帳幣別，匯率四捨五入至小數點後 3 位） -->
    <div
      v-if="resolvedBaseCurrency && tx.currency !== resolvedBaseCurrency"
      class="text-[11px] text-slate-500 dark:text-slate-400"
    >
      {{ t('project.exchangeRateLabel', { from: tx.currency }) }}
      <strong class="tabular-nums text-slate-700 dark:text-slate-200">
        {{ presentation.formatExpandedExchangeRate(tx.exchangeRateToBase) }}
      </strong>
      {{ resolvedBaseCurrency }}
    </div>

    <!-- 全部收據縮圖 -->
    <div
      v-if="tx.receiptImages && tx.receiptImages.length > 0"
      class="flex flex-wrap gap-2 pt-0.5"
    >
      <button
        v-for="(img, imgIdx) in tx.receiptImages"
        :key="imgIdx"
        type="button"
        class="h-14 w-14 overflow-hidden rounded-xl bg-white dark:bg-[#1C1C1E]"
        @click.stop="
          emit('previewPhotos', {
            photos: tx.receiptImages ?? [],
            index: imgIdx,
          })
        "
      >
        <img
          :src="img"
          alt="receipt"
          class="h-full w-full object-cover"
        />
      </button>
    </div>

    <!-- 外部訂單／地圖連結 -->
    <div
      v-if="tx.links && tx.links.length > 0"
      class="flex flex-wrap gap-1.5"
    >
      <a
        v-for="(url, uIdx) in tx.links"
        :key="uIdx"
        :href="url"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:bg-[#1C1C1E] dark:text-emerald-400"
        @click.stop
      >
        <ExternalLink class="h-3 w-3" />
        <span class="max-w-[180px] truncate">{{ url }}</span>
      </a>
    </div>

    <!-- 詳情列底部：編輯者標記 ＋ 快捷操作按鈕 -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
      <span
        v-if="lastEditedByName"
        class="text-[10px] font-medium text-slate-400"
      >
        {{ t('project.lastEditedByLabel', { name: lastEditedByName }) }}
      </span>
      <span v-else />
      <div class="flex items-center gap-1.5">
        <button
          v-if="tx.type !== 'transfer'"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:text-emerald-600 dark:bg-[#1C1C1E] dark:text-slate-300"
          @click.stop="emit('duplicate', tx)"
        >
          <CopyPlus class="h-3 w-3" />
          <span>{{ t('home.duplicateTx') }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:text-emerald-600 dark:bg-[#1C1C1E] dark:text-slate-200"
          @click.stop="emit('edit', tx)"
        >
          <Pencil class="h-3 w-3" />
          <span>{{ t('home.editTx') }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-500 transition hover:bg-rose-50 dark:bg-[#1C1C1E] dark:text-rose-400"
          @click.stop="emit('delete', tx.id)"
        >
          <Trash2 class="h-3 w-3" />
          <span>{{ t('home.deleteTx') }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
