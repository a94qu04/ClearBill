<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Check,
  ChevronDown,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-vue-next'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import {
  isValidCategoryIconKey,
  resolveDefaultCategoryIcon,
  resolveEntryTypeIconComponent,
  SELECTABLE_CATEGORY_ICONS,
  type CategoryIconKey,
} from '@/core/categoryIcons'
import {
  AVATAR_PALETTE,
  useLedgerStore,
  type EntryTypeColorKey,
  type ManagedCategory,
} from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

// 四種收支方式圖案配色自訂（頂端膠囊選取，點擊展開底色／圖案與 V／X 編輯卡）
const ENTRY_TYPE_COLOR_PALETTE: readonly string[] = ['#ffffff', ...AVATAR_PALETTE]

function isLightHexColor(hex: string): boolean {
  const raw = hex.trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return false
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 210
}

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

// 分類新增與編輯狀態（顏色與圖案皆預設收合，點擊後再展開挑選面板）
const newCategoryName = ref('')
const newCategoryColor = ref<string>(AVATAR_PALETTE[0])
const newCategoryIcon = ref<CategoryIconKey>('tag')
const newCategoryPicker = ref<'color' | 'icon' | null>(null)
const editingCatKey = ref<string | null>(null)
const editingCatName = ref('')
const editingCatColor = ref<string>(AVATAR_PALETTE[0])
const editingCatIcon = ref<CategoryIconKey>('tag')
const editingCatPicker = ref<'color' | 'icon' | null>(null)

function resolveCategoryDisplayName(cat: ManagedCategory): string {
  if (cat.customLabel) return cat.customLabel
  const translated = t(`categories.${cat.key}`)
  return translated === `categories.${cat.key}` ? cat.key : translated
}

function handleAddCategory() {
  const name = newCategoryName.value.trim()
  if (!name) return
  store.addCategory(name, newCategoryColor.value, newCategoryIcon.value)
  newCategoryName.value = ''
  newCategoryPicker.value = null
  emit('toast', t('settings.categoryAddedToast'))
}

function toggleNewCategoryPicker(mode: 'color' | 'icon') {
  newCategoryPicker.value = newCategoryPicker.value === mode ? null : mode
}

function toggleEditingCategoryPicker(mode: 'color' | 'icon') {
  editingCatPicker.value = editingCatPicker.value === mode ? null : mode
}

function startEditCategory(
  cat: ManagedCategory,
  initialPicker: 'color' | 'icon' | null = null,
) {
  newCategoryPicker.value = null
  editingCatKey.value = cat.key
  editingCatName.value = resolveCategoryDisplayName(cat)
  editingCatColor.value = cat.color || AVATAR_PALETTE[0]
  editingCatIcon.value = isValidCategoryIconKey(cat.icon)
    ? cat.icon
    : resolveDefaultCategoryIcon(cat.key)
  editingCatPicker.value = initialPicker
}

function handleSaveCategoryEdit() {
  if (!editingCatKey.value) return
  const trimmed = editingCatName.value.trim()
  if (!trimmed) return
  store.updateCategory(editingCatKey.value, {
    customLabel: trimmed,
    color: editingCatColor.value,
    icon: editingCatIcon.value,
  })
  editingCatKey.value = null
  editingCatPicker.value = null
  emit('toast', t('settings.categoryUpdatedToast'))
}

async function handleDeleteCategory(key: string) {
  if (store.categories.length <= 1) {
    emit('toast', t('settings.categoryMinOneError'))
    return
  }
  const targetCat = store.categories.find((c) => c.key === key)
  const label = targetCat ? resolveCategoryDisplayName(targetCat) : key
  const usedCount = store.transactions.filter(
    (tx) => !tx.isDeleted && tx.categoryKey === key,
  ).length
  const confirmed = await askConfirm({
    title: t('home.deleteTx'),
    message:
      usedCount > 0
        ? t('settings.deleteCategoryInUseConfirm', {
            name: label,
            count: usedCount,
          })
        : t('settings.deleteCategoryConfirm', { name: label }),
    confirmText: t('home.deleteTx'),
    tone: 'danger',
  })
  if (!confirmed) return
  const ok = store.removeCategory(key)
  if (!ok) {
    emit('toast', t('settings.categoryMinOneError'))
    return
  }
  if (editingCatKey.value === key) {
    editingCatKey.value = null
    editingCatPicker.value = null
  }
  emit('toast', t('settings.categoryDeletedToast'))
}

