import { defineComponent, h, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useProjectStickyHeader } from '@/composables/useProjectStickyHeader'

interface MockObserverInstance {
  callback: IntersectionObserverCallback
  options: IntersectionObserverInit | undefined
  observed: Element[]
  disconnected: boolean
  observe: (el: Element) => void
  unobserve: (el: Element) => void
  disconnect: () => void
  trigger: (entry: Partial<IntersectionObserverEntry>) => void
}

function makeRect(overrides: Partial<DOMRectReadOnly> = {}): DOMRectReadOnly {
  return {
    x: 0,
    y: 0,
    width: 375,
    height: 180,
    top: 0,
    right: 375,
    bottom: 180,
    left: 0,
    toJSON: () => ({}),
    ...overrides,
  }
}

describe('useProjectStickyHeader', () => {
  let instances: MockObserverInstance[] = []
  let originalWindow: typeof globalThis.window
  let originalIO: typeof globalThis.IntersectionObserver

  beforeEach(() => {
    instances = []
    originalWindow = globalThis.window
    originalIO = globalThis.IntersectionObserver

    // Vitest 環境為 node，提供最小化的 window 與 IntersectionObserver 替身
    if (typeof globalThis.window === 'undefined') {
      ;(globalThis as unknown as { window: Record<string, unknown> }).window = {}
    }

    class MockIntersectionObserver {
      callback: IntersectionObserverCallback
      options: IntersectionObserverInit | undefined
      observed: Element[] = []
      disconnected = false

      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        this.callback = callback
        this.options = options
        instances.push(this)
      }

      observe(el: Element) {
        this.observed.push(el)
      }

      unobserve(el: Element) {
        this.observed = this.observed.filter((item) => item !== el)
      }

      disconnect() {
        this.disconnected = true
      }

      trigger(partial: Partial<IntersectionObserverEntry>) {
        const entry = {
          boundingClientRect: makeRect(),
          intersectionRatio: 0,
          intersectionRect: makeRect({ height: 0, bottom: 0 }),
          isIntersecting: false,
          rootBounds: null,
          target: this.observed[0] ?? ({} as Element),
          time: Date.now(),
          ...partial,
        } as IntersectionObserverEntry
        this.callback([entry], this as unknown as IntersectionObserver)
      }
    }

    globalThis.IntersectionObserver =
      MockIntersectionObserver as unknown as typeof IntersectionObserver
  })

  afterEach(() => {
    globalThis.IntersectionObserver = originalIO
    if (originalWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window
    } else {
      globalThis.window = originalWindow
    }
    vi.restoreAllMocks()
  })

  it('依 headerHeightPx 設定 rootMargin 並正確偵測大卡片捲出與分頁列吸附', async () => {
    const heroEl = {} as HTMLElement
    const sentinelEl = {} as HTMLElement
    const heroRef = ref<HTMLElement | null>(heroEl)
    const sentinelRef = ref<HTMLElement | null>(sentinelEl)
    const headerHeightPx = ref(53)

    let state!: ReturnType<typeof useProjectStickyHeader>
    const Comp = defineComponent({
      setup() {
        state = useProjectStickyHeader({
          heroRef,
          stickySentinelRef: sentinelRef,
          headerHeightPx,
        })
        return () => h('div')
      },
    })

    // 觸發 setup 與 watch
    const setupResult = Comp.setup?.({}, {} as never)
    expect(setupResult).toBeDefined()
    headerHeightPx.value = 54
    await nextTick()

    expect(instances.length).toBeGreaterThanOrEqual(2)
    const heroObs = instances[instances.length - 2]
    const sentinelObs = instances[instances.length - 1]
    expect(heroObs.options?.rootMargin).toBe('-54px 0px 0px 0px')
    expect(sentinelObs.options?.rootMargin).toBe('-54px 0px 0px 0px')

    // 大卡片在畫面內 → false
    heroObs.trigger({
      isIntersecting: true,
      boundingClientRect: makeRect({ top: 60, bottom: 240 }),
    })
    expect(state.isHeroScrolledOut.value).toBe(false)

    // 大卡片完全捲出導覽列上方 → true
    heroObs.trigger({
      isIntersecting: false,
      boundingClientRect: makeRect({ top: -150, bottom: 30 }),
    })
    expect(state.isHeroScrolledOut.value).toBe(true)

    // 若未相交但在畫面下方（例如頁面底部），不應誤判為已捲出上方
    heroObs.trigger({
      isIntersecting: false,
      boundingClientRect: makeRect({ top: 900, bottom: 1080 }),
    })
    expect(state.isHeroScrolledOut.value).toBe(false)

    // 分頁列 sentinel 捲過導覽列下緣 → 進入吸附狀態
    sentinelObs.trigger({
      isIntersecting: false,
      boundingClientRect: makeRect({ top: 40, bottom: 41, height: 1 }),
    })
    expect(state.isTabsStuck.value).toBe(true)

    // 捲回頂部 → 解除吸附狀態
    sentinelObs.trigger({
      isIntersecting: true,
      boundingClientRect: makeRect({ top: 260, bottom: 261, height: 1 }),
    })
    expect(state.isTabsStuck.value).toBe(false)

    // reset 應清除所有狀態
    heroObs.trigger({
      isIntersecting: false,
      boundingClientRect: makeRect({ top: -180, bottom: 0 }),
    })
    sentinelObs.trigger({
      isIntersecting: false,
      boundingClientRect: makeRect({ top: 10, bottom: 11, height: 1 }),
    })
    expect(state.isHeroScrolledOut.value).toBe(true)
    expect(state.isTabsStuck.value).toBe(true)

    state.reset()
    expect(state.isHeroScrolledOut.value).toBe(false)
    expect(state.isTabsStuck.value).toBe(false)
  })
})
