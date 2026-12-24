import { getCurrentInstance, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export interface UseProjectStickyHeaderOptions {
  /** 專案頂部大卡片容器 ref */
  heroRef: Ref<HTMLElement | null>
  /** 位於分頁列正上方的 1px sentinel 元素 ref，用來判斷分頁列是否已吸附 */
  stickySentinelRef: Ref<HTMLElement | null>
  /** 頂部導覽列即時高度（px），決定 IntersectionObserver 的上緣偏移 */
  headerHeightPx: Ref<number>
}

export interface UseProjectStickyHeaderReturn {
  /** 大卡片是否已捲出頂部導覽列下方 */
  isHeroScrolledOut: Ref<boolean>
  /** 分頁與搜尋列是否正處於吸附狀態 */
  isTabsStuck: Ref<boolean>
  /** 重置所有偵測狀態（切專案或離開視圖時使用） */
  reset: () => void
}

/**
 * 以 IntersectionObserver 偵測專案頂部大卡片是否捲出視窗，
 * 以及分頁與搜尋列是否進入置頂吸附狀態（避免高頻監聽 scroll 事件）。
 */
export function useProjectStickyHeader(
  options: UseProjectStickyHeaderOptions,
): UseProjectStickyHeaderReturn {
  const isHeroScrolledOut = ref(false)
  const isTabsStuck = ref(false)

  let heroObserver: IntersectionObserver | null = null
  let sentinelObserver: IntersectionObserver | null = null

  function disconnectObservers() {
    heroObserver?.disconnect()
    heroObserver = null
    sentinelObserver?.disconnect()
    sentinelObserver = null
  }

  function reset() {
    isHeroScrolledOut.value = false
    isTabsStuck.value = false
  }

  function setupObservers() {
    disconnectObservers()
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return
    }

    const offsetPx = Math.max(0, Math.round(options.headerHeightPx.value))
    const rootMargin = `-${offsetPx}px 0px 0px 0px`

    const heroEl = options.heroRef.value
    if (heroEl) {
      heroObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1]
          if (!entry) return
          // 當大卡片未相交且底邊已通過導覽列下緣時，判定為已捲出畫面
          isHeroScrolledOut.value =
            !entry.isIntersecting && entry.boundingClientRect.bottom <= offsetPx + 2
        },
        {
          root: null,
          rootMargin,
          threshold: 0,
        },
      )
      heroObserver.observe(heroEl)
    }

    const sentinelEl = options.stickySentinelRef.value
    if (sentinelEl) {
      sentinelObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1]
          if (!entry) return
          isTabsStuck.value =
            !entry.isIntersecting && entry.boundingClientRect.top <= offsetPx + 2
        },
        {
          root: null,
          rootMargin,
          threshold: 0,
        },
      )
      sentinelObserver.observe(sentinelEl)
    }
  }

  if (getCurrentInstance()) {
    onMounted(() => {
      setupObservers()
    })

    onBeforeUnmount(() => {
      disconnectObservers()
      reset()
    })
  } else {
    setupObservers()
  }

  watch(
    [options.heroRef, options.stickySentinelRef, options.headerHeightPx],
    () => {
      setupObservers()
    },
    { flush: 'post' },
  )

  return {
    isHeroScrolledOut,
    isTabsStuck,
    reset,
  }
}
