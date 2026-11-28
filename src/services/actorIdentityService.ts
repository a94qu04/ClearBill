const DEVICE_ID_STORAGE_KEY = 'clearbill_device_id_v1'
const SESSION_IP_CACHE_KEY = 'clearbill_public_ip_v1'

let cachedDeviceId: string | null = null
let cachedPublicIp: string | null = null
let ipFetchPromise: Promise<string | undefined> | null = null

function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`
  }
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
}

/** 取得或建立本機裝置穩定識別碼（存於 localStorage） */
export function getOrCreateLocalDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)?.trim()
      if (existing) {
        cachedDeviceId = existing
        return existing
      }
      const next = generateDeviceId()
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, next)
      cachedDeviceId = next
      return next
    } catch {
      // 忽略私密瀏覽等 storage 例外
    }
  }
  cachedDeviceId = generateDeviceId()
  return cachedDeviceId
}

/** 同步取得目前已快取的公網 IP（若尚未抓取則回傳 undefined） */
export function getCachedPublicIp(): string | undefined {
  if (cachedPublicIp) return cachedPublicIp
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const saved = window.sessionStorage.getItem(SESSION_IP_CACHE_KEY)?.trim()
      if (saved) {
        cachedPublicIp = saved
        return saved
      }
    } catch {
      // 忽略
    }
  }
  return undefined
}

/**
 * 輕量取得目前網路公網 IP（供同 IP 防重複綁定判定）；
 * 離線、封鎖或逾時（2.5 秒）時安全回傳 undefined，絕不阻塞操作。
 */
export async function resolvePublicIpAddress(): Promise<string | undefined> {
  const existing = getCachedPublicIp()
  if (existing) return existing
  if (typeof fetch !== 'function') return undefined
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return undefined
  }
  if (ipFetchPromise) return ipFetchPromise

  ipFetchPromise = (async () => {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer =
      controller !== null
        ? setTimeout(() => controller.abort(), 2500)
        : null
    try {
      const res = await fetch('https://api64.ipify.org?format=json', {
        method: 'GET',
        signal: controller?.signal,
      })
      if (!res.ok) return undefined
      const data = (await res.json()) as { ip?: unknown }
      const ip = typeof data?.ip === 'string' ? data.ip.trim() : ''
      if (!ip || ip.length > 64) return undefined
      cachedPublicIp = ip
      if (typeof window !== 'undefined' && window.sessionStorage) {
        try {
          window.sessionStorage.setItem(SESSION_IP_CACHE_KEY, ip)
        } catch {
          // 忽略
        }
      }
      return ip
    } catch {
      return undefined
    } finally {
      if (timer !== null) clearTimeout(timer)
      ipFetchPromise = null
    }
  })()

  return ipFetchPromise
}