function handleResetCategories() {
  store.resetDefaultCategories()
  editingCatKey.value = null
  editingCatPicker.value = null
  emit('toast', t('settings.categoriesResetToast'))
}
</script>

<template>
  <div class="space-y-4">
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

      <!-- 選取任一明細收支後展開之圖案配色編輯面板（同分類樣式，含 V／X 確認取消） -->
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

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              editingEntryPicker === 'color'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300'
            "
            @click="toggleEditingEntryPicker('color')"
          >
            <span
              class="h-3 w-3 rounded-full ring-1 ring-black/15"
              :style="{ backgroundColor: editingEntryColor }"
            />
            <span>{{ t('settings.categoryColorLabel') }}</span>
            <ChevronDown
              class="h-3 w-3 transition-transform"
              :class="editingEntryPicker === 'color' ? 'rotate-180' : ''"
            />
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              editingEntryPicker === 'icon'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300'
            "
            @click="toggleEditingEntryPicker('icon')"
          >
            <CategoryIconBadge :icon="editingEntryIcon" size="xs" plain />
            <span>{{ t('settings.categoryIconLabel') }}</span>
            <ChevronDown
              class="h-3 w-3 transition-transform"
              :class="editingEntryPicker === 'icon' ? 'rotate-180' : ''"
            />
          </button>
        </div>

        <div
          v-if="editingEntryPicker === 'color'"
          class="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70"
        >
          <button
            v-for="color in ENTRY_TYPE_COLOR_PALETTE"
            :key="`entry-${color}`"
            type="button"
            class="h-6 w-6 rounded-full transition"
            :style="{ backgroundColor: color }"
            :class="[
              editingEntryColor.toLowerCase() === color.toLowerCase()
                ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                : isLightHexColor(color)
                  ? 'ring-1 ring-slate-300 hover:ring-slate-400'
                  : 'opacity-80 hover:opacity-100',
            ]"
            @click="editingEntryColor = color"
          />
          <label
            class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
          >
            <Palette class="h-3 w-3" />
            <span>{{ t('settings.customColorPicker') }}</span>
            <input v-model="editingEntryColor" type="color" class="sr-only" />
          </label>
        </div>

        <div
          v-else-if="editingEntryPicker === 'icon'"
          class="grid grid-cols-6 gap-1.5 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70"
        >
          <button
            v-for="iconKey in SELECTABLE_CATEGORY_ICONS"
            :key="`entry-icon-${iconKey}`"
            type="button"
            class="flex h-9 items-center justify-center rounded-xl transition active:scale-95"
            :style="
              editingEntryIcon === iconKey
                ? { backgroundColor: editingEntryColor }
                : undefined
            "
            :class="
              editingEntryIcon === iconKey
                ? isLightHexColor(editingEntryColor)
                  ? 'text-slate-900 shadow-sm ring-1 ring-slate-300'
                  : 'text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-200/80 dark:bg-slate-900 dark:text-slate-300'
            "
            @click="editingEntryIcon = iconKey"
          >
            <CategoryIconBadge :icon="iconKey" size="md" plain />
          </button>
        </div>
      </div>
    </div>

    <!-- 群組 2：分類 圖案配色（整合標題、還原預設、新增分類與現有分類於同一個群組色塊） -->
    <div class="space-y-3 rounded-2xl bg-slate-100/80 p-3 dark:bg-slate-800/70">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-slate-700 dark:text-slate-200">
          {{ t('settings.categoryColorsTitle') }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-emerald-600 dark:text-slate-400"
          @click="handleResetCategories"
        >
          <RotateCcw class="h-3 w-3" />
          <span>{{ t('settings.resetCategories') }}</span>
        </button>
      </div>

      <!-- 新增分類區：左側圖示底色預覽 ＋ 名稱輸入 ＋ 點擊才展開之底色／圖案選單 -->
      <div class="space-y-2.5">
        <div class="flex items-center gap-2">
          <button
            type="button"
            :title="t('settings.categoryIconLabel')"
            class="shrink-0 rounded-xl transition active:scale-95"
            @click="toggleNewCategoryPicker('icon')"
          >
            <CategoryIconBadge
              :icon="newCategoryIcon"
              :color="newCategoryColor"
              size="md"
            />
          </button>
          <input
            v-model="newCategoryName"
            type="text"
            maxlength="24"
            :placeholder="t('settings.addCategoryPlaceholder')"
            class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            @keyup.enter="handleAddCategory"
          />
          <button
            type="button"
            :disabled="!newCategoryName.trim()"
            class="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40 dark:bg-emerald-500 dark:text-slate-950"
            @click="handleAddCategory"
          >
            <Plus class="h-3.5 w-3.5" />
            <span>{{ t('settings.add') }}</span>
          </button>
        </div>

        <!-- 底色／圖案觸發膠囊（預設收合，點擊後展開對應品項） -->
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              newCategoryPicker === 'color'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
            "
            @click="toggleNewCategoryPicker('color')"
          >
            <span
              class="h-3 w-3 rounded-full ring-1 ring-black/15"
              :style="{ backgroundColor: newCategoryColor }"
            />
            <span>{{ t('settings.categoryColorLabel') }}</span>
            <ChevronDown
              class="h-3 w-3 transition-transform"
              :class="newCategoryPicker === 'color' ? 'rotate-180' : ''"
            />
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
            :class="
              newCategoryPicker === 'icon'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
            "
            @click="toggleNewCategoryPicker('icon')"
          >
            <CategoryIconBadge :icon="newCategoryIcon" size="xs" plain />
            <span>{{ t('settings.categoryIconLabel') }}</span>
            <ChevronDown
              class="h-3 w-3 transition-transform"
              :class="newCategoryPicker === 'icon' ? 'rotate-180' : ''"
            />
          </button>
        </div>

        <!-- 點擊「底色」後展開之色票與自訂調色盤 -->
        <div
          v-if="newCategoryPicker === 'color'"
          class="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
        >
          <button
            v-for="color in AVATAR_PALETTE"
            :key="color"
            type="button"
            class="h-6 w-6 rounded-full transition"
            :style="{ backgroundColor: color }"
            :class="
              newCategoryColor.toLowerCase() === color.toLowerCase()
                ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                : 'opacity-80 hover:opacity-100'
            "
            @click="newCategoryColor = color"
          />
          <label
            class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
          >
            <Palette class="h-3 w-3" />
            <span>{{ t('settings.customColorPicker') }}</span>
            <input v-model="newCategoryColor" type="color" class="sr-only" />
          </label>
        </div>

        <!-- 點擊「圖案」後展開之 24 款圖示選單 -->
        <div
          v-else-if="newCategoryPicker === 'icon'"
          class="grid grid-cols-6 gap-1.5 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
        >
          <button
            v-for="iconKey in SELECTABLE_CATEGORY_ICONS"
            :key="iconKey"
            type="button"
            class="flex h-9 items-center justify-center rounded-xl transition active:scale-95"
            :style="
              newCategoryIcon === iconKey
                ? { backgroundColor: newCategoryColor }
                : undefined
            "
            :class="
              newCategoryIcon === iconKey
                ? 'text-white shadow-sm'
                : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
            "
            @click="newCategoryIcon = iconKey"
          >
            <CategoryIconBadge :icon="iconKey" size="md" plain />
          </button>
        </div>
      </div>
      <!-- 現有分類清單（納入同一個群組色塊內） -->
      <ul class="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-xs dark:divide-slate-800 dark:bg-slate-900">
        <li v-for="cat in store.categories" :key="cat.key" class="px-2.5 py-2">
        <div
          v-if="editingCatKey === cat.key"
          class="space-y-2.5 rounded-2xl bg-slate-100/80 p-3 dark:bg-slate-800/70"
        >
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              :title="t('settings.categoryIconLabel')"
              class="shrink-0 rounded-xl transition active:scale-95"
              @click="toggleEditingCategoryPicker('icon')"
            >
              <CategoryIconBadge
                :icon="editingCatIcon"
                :color="editingCatColor"
                size="md"
              />
            </button>
            <input
              v-model="editingCatName"
              type="text"
              maxlength="24"
              class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              @keyup.enter="handleSaveCategoryEdit"
            />
            <button
              type="button"
              :disabled="!editingCatName.trim()"
              :aria-label="t('daily.saveButton')"
              class="rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              @click="handleSaveCategoryEdit"
            >
              <Check class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              :aria-label="t('confirm.cancelButton')"
              class="rounded-xl bg-white px-2 py-1.5 text-slate-500 shadow-xs dark:bg-slate-900 dark:text-slate-400"
              @click="
                editingCatKey = null;
                editingCatPicker = null
              "
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>

          <!-- 編輯模式：點擊「底色」或「圖案」才顯示選單 -->
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
              :class="
                editingCatPicker === 'color'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
              "
              @click="toggleEditingCategoryPicker('color')"
            >
              <span
                class="h-3 w-3 rounded-full ring-1 ring-black/15"
                :style="{ backgroundColor: editingCatColor }"
              />
              <span>{{ t('settings.categoryColorLabel') }}</span>
              <ChevronDown
                class="h-3 w-3 transition-transform"
                :class="editingCatPicker === 'color' ? 'rotate-180' : ''"
              />
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition"
              :class="
                editingCatPicker === 'icon'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'bg-white text-slate-600 shadow-xs hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
              "
              @click="toggleEditingCategoryPicker('icon')"
            >
              <CategoryIconBadge :icon="editingCatIcon" size="xs" plain />
              <span>{{ t('settings.categoryIconLabel') }}</span>
              <ChevronDown
                class="h-3 w-3 transition-transform"
                :class="editingCatPicker === 'icon' ? 'rotate-180' : ''"
              />
            </button>
          </div>

          <div
            v-if="editingCatPicker === 'color'"
            class="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
          >
            <button
              v-for="color in AVATAR_PALETTE"
              :key="color"
              type="button"
              class="h-6 w-6 rounded-full transition"
              :style="{ backgroundColor: color }"
              :class="
                editingCatColor.toLowerCase() === color.toLowerCase()
                  ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                  : 'opacity-80 hover:opacity-100'
              "
              @click="editingCatColor = color"
            />
            <label
              class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-600 dark:text-slate-300"
            >
              <Palette class="h-3 w-3" />
              <span>{{ t('settings.customColorPicker') }}</span>
              <input v-model="editingCatColor" type="color" class="sr-only" />
            </label>
          </div>

          <div
            v-else-if="editingCatPicker === 'icon'"
            class="grid grid-cols-6 gap-1.5 rounded-xl bg-white p-2.5 shadow-xs dark:bg-slate-900"
          >
            <button
              v-for="iconKey in SELECTABLE_CATEGORY_ICONS"
              :key="iconKey"
              type="button"
              class="flex h-9 items-center justify-center rounded-xl transition active:scale-95"
              :style="
                editingCatIcon === iconKey
                  ? { backgroundColor: editingCatColor }
                  : undefined
              "
              :class="
                editingCatIcon === iconKey
                  ? 'text-white shadow-sm'
                  : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
              "
              @click="editingCatIcon = iconKey"
            >
              <CategoryIconBadge :icon="iconKey" size="md" plain />
            </button>
          </div>
        </div>

        <div v-else class="flex items-center justify-between gap-2">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-85"
            @click="startEditCategory(cat)"
          >
            <CategoryIconBadge
              :icon="cat.icon"
              :category-key="cat.key"
              :color="cat.color"
              size="md"
            />
            <span
              class="truncate text-sm font-medium text-slate-800 dark:text-slate-100"
            >
              {{ resolveCategoryDisplayName(cat) }}
            </span>
          </button>
          <div class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              :aria-label="t('home.editTx')"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950/60"
              @click="startEditCategory(cat)"
            >
              <Pencil class="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              :aria-label="t('home.deleteTx')"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
              @click="handleDeleteCategory(cat.key)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        </li>
      </ul>
    </div>
  </div>
</template>
