<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-vue-next'
import CategoryIconBadge from '@/components/CategoryIconBadge.vue'
import ColorIconPickerPanel from '@/components/settings/ColorIconPickerPanel.vue'
import {
  isValidCategoryIconKey,
  resolveDefaultCategoryIcon,
  type CategoryIconKey,
} from '@/core/categoryIcons'
import {
  AVATAR_PALETTE,
  useLedgerStore,
  type ManagedCategory,
} from '@/stores/ledgerStore'
import { askConfirm } from '@/composables/useConfirm'

const emit = defineEmits<{
  (e: 'toast', message: string): void
}>()

const { t } = useI18n()
const store = useLedgerStore()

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

function cancelEditCategory() {
  editingCatKey.value = null
  editingCatPicker.value = null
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
  cancelEditCategory()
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
    cancelEditCategory()
  }
  emit('toast', t('settings.categoryDeletedToast'))
}

function handleResetCategories() {
  store.resetDefaultCategories()
  cancelEditCategory()
  emit('toast', t('settings.categoriesResetToast'))
}
</script>

<template>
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

    <!-- 新增分類區 -->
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

      <ColorIconPickerPanel
        v-model:color="newCategoryColor"
        v-model:icon="newCategoryIcon"
        :active-picker="newCategoryPicker"
        :palette="AVATAR_PALETTE"
        surface="card"
        @toggle-picker="toggleNewCategoryPicker"
      />
    </div>

    <!-- 現有分類清單 -->
    <ul
      class="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-xs dark:divide-slate-800 dark:bg-slate-900"
    >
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
              @click="cancelEditCategory"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>

          <ColorIconPickerPanel
            v-model:color="editingCatColor"
            v-model:icon="editingCatIcon"
            :active-picker="editingCatPicker"
            :palette="AVATAR_PALETTE"
            surface="card"
            @toggle-picker="toggleEditingCategoryPicker"
          />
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
</template>
