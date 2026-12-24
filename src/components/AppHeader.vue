<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  LayoutGrid,
  Loader2,
  Receipt,
  Settings,
} from 'lucide-vue-next'
import MoneyText from '@/components/MoneyText.vue'

interface Props {
  activeView: 'home' | 'project_create' | 'project_workspace'
  title: string
  activeProjectCurrency?: string
  hasNonDeletedProjects: boolean
  activeProjectsCount: number
  googleDriveStatus: string
  googleCloudButtonTitle: string
  /** 專案大卡片捲出畫面後，在導覽列內精簡顯示累計支出 */
  showCompactTotalSpent?: boolean
  compactTotalSpentAmount?: number
}

const props = withDefaults(defineProps<Props>(), {
  activeProjectCurrency: undefined,
  showCompactTotalSpent: false,
  compactTotalSpentAmount: 0,
})

const emit = defineEmits<{
  navigateHome: []
  goHomeBrand: []
  openAllProjects: []
  clickGoogleCloud: []
  openSettings: []
  headerHeightChange: [heightPx: number]
}>()

const { t } = useI18n()

const headerRef = ref<HTMLElement | null>(null)
let resizeObserver: ResizeObserver | null = null
let lastReportedHeight = -1

function syncHeaderHeight() {
  const el = headerRef.value
  if (!el || typeof document === 'undefined') return
  const rect = el.getBoundingClientRect()
  const heightPx = Math.round(rect.height * 100) / 100
  if (heightPx <= 0 || heightPx === lastReportedHeight) return
  lastReportedHeight = heightPx
  document.documentElement.style.setProperty(
    '--app-header-height',
    `${heightPx}px`,
  )
  emit('headerHeightChange', heightPx)
}

onMounted(() => {
  syncHeaderHeight()
  if (typeof ResizeObserver !== 'undefined' && headerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      syncHeaderHeight()
    })
    resizeObserver.observe(headerRef.value)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', syncHeaderHeight, { passive: true })
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', syncHeaderHeight)
  }
})
</script>

