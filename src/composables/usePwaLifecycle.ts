import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  detectInAppBrowser,
  shouldShowIosPwaInstallPrompt,
} from '@/core/inAppBrowser'
import {
  getThemeMetaColor,
  isDarkTheme,
  normalizeAppTheme,
  resolveInitialTheme,
  THEME_STORAGE_KEY,
  type AppTheme,
} from '@/core/theme'
import {
  DEFAULT_HOME_PROJECT_CARD_LAYOUT,
  HOME_CARD_LAYOUT_STORAGE_KEY,
  resolveHomeProjectCardLayout,
  type HomeProjectCardLayout,
} from '@/core/projectCardLayout'
import { useLedgerStore } from '@/stores/ledgerStore'

export interface UsePwaLifecycleOptions {
  /** IndexedDB 初始化並啟動背景同步後呼叫（通常用於處理初次 Hash 路由） */
  onReady?: () => void
}

/**
 * 管理 App 的主題切換、裝置觸控偵測、內建瀏覽器提醒、
 * PWA 線上／前景喚醒同步、每小時匯率刷新與 IndexedDB 啟動流程。
 */
export function usePwaLifecycle(options: UsePwaLifecycleOptions = {}) {
  const store = useLedgerStore()

  const theme = ref<AppTheme>('light')
  const isDark = computed(() => isDarkTheme(theme.value))
  const homeCardLayout = ref<HomeProjectCardLayout>(
    DEFAULT_HOME_PROJECT_CARD_LAYOUT,
  )
  const isTouchDevice = ref(false)
  const inAppBrowser = ref(detectInAppBrowser())
  const inAppBannerDismissed = ref(false)
  const showIosInstallBanner = ref(shouldShowIosPwaInstallPrompt())
  const iosInstallBannerDismissed = ref(false)

  let hourlyRatesTimer: ReturnType<typeof setInterval> | null = null

  function syncThemeToDom(nextTheme: AppTheme) {
    if (typeof document === 'undefined') return
    document.documentElement.dataset.theme = nextTheme
    document.documentElement.classList.toggle('dark', isDarkTheme(nextTheme))
    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) {
      themeMeta.setAttribute('content', getThemeMetaColor(nextTheme))
    }
  }

  function initTheme() {
    if (typeof window === 'undefined') return
    let saved: string | null = null
    try {
      saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    } catch {
      // 忽略私密瀏覽或停用儲存空間之例外
    }
    const domTheme = normalizeAppTheme(document.documentElement.dataset.theme)
    const prefersDark =
      window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
    theme.value =
      normalizeAppTheme(saved) ??
      domTheme ??
      resolveInitialTheme(saved, prefersDark)
    syncThemeToDom(theme.value)
  }

  function setTheme(nextTheme: AppTheme) {
    const normalized = normalizeAppTheme(nextTheme) ?? 'light'
    theme.value = normalized
    syncThemeToDom(normalized)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized)
      } catch {
        // 忽略私密瀏覽或儲存空間已滿之例外
      }
    }
  }

  function initHomeCardLayout() {
    if (typeof window === 'undefined') return
    let saved: string | null = null
    try {
      saved = window.localStorage.getItem(HOME_CARD_LAYOUT_STORAGE_KEY)
    } catch {
      // 忽略私密瀏覽或停用儲存空間之例外
    }
    homeCardLayout.value = resolveHomeProjectCardLayout(saved)
  }

  function setHomeCardLayout(nextLayout: HomeProjectCardLayout) {
    const normalized = resolveHomeProjectCardLayout(nextLayout)
    homeCardLayout.value = normalized
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(HOME_CARD_LAYOUT_STORAGE_KEY, normalized)
      } catch {
        // 忽略私密瀏覽或儲存空間已滿之例外
      }
    }
  }

  function detectTouchDevice() {
    if (typeof window === 'undefined') return
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
    const touchPoints = navigator.maxTouchPoints ?? 0
    isTouchDevice.value = coarsePointer || touchPoints > 0
  }

  function handleNetworkOnline() {
    void store.startAllSharedProjectListeners()
    void store.flushAllSharedProjectsOutbox()
    void store.tryBackgroundGoogleDriveSync(true)
    void store.refreshExchangeRates(false)
  }

  function handleVisibilityChange() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void store.startAllSharedProjectListeners()
      void store.flushAllSharedProjectsOutbox()
      void store.tryBackgroundGoogleDriveSync(false)
      void store.refreshExchangeRates(false)
    }
  }

  onMounted(async () => {
    initTheme()
    initHomeCardLayout()
    detectTouchDevice()
    void store.refreshExchangeRates(false)
    if (typeof window !== 'undefined') {
      hourlyRatesTimer = setInterval(() => {
        void store.refreshExchangeRates(false)
      }, store.liveRatesCacheTtlMs)
    }
    await store.initFromIndexedDb()
    void store.startAllSharedProjectListeners()
    void store.flushAllSharedProjectsOutbox()
    void store.tryBackgroundGoogleDriveSync(false)
    options.onReady?.()
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleNetworkOnline)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
  })

  onBeforeUnmount(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleNetworkOnline)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
    store.stopAllSharedProjectListeners()
    if (hourlyRatesTimer) {
      clearInterval(hourlyRatesTimer)
      hourlyRatesTimer = null
    }
  })

  return {
    theme,
    isDark,
    setTheme,
    homeCardLayout,
    setHomeCardLayout,
    isTouchDevice,
    inAppBrowser,
    inAppBannerDismissed,
    showIosInstallBanner,
    iosInstallBannerDismissed,
  }
}
