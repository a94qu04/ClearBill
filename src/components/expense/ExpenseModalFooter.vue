<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Trash2 } from 'lucide-vue-next'
import BaseButton from '@/components/ui/BaseButton.vue'
import MoneyText from '@/components/MoneyText.vue'

withDefaults(
  defineProps<{
    isEditing: boolean
    txType: 'expense' | 'refund'
    amount: number | null
    currency: string
    splitValid: boolean
    isSubmitting: boolean
    isCompressingImages: boolean
    formId?: string
  }>(),
  {
    formId: 'project-expense-form',
  },
)

const emit = defineEmits<{
  (e: 'saveAndContinue'): void
  (e: 'delete'): void
}>()

const { t } = useI18n()
</script>

<template>
  <!-- Sticky 固定底部儲存按鈕列 -->
  <div
    class="safe-sticky-pb shrink-0 border-t border-black/5 bg-white/95 px-4 pt-3 backdrop-blur-md dark:border-white/10 dark:bg-[#1C1C1E]/95"
  >
    <div class="flex items-center gap-2">
      <BaseButton
        v-if="!isEditing"
        variant="secondary"
        size="lg"
        :loading="isSubmitting"
        :disabled="isCompressingImages"
        class="shrink-0 px-3.5 text-xs"
        :class="!splitValid || (amount ?? 0) <= 0 ? 'opacity-65' : ''"
        @click="emit('saveAndContinue')"
      >
        <span>{{ t('project.saveAndContinueButton') }}</span>
      </BaseButton>
      <BaseButton
        type="submit"
        :form="formId"
        variant="primary"
        size="lg"
        :loading="isSubmitting"
        :disabled="isCompressingImages"
        class="min-w-0 flex-1 px-3"
        :class="!splitValid || (amount ?? 0) <= 0 ? 'opacity-70' : ''"
      >
        <span class="shrink-0">
          {{
            isEditing
              ? t('project.updateExpenseButton')
              : txType === 'refund'
                ? t('project.saveRefundButton')
                : t('project.saveExpenseButton')
          }}
        </span>
        <span
          v-if="(amount ?? 0) > 0 && (amount ?? 0) <= 1e12"
          class="min-w-0 truncate tabular-nums opacity-90"
        >
          · <MoneyText :amount="amount ?? 0" :currency="currency" />
        </span>
      </BaseButton>
      <BaseButton
        v-if="isEditing"
        variant="danger-soft"
        size="lg"
        :disabled="isSubmitting"
        :aria-label="t('home.deleteTx')"
        :title="t('home.deleteTx')"
        class="shrink-0 px-3.5 text-xs"
        @click="emit('delete')"
      >
        <Trash2 class="h-4 w-4" />
        <span>{{ t('home.deleteTx') }}</span>
      </BaseButton>
    </div>
  </div>
</template>
