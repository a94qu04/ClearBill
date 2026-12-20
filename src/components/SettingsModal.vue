<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Droplets, Heart, Moon, RefreshCw, Sun, X } from 'lucide-vue-next'
import SettingsAppearanceSection from '@/components/settings/SettingsAppearanceSection.vue'
import SettingsBackupSection from '@/components/settings/SettingsBackupSection.vue'
import SettingsCategoriesSection from '@/components/settings/SettingsCategoriesSection.vue'
import SettingsCloudSyncSection from '@/components/settings/SettingsCloudSyncSection.vue'
import SettingsProfileSection from '@/components/settings/SettingsProfileSection.vue'
import SettingsRatesSection from '@/components/settings/SettingsRatesSection.vue'
import SettingsTrashSection from '@/components/settings/SettingsTrashSection.vue'
import { useModalLayer } from '@/composables/useModalLayer'
import type { HomeProjectCardLayout } from '@/core/projectCardLayout'
import type { AppTheme } from '@/core/theme'
import { checkForPwaUpdate } from '@/platform/pwaUpdater'

export type SettingsTab =
  | 'profile'
  | 'appearance'
  | 'rates'
  | 'categories'
  | 'data'

interface Props {
  open: boolean
  theme: AppTheme
  cardLayout: HomeProjectCardLayout
  initialTab?: SettingsTab
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'profile',
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'setTheme', theme: AppTheme): void
  (e: 'setCardLayout', layout: HomeProjectCardLayout): void
  (e: 'toast', message: string): void
  (e: 'restored', projectId?: string): void
  (e: 'selectProject', projectId: string): void
}>()

const { t } = useI18n()

const appVersionShort = `v${__APP_VERSION__}`
const appCommitShort = __APP_COMMIT__ || ''
const appVersionLabel = appCommitShort
  ? `${appVersionShort} · ${appCommitShort}`
  : appVersionShort

const checkingUpdate = ref(false)

async function handleCheckAppUpdate() {
  if (checkingUpdate.value) return
  checkingUpdate.value = true
  try {
    const result = await checkForPwaUpdate({ manual: true })
    if (result === 'updated') {
      emit('toast', t('settings.updateFoundToast'))
    } else if (result === 'up-to-date') {
      emit(
        'toast',
        t('settings.updateUpToDateToast', { version: appVersionLabel }),
      )
    } else if (result === 'offline') {
      emit('toast', t('settings.updateOfflineToast'))
    } else if (result === 'unsupported') {
      emit('toast', t('settings.updateUnsupportedToast'))
    } else {
      emit('toast', t('settings.updateFailedToast'))
    }
  } finally {
    checkingUpdate.value = false
  }
}

const dialogRef = ref<HTMLElement | null>(null)

useModalLayer(
  () => props.open,
  () => emit('close'),
  dialogRef,
)