<template>
  <!-- Apple 極簡毛玻璃頂部導覽列（支援 iOS Safe Area、工作區捲出大卡片後精簡顯示累計支出） -->
  <header
    ref="headerRef"
    class="app-header safe-top sticky top-0 z-30 border-b border-black/[0.06] bg-[#F2F2F7]/85 backdrop-blur-xl transition-colors dark:border-white/10 dark:bg-[#090B10]/85"
  >
    <div
      class="safe-x mx-auto flex h-13 max-w-xl items-center justify-between gap-1.5 py-2 sm:gap-2 md:max-w-3xl lg:max-w-5xl"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <!-- 專案工作區：返回鍵（以記帳幣別 ＋ 專案名稱取代「返回」） -->
        <button
          v-if="props.activeView === 'project_workspace'"
          type="button"
          :aria-label="t('home.backToHome')"
          :title="props.title"
          class="-ml-1 inline-flex min-w-0 items-center gap-1.5 rounded-full px-1.5 py-1 text-sm font-bold text-slate-900 transition hover:bg-black/[0.05] active:scale-95 dark:text-white dark:hover:bg-white/10 sm:px-2"
          @click="emit('navigateHome')"
        >
          <ArrowLeft class="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span
            v-if="props.activeProjectCurrency"
            class="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
            :class="props.showCompactTotalSpent ? 'hidden sm:inline-block' : ''"
          >
            {{ props.activeProjectCurrency }}
          </span>
          <span class="truncate">{{ props.title }}</span>
        </button>

        <!-- 建立專案頁：返回鍵 + 標題 -->
        <template v-else-if="props.activeView === 'project_create'">
          <button
            type="button"
            :aria-label="t('home.backToHome')"
            class="-ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-black/[0.06] active:scale-95 dark:text-slate-300 dark:hover:bg-white/10"
            @click="emit('navigateHome')"
          >
            <ArrowLeft class="h-4 w-4" />
          </button>
          <h1
            class="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base"
          >
            {{ props.title }}
          </h1>
        </template>

        <!-- 首頁：品牌收據圖示 + 名稱 -->
        <template v-else>
          <button
            type="button"
            :aria-label="t('home.backToHome')"
            :title="t('app.name')"
            class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-emerald-400 shadow-sm transition hover:scale-105 active:scale-95 dark:bg-emerald-500/20"
            @click="emit('goHomeBrand')"
          >
            <Receipt class="h-3.5 w-3.5" />
          </button>
          <h1
            class="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white"
          >
            {{ props.title }}
          </h1>
        </template>
      </div>

      <div class="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <!-- 大卡片捲出後：於導覽列內以單行小標籤精簡保留「累計支出（金額）」 -->
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0 -translate-y-0.5 scale-95"
          enter-to-class="opacity-100 translate-y-0 scale-100"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="opacity-100 translate-y-0 scale-100"
          leave-to-class="opacity-0 -translate-y-0.5 scale-95"
        >
          <div
            v-if="
              props.activeView === 'project_workspace' &&
              props.showCompactTotalSpent &&
              props.activeProjectCurrency
            "
            data-testid="compact-total-spent"
            class="app-header-spent-pill inline-flex h-7 max-w-[11.5rem] shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 text-[11px] leading-none dark:border-emerald-400/25 dark:bg-emerald-500/15 sm:h-8 sm:max-w-none sm:gap-1.5 sm:px-2.5 sm:text-xs"
          >
            <span class="shrink-0 font-medium text-slate-600 dark:text-slate-300">
              {{ t('project.totalSpent') }}
            </span>
            <MoneyText
              :amount="props.compactTotalSpentAmount"
              :currency="props.activeProjectCurrency"
              class="truncate font-extrabold text-emerald-700 dark:text-emerald-300"
            />
          </div>
        </Transition>

        <button
          v-if="
            props.activeView === 'project_workspace' &&
            props.hasNonDeletedProjects
          "
          type="button"
          :aria-label="
            t('home.viewAllProjects', { count: props.activeProjectsCount })
          "
          :title="
            t('home.viewAllProjects', { count: props.activeProjectsCount })
          "
          class="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-black/[0.05] text-[11px] font-semibold text-slate-700 transition hover:bg-black/[0.09] dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
          :class="
            props.showCompactTotalSpent
              ? 'w-8 justify-center px-0 sm:w-auto sm:px-2.5'
              : 'px-2.5'
          "
          @click="emit('openAllProjects')"
        >
          <LayoutGrid class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span :class="props.showCompactTotalSpent ? 'hidden sm:inline' : ''">
            {{
              t('home.viewAllProjects', {
                count: props.activeProjectsCount,
              })
            }}
          </span>
        </button>

        <!-- Google 雲端跨裝置同步快捷按鈕（無框輕量圓角膠囊） -->
        <button
          type="button"
          :aria-label="props.googleCloudButtonTitle"
          :title="props.googleCloudButtonTitle"
          class="relative inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11px] font-semibold transition active:scale-95 sm:px-2.5"
          :class="
            props.googleDriveStatus === 'synced'
              ? 'bg-sky-500/12 text-sky-700 hover:bg-sky-500/20 dark:bg-sky-400/15 dark:text-sky-300'
              : props.googleDriveStatus === 'pending' ||
                  props.googleDriveStatus === 'needs_auth'
                ? 'bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:bg-amber-400/15 dark:text-amber-300'
                : props.googleDriveStatus === 'error'
                  ? 'bg-rose-500/12 text-rose-700 hover:bg-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300'
                  : 'bg-black/[0.05] text-slate-600 hover:bg-black/[0.09] hover:text-slate-900 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15'
          "
          @click="emit('clickGoogleCloud')"
        >
          <Loader2
            v-if="props.googleDriveStatus === 'syncing'"
            class="h-3.5 w-3.5 animate-spin text-sky-500"
          />
          <CloudOff
            v-else-if="props.googleDriveStatus === 'offline'"
            class="h-3.5 w-3.5 text-slate-400"
          />
          <Cloud v-else class="h-3.5 w-3.5" />
          <span
            v-if="props.googleDriveStatus === 'needs_auth'"
            class="hidden sm:inline"
          >
            {{ t('backup.googleShortReconnect') }}
          </span>
          <span
            v-else-if="props.googleDriveStatus === 'synced'"
            class="h-1.5 w-1.5 rounded-full bg-emerald-500"
          />
          <span
            v-else-if="props.googleDriveStatus === 'pending'"
            class="h-1.5 w-1.5 rounded-full bg-amber-500"
          />
        </button>

        <!-- 右上角設定齒輪按鈕 -->
        <button
          type="button"
          :aria-label="t('settings.title')"
          :title="t('settings.title')"
          class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-slate-600 transition hover:bg-black/[0.09] hover:text-slate-900 active:scale-95 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
          @click="emit('openSettings')"
        >
          <Settings class="h-4 w-4" />
        </button>
      </div>
    </div>
  </header>
</template>
