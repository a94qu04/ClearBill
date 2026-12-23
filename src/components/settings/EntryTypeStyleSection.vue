<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, RotateCcw, X } from 'lucide-vue-next'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import ColorIconPickerPanel from '@/components/settings/ColorIconPickerPanel.vue'
import {
  resolveEntryTypeIconComponent,
  type CategoryIconKey,
} from '@/core/categoryIcons'
import {
  AVATAR_PALETTE,
  useLedgerStore,
  type EntryTypeColorKey,
} from '@/stores/ledgerStore'

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

const ENTRY_TYPE_COLOR_PALETTE: readonly string[] = ['#ffffff', ...AVATAR_PALETTE]

const ENTRY_TYPE_ITEMS: Array<{ key: EntryTypeColorKey; labelKey: string }> = [
  { key: 'expense', labelKey: 'project.entryTypeExpense' },
  { key: 'refund', labelKey: 'project.entryTypeRefund' },
  { key: 'transfer', labelKey: 'project.entryTypeTransfer' },
  { key: 'pool', labelKey: 'project.entryTypePool' },
]

const selectedEntryType = ref<EntryTypeColorKey | null>(null)
const editingEntryColor = ref<string>(AVATAR_PALETTE[0])
const editingEntryIcon = ref<CategoryIconKey>('receipt')
const editingEntryPicker = ref<'color' | 'icon' | null>(null)

function isLightHexColor(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}

function getEntryTypeLabelKey(type: EntryTypeColorKey): string {
  return (
    ENTRY_TYPE_ITEMS.find((item) => item.key === type)?.labelKey ??
    'project.entryTypeExpense'
  )
}

function toggleEntryTypeSelection(type: EntryTypeColorKey) {
  if (selectedEntryType.value === type) {
    cancelEntryTypeEdit()
    return
  }
  selectedEntryType.value = type
  editingEntryColor.value = store.entryTypeColors[type]
  editingEntryIcon.value = store.entryTypeIcons[type]
  editingEntryPicker.value = 'color'
}

function toggleEditingEntryPicker(mode: 'color' | 'icon') {
  editingEntryPicker.value = editingEntryPicker.value === mode ? null : mode
}

function handleSaveEntryTypeEdit() {
  if (!selectedEntryType.value) return
  store.setEntryTypeStyle(selectedEntryType.value, {
    color: editingEntryColor.value,
    icon: editingEntryIcon.value,
  })
  selectedEntryType.value = null
  editingEntryPicker.value = null
  emit('toast', t('settings.entryTypeUpdatedToast'))
}

function cancelEntryTypeEdit() {
  selectedEntryType.value = null
  editingEntryPicker.value = null
}

function handleResetEntryTypeColors() {
  store.resetEntryTypeColors()
  cancelEntryTypeEdit()
  emit('toast', t('settings.entryTypeColorsResetToast'))
}
</script>

<template>
  <!-- 群組 1：明細收支 圖案配色（膠囊選取 ＋ 底色／圖案 ＋ V／X ＋ 還原預設） -->
  <div class="space-y-2.5 rounded-2xl bg-slate-100/80 p-3 dark:bg-slate-800/70">
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-bold text-slate-700 dark:text-slate-200">
        {{ t('settings.entryTypeColorsTitle') }}
      </span>
      <button
        type="button"
        class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-emerald-600 dark:text-slate-400"
        @click="handleResetEntryTypeColors"
      >
        <RotateCcw class="h-3 w-3" />
        <span>{{ t('settings.resetCategories') }}</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <button
        v-for="item in ENTRY_TYPE_ITEMS"
        :key="item.key"
        type="button"
        :aria-pressed="selectedEntryType === item.key"
        class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95"
        :style="
          selectedEntryType === item.key
            ? { backgroundColor: editingEntryColor }
            : undefined
        "
        :class="
          selectedEntryType === item.key
            ? isLightHexColor(editingEntryColor)
              ? 'text-slate-900 shadow-sm ring-1 ring-slate-300'
              : 'text-white shadow-sm'
            : 'bg-white text-slate-700 shadow-sm hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-900/80'
        "
        @click="toggleEntryTypeSelection(item.key)"
      >
        <span
          class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md"
          :class="
            selectedEntryType === item.key
              ? isLightHexColor(editingEntryColor)
                ? 'bg-slate-900/10 text-slate-700'
                : 'bg-white/20 text-white'
              : isLightHexColor(store.entryTypeColors[item.key])
                ? 'text-slate-700 ring-1 ring-slate-300'
                : 'text-white'
          "
          :style="
            selectedEntryType === item.key
              ? undefined
              : { backgroundColor: store.entryTypeColors[item.key] }
          "
        >
          <component
            :is="
              resolveEntryTypeIconComponent(
                item.key,
                selectedEntryType === item.key
                  ? editingEntryIcon
                  : store.entryTypeIcons[item.key],
              )
            "
            class="h-2.5 w-2.5"
          />
        </span>
        <span>{{ t(item.labelKey) }}</span>
      </button>
    </div>

    <!-- 選取任一明細收支後展開之圖案配色編輯面板 -->
    <div
      v-if="selectedEntryType"
      class="space-y-2.5 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            :title="t('settings.categoryIconLabel')"
            class="shrink-0 rounded-xl transition active:scale-95"
            @click="toggleEditingEntryPicker('icon')"
          >
            <CategoryIconBadge
              :icon="editingEntryIcon"
              :color="editingEntryColor"
              size="md"
            />
          </button>
          <span class="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
            {{ t(getEntryTypeLabelKey(selectedEntryType)) }}
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            :aria-label="t('daily.saveButton')"
            class="rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
            @click="handleSaveEntryTypeEdit"
          >
            <Check class="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            :aria-label="t('confirm.cancelButton')"
            class="rounded-xl bg-slate-100 px-2 py-1.5 text-slate-500 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
            @click="cancelEntryTypeEdit"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <ColorIconPickerPanel
        v-model:color="editingEntryColor"
        v-model:icon="editingEntryIcon"
        :active-picker="editingEntryPicker"
        :palette="ENTRY_TYPE_COLOR_PALETTE"
        surface="subtle"
        check-light-color
        @toggle-picker="toggleEditingEntryPicker"
      />
    </div>
  </div>
</template>