const activeTab = ref<SettingsTab>(props.initialTab)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      activeTab.value = props.initialTab
    }
  },
)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-label="t('settings.title')"
        class="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
        @click.self="emit('close')"
      >
        <aside
          class="app-drawer safe-top safe-drawer-x flex h-full w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        >
          <!-- 標題列（與標題同排提供四外觀快速圖示切換、版本號與關閉鈕） -->
          <div
            class="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-4 dark:border-slate-800 sm:px-5"
          >
            <h2
              class="truncate text-base font-bold text-slate-900 dark:text-white"
            >
              {{ t('settings.title') }}
            </h2>
            <div class="flex shrink-0 items-center gap-1.5">
              <!-- 外觀主題純圖示快速切換（淺色 / 深色 / 可愛風 / Liquid Glass） -->
              <div
                role="group"
                :aria-label="t('settings.appearance')"
                class="inline-flex items-center rounded-full bg-slate-100 p-0.5 dark:bg-slate-800"
              >
                <button
                  type="button"
                  :aria-label="t('settings.themeLight')"
                  :title="t('settings.themeLight')"
                  :aria-pressed="theme === 'light'"
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full transition"
                  :class="
                    theme === 'light'
                      ? 'bg-white text-amber-500 shadow-xs'
                      : 'text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="emit('setTheme', 'light')"
                >
                  <Sun class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  :aria-label="t('settings.themeDark')"
                  :title="t('settings.themeDark')"
                  :aria-pressed="theme === 'dark'"
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full transition"
                  :class="
                    theme === 'dark'
                      ? 'bg-slate-700 text-emerald-400 shadow-xs'
                      : 'text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  "
                  @click="emit('setTheme', 'dark')"
                >
                  <Moon class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  :aria-label="t('settings.themeCute')"
                  :title="t('settings.themeCute')"
                  :aria-pressed="theme === 'cute'"
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full transition"
                  :class="
                    theme === 'cute'
                      ? 'bg-[#FFE4EC] text-rose-500 shadow-xs'
                      : 'text-slate-400 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-300'
                  "
                  @click="emit('setTheme', 'cute')"
                >
                  <Heart class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  :aria-label="t('settings.themeGlass')"
                  :title="t('settings.themeGlass')"
                  :aria-pressed="theme === 'glass'"
                  class="inline-flex h-6 w-6 items-center justify-center rounded-full transition"
                  :class="
                    theme === 'glass'
                      ? 'bg-sky-100 text-sky-600 shadow-xs'
                      : 'text-slate-400 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300'
                  "
                  @click="emit('setTheme', 'glass')"
                >
                  <Droplets class="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                :disabled="checkingUpdate"
                :title="t('settings.checkUpdateTooltip')"
                :aria-label="
                  t('settings.checkUpdateAria', { version: appVersionLabel })
                "
                class="inline-flex h-7 items-center gap-1 rounded-xl bg-slate-100 px-2 font-mono font-semibold text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300"
                @click="handleCheckAppUpdate"
              >
                <RefreshCw
                  class="h-2.5 w-2.5 shrink-0"
                  :class="{ 'animate-spin': checkingUpdate }"
                />
                <span class="hidden flex-col items-start justify-center leading-none min-[360px]:flex">
                  <span class="text-[9px] leading-[11px] tracking-tight">
                    {{ appVersionShort }}
                  </span>
                  <span
                    v-if="appCommitShort"
                    class="text-[8px] leading-[10px] tracking-tight opacity-75"
                  >
                    {{ appCommitShort }}
                  </span>
                </span>
              </button>
              <button
                type="button"
                :aria-label="t('settings.close')"
                class="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                @click="emit('close')"
              >
                <X class="h-5 w-5" />
              </button>
            </div>
          </div>

          <!-- 五大同級分頁導覽：個人 / 外觀 / 匯率 / 分類 / 資料 -->
          <nav
            class="grid grid-cols-5 gap-1 border-b border-slate-100 bg-slate-50 p-1.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950/60"
          >
            <button
              type="button"
              class="rounded-lg py-1.5 transition"
              :class="
                activeTab === 'profile'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              "
              @click="activeTab = 'profile'"
            >
              {{ t('settings.tabProfile') }}
            </button>
            <button
              type="button"
              class="rounded-lg py-1.5 transition"
              :class="
                activeTab === 'appearance'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              "
              @click="activeTab = 'appearance'"
            >
              {{ t('settings.tabAppearance') }}
            </button>
            <button
              type="button"
              class="rounded-lg py-1.5 transition"
              :class="
                activeTab === 'rates'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              "
              @click="activeTab = 'rates'"
            >
              {{ t('settings.tabRates') }}
            </button>
            <button
              type="button"
              class="rounded-lg py-1.5 transition"
              :class="
                activeTab === 'categories'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              "
              @click="activeTab = 'categories'"
            >
              {{ t('settings.tabCategories') }}
            </button>
            <button
              type="button"
              class="rounded-lg py-1.5 transition"
              :class="
                activeTab === 'data'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              "
              @click="activeTab = 'data'"
            >
              {{ t('settings.tabData') }}
            </button>
          </nav>

          <!-- 分頁內容區 -->
          <div class="safe-sheet-pb min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5">
            <!-- 分頁 1：個人（我的成員檔案 ＋ Google 雲端同步 ＋ 介面語言） -->
            <SettingsProfileSection
              v-if="activeTab === 'profile'"
              @toast="emit('toast', $event)"
            >
              <template #after-profile>
                <SettingsCloudSyncSection @toast="emit('toast', $event)" />
              </template>
            </SettingsProfileSection>

            <!-- 分頁 2：外觀（外觀主題 ＋ 首頁專案小卡顯示模式） -->
            <SettingsAppearanceSection
              v-else-if="activeTab === 'appearance'"
              :theme="theme"
              :card-layout="cardLayout"
              @set-theme="emit('setTheme', $event)"
              @set-card-layout="emit('setCardLayout', $event)"
            />

            <!-- 分頁 2：消費分類管理 -->
            <SettingsCategoriesSection
              v-else-if="activeTab === 'categories'"
              @toast="emit('toast', $event)"
            />

            <!-- 分頁 3：匯率（每小時即時匯率看板 ＋ 常用幣別管理） -->
            <SettingsRatesSection
              v-else-if="activeTab === 'rates'"
              @toast="emit('toast', $event)"
            />

            <!-- 分頁 4：資料（本地備份 ＋ 已封存專案 ＋ 最近刪除回收桶） -->
            <div v-else-if="activeTab === 'data'" class="space-y-6">
              <SettingsBackupSection @toast="emit('toast', $event)" />
              <SettingsTrashSection
                @toast="emit('toast', $event)"
                @restored="emit('restored', $event)"
                @select-project="emit('selectProject', $event)"
                @close="emit('close')"
              />
            </div>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>
