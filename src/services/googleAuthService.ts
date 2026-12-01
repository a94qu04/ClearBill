import {
  parseGoogleDriveAccountInfoJson,
  parseGoogleSessionTokenJson,
  type GoogleDriveAccountInfo,
} from '@/schemas/userPrefsSchema'

const GOOGLE_DRIVE_CLIENT_ID_KEY = 'clearbill_google_client_id'
const GOOGLE_DRIVE_ACCOUNT_KEY = 'clearbill_google_account'
const GOOGLE_DRIVE_TOKEN_STORAGE_KEY = 'clearbill_google_token_v1'

const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

export type GoogleDriveSyncErrorCode =
  | 'ERR_NO_BROWSER'
  | 'ERR_MISSING_CLIENT_ID'
  | 'ERR_GIS_LOAD'
  | 'ERR_GIS_UNAVAILABLE'
  | 'ERR_OAUTH_DENIED'
  | 'ERR_OAUTH_POPUP'
  | 'ERR_OAUTH_SILENT_REQUIRED'
  | 'ERR_DRIVE_LIST_FAILED'
  | 'ERR_DRIVE_NOT_FOUND'
  | 'ERR_DRIVE_UPLOAD_FAILED'
  | 'ERR_DRIVE_DOWNLOAD_FAILED'

export type { GoogleDriveAccountInfo }

interface GoogleTokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string
    hint?: string
  }) => void
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string
    scope: string
    hint?: string
    callback: (response: GoogleTokenResponse) => void
    error_callback?: (error: { type?: string; message?: string }) => void
  }) => GoogleTokenClient
  revoke?: (token: string, done?: () => void) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2
      }
    }
  }
}

export class GoogleDriveSyncError extends Error {
  public readonly code: GoogleDriveSyncErrorCode

  constructor(code: GoogleDriveSyncErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'GoogleDriveSyncError'
    this.code = code
  }
}

let cachedAccessToken: string | null = null
let cachedTokenExpiresAt = 0
let gisScriptLoadPromise: Promise<void> | null = null

export function restoreSessionTokenIfValid(): void {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt) return
  if (typeof window === 'undefined') return
  try {
    const raw =
      window.localStorage.getItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY) ||
      window.sessionStorage.getItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY)
    if (!raw) return
    const parsed = parseGoogleSessionTokenJson(raw)
    if (parsed && Date.now() < parsed.expiresAt) {
      cachedAccessToken = parsed.token
      cachedTokenExpiresAt = parsed.expiresAt
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY)
      window.sessionStorage.removeItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

export function persistSessionToken(token: string, expiresAt: number): void {
  cachedAccessToken = token
  cachedTokenExpiresAt = expiresAt
  if (typeof window === 'undefined') return
  const serialized = JSON.stringify({ token, expiresAt })
  try {
    window.localStorage.setItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY, serialized)
  } catch {
    try {
      window.sessionStorage.setItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY, serialized)
    } catch {
      // 忽略儲存受限環境
    }
  }
}

export function clearSessionToken(): void {
  cachedAccessToken = null
  cachedTokenExpiresAt = 0
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY)
    window.sessionStorage.removeItem(GOOGLE_DRIVE_TOKEN_STORAGE_KEY)
  } catch {
    // 忽略儲存受限環境
  }
}

export function getBuiltInGoogleClientId(): string {
  return typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_GOOGLE_CLIENT_ID === 'string'
    ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
    : ''
}

export function hasBuiltInGoogleClientId(): boolean {
  return Boolean(getBuiltInGoogleClientId())
}

