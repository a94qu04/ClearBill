import { registerSW } from 'virtual:pwa-register'

export type PwaUpdateCheckResult =
  | 'updated'
  | 'up-to-date'
  | 'offline'
  | 'unsupported'
  | 'error'

export interface PwaUpdateCheckOptions {
  /** 是否為使用者手動點擊檢查更新（略過節流且允許在彈窗中直接重整） */
  manual?: boolean
}

export interface PwaSwRegistrationLike {
  installing: ServiceWorker | null
  waiting: ServiceWorker | null
  update: () => Promise<void>
}

export interface PwaRegisterSwOptions {
  immediate?: boolean
  onRegisteredSW?: (
    swUrl: string,
    registration: PwaSwRegistrationLike | undefined,
  ) => void
}

export type PwaRegisterSwFn = (
  options?: PwaRegisterSwOptions,
) => (reloadPage?: boolean) => Promise<void>

export interface PwaUpdaterDeps {
  registerSw?: PwaRegisterSwFn
  getServiceWorkerContainer?: () => ServiceWorkerContainer | null
  isOnline?: () => boolean
  isDocumentVisible?: () => boolean
  isUserEditingForm?: () => boolean
  reloadPage?: () => void
  fetchImpl?: (input: string, init?: RequestInit) => Promise<{ ok: boolean }>
  now?: () => number
  autoCheckCooldownMs?: number
  periodicCheckIntervalMs?: number
  addWindowListener?: (type: string, listener: EventListener) => void
  removeWindowListener?: (type: string, listener: EventListener) => void
  addDocumentListener?: (type: string, listener: EventListener) => void
  removeDocumentListener?: (type: string, listener: EventListener) => void
  setIntervalFn?: (
    handler: () => void,
    timeout: number,
  ) => ReturnType<typeof setInterval>
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void
  setTimeoutFn?: (
    handler: () => void,
    timeout: number,
  ) => ReturnType<typeof setTimeout>
}

const DEFAULT_AUTO_CHECK_COOLDOWN_MS = 60 * 1000
const DEFAULT_PERIODIC_CHECK_INTERVAL_MS = 30 * 60 * 1000

function defaultIsUserEditingForm(): boolean {
  if (typeof document === 'undefined') return false
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
    return true
  }
  const active = document.activeElement
  if (
    active &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT')
  ) {
    return true
  }
  return false
}

export interface PwaUpdaterController {
  init: () => void
  checkForUpdate: (
    options?: PwaUpdateCheckOptions,
  ) => Promise<PwaUpdateCheckResult>
  dispose: () => void
}

/**
 * 建立 PWA Service Worker 更新協調器：
 * 1. 解決 iOS Standalone PWA 從主畫面喚醒時不主動檢查新版 SW 的問題
 * 2. 在前景喚醒（visibilitychange / pageshow）、恢復連線（online）與定時自動觸發 registration.update()
 * 3. 提供手動檢查更新（略過節流，且即使正在設定彈窗內也能立即套用重整）
 */
