import { describe, expect, it, vi } from 'vitest'
import {
  createPwaUpdater,
  type PwaRegisterSwOptions,
  type PwaSwRegistrationLike,
} from '@/platform/pwaUpdater'

function createFakeEventTarget() {
  const listeners = new Map<string, Set<EventListener>>()
  return {
    addEventListener(type: string, listener: EventListener) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(listener)
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener)
    },
    dispatch(type: string) {
      const set = listeners.get(type)
      if (!set) return
      for (const listener of [...set]) {
        listener({ type } as Event)
      }
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0
    },
  }
}

function createHarness(options?: {
  hasController?: boolean
  online?: boolean
  visible?: boolean
  editingForm?: boolean
  fetchOk?: boolean
}) {
  const docTarget = createFakeEventTarget()
  const winTarget = createFakeEventTarget()
  const swTarget = createFakeEventTarget()

  let online = options?.online ?? true
  let visible = options?.visible ?? true
  let editingForm = options?.editingForm ?? false
  let nowMs = 1_000_000

  const updateSwSpy = vi.fn(async (_reloadPage?: boolean) => {})
  const reloadSpy = vi.fn()
  const fetchSpy = vi.fn(async () => ({ ok: options?.fetchOk ?? true }))
  const regUpdateSpy = vi.fn(async () => {})

  const registration: PwaSwRegistrationLike = {
    installing: null,
    waiting: null,
    update: regUpdateSpy,
  }

  let intervalCb: (() => void) | null = null
  const clearIntervalSpy = vi.fn()

  const swContainer = {
    controller: options?.hasController === false ? null : ({} as ServiceWorker),
    addEventListener: swTarget.addEventListener,
    removeEventListener: swTarget.removeEventListener,
    getRegistration: vi.fn(async () => registration),
  } as unknown as ServiceWorkerContainer

  const updater = createPwaUpdater({
    registerSw: (regOpts?: PwaRegisterSwOptions) => {
      regOpts?.onRegisteredSW?.('/ClearBill/sw.js', registration)
      return updateSwSpy
    },
    getServiceWorkerContainer: () => swContainer,
    isOnline: () => online,
    isDocumentVisible: () => visible,
    isUserEditingForm: () => editingForm,
    reloadPage: reloadSpy,
    fetchImpl: fetchSpy,
    now: () => nowMs,
    autoCheckCooldownMs: 60_000,
    periodicCheckIntervalMs: 30 * 60 * 1000,
    addWindowListener: winTarget.addEventListener,
    removeWindowListener: winTarget.removeEventListener,
    addDocumentListener: docTarget.addEventListener,
    removeDocumentListener: docTarget.removeEventListener,
    setIntervalFn: (handler) => {
      intervalCb = handler
      return 1 as unknown as ReturnType<typeof setInterval>
    },
    clearIntervalFn: clearIntervalSpy,
    setTimeoutFn: (handler) => {
      handler()
      return 1 as unknown as ReturnType<typeof setTimeout>
    },
  })

  return {
    updater,
    docTarget,
    winTarget,
    swTarget,
    registration,
    updateSwSpy,
    reloadSpy,
    fetchSpy,
    regUpdateSpy,
    clearIntervalSpy,
    setOnline: (v: boolean) => {
      online = v
    },
    setVisible: (v: boolean) => {
      visible = v
    },
    setEditingForm: (v: boolean) => {
      editingForm = v
    },
    advanceNow: (ms: number) => {
      nowMs += ms
    },
    triggerInterval: () => {
      intervalCb?.()
    },
  }
}

const flushAsync = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('pwaUpdater', () => {
  it('前景喚醒（visibilitychange / pageshow / online）會以 no-store 探測並呼叫 registration.update()，且受節流保護', async () => {
    const h = createHarness()
    h.updater.init()

    h.docTarget.dispatch('visibilitychange')
    await flushAsync()

    expect(h.fetchSpy).toHaveBeenCalledTimes(1)
    expect(h.fetchSpy).toHaveBeenCalledWith(
      '/ClearBill/sw.js',
      expect.objectContaining({ cache: 'no-store' }),
    )
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(1)

    // 節流時間內（未滿 60 秒）再次 pageshow 不應重複請求
    h.advanceNow(10_000)
    h.winTarget.dispatch('pageshow')
    await flushAsync()
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(1)

    // 超過 60 秒後 online 事件應再次檢查
    h.advanceNow(60_000)
    h.winTarget.dispatch('online')
    await flushAsync()
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(2)

    h.updater.dispose()
    expect(h.clearIntervalSpy).toHaveBeenCalledTimes(1)
    expect(h.docTarget.listenerCount('visibilitychange')).toBe(0)
    expect(h.winTarget.listenerCount('pageshow')).toBe(0)
  })

  it('手動檢查更新略過節流，無新版回傳 up-to-date，離線回傳 offline', async () => {
    const h = createHarness()
    h.updater.init()

    const first = await h.updater.checkForUpdate({ manual: false })
    expect(first).toBe('up-to-date')
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(1)

    // 僅過 1 秒但 manual: true，仍應立即檢查
    h.advanceNow(1_000)
    const manualRes = await h.updater.checkForUpdate({ manual: true })
    expect(manualRes).toBe('up-to-date')
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(2)

    // 離線狀態直接回 offline
    h.setOnline(false)
    const offlineRes = await h.updater.checkForUpdate({ manual: true })
    expect(offlineRes).toBe('offline')
    expect(h.regUpdateSpy).toHaveBeenCalledTimes(2)
  })

  it('背景自動更新在開啟彈窗／填表單時延後重整，離開表單後才重整', () => {
    const h = createHarness({ editingForm: true })
    h.updater.init()

    h.swTarget.dispatch('controllerchange')
    expect(h.reloadSpy).not.toHaveBeenCalled()

    // 關閉彈窗並切回前景後自動套用重整
    h.setEditingForm(false)
    h.docTarget.dispatch('visibilitychange')
    expect(h.reloadSpy).toHaveBeenCalledTimes(1)
  })

  it('手動檢查更新發現新版時，即使正在設定彈窗內也會立刻重整套用', async () => {
    const h = createHarness({ editingForm: true })
    h.updater.init()

    h.regUpdateSpy.mockImplementationOnce(async () => {
      h.swTarget.dispatch('controllerchange')
    })

    const res = await h.updater.checkForUpdate({ manual: true })
    expect(res).toBe('updated')
    expect(h.reloadSpy).toHaveBeenCalledTimes(1)
  })

  it('已有 waiting worker 時手動檢查更新會呼叫 updateSW(true) 並回傳 updated', async () => {
    const h = createHarness({ editingForm: true })
    h.updater.init()
    h.registration.waiting = {
      postMessage: vi.fn(),
    } as unknown as ServiceWorker

    const res = await h.updater.checkForUpdate({ manual: true })
    expect(res).toBe('updated')
    expect(h.updateSwSpy).toHaveBeenCalledWith(true)
  })

  it('無 Service Worker 環境回傳 unsupported', async () => {
    const updater = createPwaUpdater({
      registerSw: () => async () => {},
      getServiceWorkerContainer: () => null,
    })
    const res = await updater.checkForUpdate({ manual: true })
    expect(res).toBe('unsupported')
  })
})