export function getCustomGoogleClientId(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(GOOGLE_DRIVE_CLIENT_ID_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

export function getSavedGoogleClientId(): string {
  return getCustomGoogleClientId() || getBuiltInGoogleClientId()
}

export function saveGoogleClientId(clientId: string): void {
  if (typeof window === 'undefined') return
  try {
    const trimmed = clientId.trim()
    if (trimmed) {
      window.localStorage.setItem(GOOGLE_DRIVE_CLIENT_ID_KEY, trimmed)
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_CLIENT_ID_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

export function getSavedGoogleAccount(): GoogleDriveAccountInfo | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(GOOGLE_DRIVE_ACCOUNT_KEY)
    return parseGoogleDriveAccountInfoJson(raw)
  } catch {
    return null
  }
}

export function saveGoogleAccount(account: GoogleDriveAccountInfo | null): void {
  if (typeof window === 'undefined') return
  try {
    if (account) {
      window.localStorage.setItem(
        GOOGLE_DRIVE_ACCOUNT_KEY,
        JSON.stringify(account),
      )
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_ACCOUNT_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

export function isGoogleDriveConnected(): boolean {
  restoreSessionTokenIfValid()
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiresAt)
}

export function revokeAndClearGoogleAuth(): void {
  restoreSessionTokenIfValid()
  if (cachedAccessToken && typeof window !== 'undefined') {
    try {
      window.google?.accounts?.oauth2?.revoke?.(cachedAccessToken)
    } catch {
      // 忽略撤銷例外
    }
  }
  clearSessionToken()
  saveGoogleAccount(null)
}

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new GoogleDriveSyncError('ERR_NO_BROWSER'))
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve()
  }
  if (gisScriptLoadPromise) {
    return gisScriptLoadPromise
  }

  gisScriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    )
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve()
        return
      }
      // 移除先前可能載入失敗的殘留節點，改為全新載入避免永遠卡死
      existing.remove()
    }

    const script = document.createElement('script')
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisScriptLoadPromise = null
      script.remove()
      reject(new GoogleDriveSyncError('ERR_GIS_LOAD'))
    }
    document.head.appendChild(script)
  })

  return gisScriptLoadPromise
}

/**
 * 透過 Google Identity Services 取得 Google Drive `drive.file` 最小權限存取權杖
 * - 優先使用同分頁有效快取權杖
 * - 支援 silentOnly（靜默續連，不跳彈窗，適合啟動／切回前景自動同步）
 */
export async function requestGoogleDriveToken(
  clientId?: string,
  interactivePrompt: 'consent' | 'select_account' | '' = '',
  options?: { silentOnly?: boolean; loginHint?: string },
): Promise<string> {
  const effectiveClientId = (clientId ?? getSavedGoogleClientId()).trim()
  if (!effectiveClientId) {
    throw new GoogleDriveSyncError('ERR_MISSING_CLIENT_ID')
  }

  const forceSelect = interactivePrompt === 'select_account'
  if (!forceSelect) {
    restoreSessionTokenIfValid()
    if (cachedAccessToken && Date.now() < cachedTokenExpiresAt) {
      return cachedAccessToken
    }
  }

  const silentOnly = Boolean(options?.silentOnly)

  // GIS OAuth Token Model 不支援背景無彈窗 prompt='none'；
  // 靜默模式若無有效快取權杖，直接回報需重新驗證，避免觸發瀏覽器彈窗封鎖或 invalid_request 錯誤
  if (silentOnly) {
    throw new GoogleDriveSyncError('ERR_OAUTH_SILENT_REQUIRED')
  }

  await loadGoogleIdentityScript()
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) {
    throw new GoogleDriveSyncError('ERR_GIS_UNAVAILABLE')
  }

  const hint = !forceSelect
    ? (options?.loginHint ?? getSavedGoogleAccount()?.email)
    : undefined

  return new Promise<string>((resolve, reject) => {
    let settled = false

    const finishResolve = (token: string) => {
      if (settled) return
      settled = true
      resolve(token)
    }

    const finishReject = (err: GoogleDriveSyncError) => {
      if (settled) return
      settled = true
      reject(err)
    }

    const client = oauth2.initTokenClient({
      client_id: effectiveClientId,
      scope: GOOGLE_DRIVE_SCOPE,
      ...(hint ? { hint } : {}),
      callback: (response) => {
        if (response.error || !response.access_token) {
          finishReject(
            new GoogleDriveSyncError(
              'ERR_OAUTH_DENIED',
              response.error_description || response.error,
            ),
          )
          return
        }
        const ttlSec = response.expires_in ?? 3500
        const expiresAt = Date.now() + Math.max(60, ttlSec - 60) * 1000
        persistSessionToken(response.access_token, expiresAt)
        finishResolve(response.access_token)
      },
      error_callback: (err) => {
        finishReject(
          new GoogleDriveSyncError('ERR_OAUTH_POPUP', err.message || err.type),
        )
      },
    })

    client.requestAccessToken({
      prompt: interactivePrompt,
      ...(hint ? { hint } : {}),
    })
  })
}