export function createPwaUpdater(
  deps: PwaUpdaterDeps = {},
): PwaUpdaterController {
  const registerSwFn: PwaRegisterSwFn =
    deps.registerSw ??
    ((options) =>
      registerSW({
        immediate: options?.immediate,
        onRegisteredSW(swUrl, registration) {
          options?.onRegisteredSW?.(
            swUrl,
            registration as PwaSwRegistrationLike | undefined,
          )
        },
      }))

  const getSwContainer =
    deps.getServiceWorkerContainer ??
    (() =>
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
        : null)

  const isOnline =
    deps.isOnline ??
    (() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  const isDocumentVisible =
    deps.isDocumentVisible ??
    (() =>
      typeof document === 'undefined'
        ? true
        : document.visibilityState === 'visible')

  const isUserEditingForm = deps.isUserEditingForm ?? defaultIsUserEditingForm

  const reloadPage =
    deps.reloadPage ??
    (() => {
      if (typeof window !== 'undefined') {
        window.location.reload()
      }
    })

  const fetchImpl =
    deps.fetchImpl ??
    ((input: string, init?: RequestInit) => fetch(input, init))

  const now = deps.now ?? (() => Date.now())
  const autoCheckCooldownMs =
    deps.autoCheckCooldownMs ?? DEFAULT_AUTO_CHECK_COOLDOWN_MS
  const periodicCheckIntervalMs =
    deps.periodicCheckIntervalMs ?? DEFAULT_PERIODIC_CHECK_INTERVAL_MS

  const addWindowListener =
    deps.addWindowListener ??
    ((type: string, listener: EventListener) => {
      if (typeof window !== 'undefined') {
        window.addEventListener(type, listener)
      }
    })

  const removeWindowListener =
    deps.removeWindowListener ??
    ((type: string, listener: EventListener) => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(type, listener)
      }
    })

  const addDocumentListener =
    deps.addDocumentListener ??
    ((type: string, listener: EventListener) => {
      if (typeof document !== 'undefined') {
        document.addEventListener(type, listener)
      }
    })

  const removeDocumentListener =
    deps.removeDocumentListener ??
    ((type: string, listener: EventListener) => {
      if (typeof document !== 'undefined') {
        document.removeEventListener(type, listener)
      }
    })

  const setIntervalFn =
    deps.setIntervalFn ??
    ((handler: () => void, timeout: number) => setInterval(handler, timeout))

  const clearIntervalFn =
    deps.clearIntervalFn ??
    ((id: ReturnType<typeof setInterval>) => clearInterval(id))

  const setTimeoutFn =
    deps.setTimeoutFn ??
    ((handler: () => void, timeout: number) => setTimeout(handler, timeout))

  let initialized = false
  let hadController = false
  let reloadedForSwUpdate = false
  let pendingReloadForSwUpdate = false
  let manualReloadRequested = false
  let controllerChangeCount = 0
  let lastAutoCheckAt = 0
  let inflightCheck: Promise<PwaUpdateCheckResult> | null = null
  let registeredSwUrl: string | null = null
  let swRegistration: PwaSwRegistrationLike | null = null
  let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null
  let periodicTimer: ReturnType<typeof setInterval> | null = null

  function tryDeferredSwReload() {
    if (!pendingReloadForSwUpdate || reloadedForSwUpdate) return
    if (!manualReloadRequested && isUserEditingForm()) return
    reloadedForSwUpdate = true
    pendingReloadForSwUpdate = false
    manualReloadRequested = false
    reloadPage()
  }

  const handleControllerChange: EventListener = () => {
    controllerChangeCount += 1
    if (!hadController || reloadedForSwUpdate) return
    pendingReloadForSwUpdate = true
    if (manualReloadRequested || !isUserEditingForm()) {
      tryDeferredSwReload()
    }
  }

  const handleVisibilityChange: EventListener = () => {
    if (!isDocumentVisible()) return
    if (pendingReloadForSwUpdate) {
      tryDeferredSwReload()
      return
    }
    void checkForUpdate({ manual: false })
  }

  const handlePageShow: EventListener = () => {
    if (pendingReloadForSwUpdate) {
      tryDeferredSwReload()
      return
    }
    void checkForUpdate({ manual: false })
  }

  const handleOnline: EventListener = () => {
    void checkForUpdate({ manual: false })
  }

  const handleFocusOut: EventListener = () => {
    if (!pendingReloadForSwUpdate) return
    setTimeoutFn(tryDeferredSwReload, 400)
  }

  async function resolveRegistration(): Promise<PwaSwRegistrationLike | null> {
    if (swRegistration) return swRegistration
    const container = getSwContainer()
    if (!container || typeof container.getRegistration !== 'function') {
      return null
    }
    try {
      const reg = await container.getRegistration()
      if (reg) {
        swRegistration = reg as PwaSwRegistrationLike
      }
      return swRegistration
    } catch {
      return null
    }
  }

  async function activateWaitingWorker(
    registration: PwaSwRegistrationLike,
    manual: boolean,
  ): Promise<void> {
    if (manual) {
      manualReloadRequested = true
    }
    if (updateSwFn) {
      await updateSwFn(true)
      return
    }
    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' })
    }
  }

  function watchInstallingWorker(
    worker: ServiceWorker,
    registration: PwaSwRegistrationLike,
    manual: boolean,
  ) {
    const onStateChange = () => {
      if (worker.state === 'installed' || worker.state === 'activated') {
        worker.removeEventListener('statechange', onStateChange)
        if (manual) {
          void activateWaitingWorker(registration, true)
        }
      }
    }
    worker.addEventListener('statechange', onStateChange)
  }

  async function performCheck(manual: boolean): Promise<PwaUpdateCheckResult> {
    const container = getSwContainer()
    if (!container) return 'unsupported'
    if (!isOnline()) return 'offline'

    const registration = await resolveRegistration()
    if (!registration) return 'unsupported'

    if (registration.waiting) {
      await activateWaitingWorker(registration, manual)
      return 'updated'
    }

    const beforeControllerChanges = controllerChangeCount

    try {
      // 透過 no-store 探測 sw.js，降低 iOS WebKit 命中舊記憶體快取的機率
      if (registeredSwUrl) {
        const resp = await fetchImpl(registeredSwUrl, {
          cache: 'no-store',
          headers: {
            cache: 'no-store',
            'cache-control': 'no-cache',
          },
        })
        if (!resp.ok) {
          return 'error'
        }
      }

      if (manual) {
        manualReloadRequested = true
      }

      await registration.update()

      if (controllerChangeCount > beforeControllerChanges) {
        return 'updated'
      }

      if (registration.waiting) {
        await activateWaitingWorker(registration, manual)
        return 'updated'
      }

      if (registration.installing) {
        watchInstallingWorker(registration.installing, registration, manual)
        return 'updated'
      }

      if (manual) {
        manualReloadRequested = false
      }
      return 'up-to-date'
    } catch {
      if (manual) {
        manualReloadRequested = false
      }
      return 'error'
    }
  }

  async function checkForUpdate(
    options: PwaUpdateCheckOptions = {},
  ): Promise<PwaUpdateCheckResult> {
    const manual = Boolean(options.manual)
    const container = getSwContainer()
    if (!container) return 'unsupported'
    if (!isOnline()) return 'offline'

    if (!manual) {
      const elapsed = now() - lastAutoCheckAt
      if (lastAutoCheckAt > 0 && elapsed < autoCheckCooldownMs) {
        return 'up-to-date'
      }
      lastAutoCheckAt = now()
    } else {
      lastAutoCheckAt = now()
    }

    if (inflightCheck) {
      return inflightCheck
    }

    inflightCheck = performCheck(manual).finally(() => {
      inflightCheck = null
    })
    return inflightCheck
  }

  function init() {
    if (initialized) return
    initialized = true

    const container = getSwContainer()
    if (container) {
      hadController = Boolean(container.controller)
      container.addEventListener('controllerchange', handleControllerChange)
    }

    updateSwFn = registerSwFn({
      immediate: true,
      onRegisteredSW(swUrl, registration) {
        registeredSwUrl = swUrl
        if (registration) {
          swRegistration = registration
        }
      },
    })

    addDocumentListener('visibilitychange', handleVisibilityChange)
    addWindowListener('pageshow', handlePageShow)
    addWindowListener('online', handleOnline)
    addWindowListener('focusout', handleFocusOut)

    periodicTimer = setIntervalFn(() => {
      if (isDocumentVisible()) {
        void checkForUpdate({ manual: false })
      }
    }, periodicCheckIntervalMs)
  }

  function dispose() {
    if (!initialized) return
    initialized = false

    const container = getSwContainer()
    if (container) {
      container.removeEventListener('controllerchange', handleControllerChange)
    }

    removeDocumentListener('visibilitychange', handleVisibilityChange)
    removeWindowListener('pageshow', handlePageShow)
    removeWindowListener('online', handleOnline)
    removeWindowListener('focusout', handleFocusOut)

    if (periodicTimer !== null) {
      clearIntervalFn(periodicTimer)
      periodicTimer = null
    }
  }

  return {
    init,
    checkForUpdate,
    dispose,
  }
}

const defaultPwaUpdater = createPwaUpdater()

export function initPwaUpdater(): void {
  defaultPwaUpdater.init()
}

export function checkForPwaUpdate(
  options?: PwaUpdateCheckOptions,
): Promise<PwaUpdateCheckResult> {
  return defaultPwaUpdater.checkForUpdate(options)
}
