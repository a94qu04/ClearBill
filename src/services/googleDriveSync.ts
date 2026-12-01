import type { LedgerBackup } from '@/schemas/ledgerSchema'
import type { LedgerMergeStats } from '@/core/backupMergeEngine'
import {
  clearSessionToken,
  getBuiltInGoogleClientId,
  getCustomGoogleClientId,
  getSavedGoogleAccount,
  getSavedGoogleClientId,
  GoogleDriveSyncError,
  hasBuiltInGoogleClientId,
  isGoogleDriveConnected,
  requestGoogleDriveToken,
  revokeAndClearGoogleAuth,
  saveGoogleAccount,
  saveGoogleClientId,
  type GoogleDriveAccountInfo,
  type GoogleDriveSyncErrorCode,
} from './googleAuthService'

export {
  getBuiltInGoogleClientId,
  getCustomGoogleClientId,
  getSavedGoogleAccount,
  getSavedGoogleClientId,
  GoogleDriveSyncError,
  hasBuiltInGoogleClientId,
  isGoogleDriveConnected,
  requestGoogleDriveToken,
  saveGoogleClientId,
  type GoogleDriveAccountInfo,
  type GoogleDriveSyncErrorCode,
}

const GOOGLE_DRIVE_LAST_SYNC_KEY = 'clearbill_google_last_sync_at'
const GOOGLE_DRIVE_AUTO_SYNC_KEY = 'clearbill_google_auto_sync'
const GOOGLE_DRIVE_DIRTY_KEY = 'clearbill_google_dirty'
const GOOGLE_DRIVE_REMOTE_MTIME_KEY = 'clearbill_google_remote_mtime'

const GOOGLE_DRIVE_BACKUP_FILENAME = 'clearbill-backup-v1.json'

export interface GoogleDriveSyncOptions {
  clientId?: string
  /** 若為 true，只使用快取權杖或靜默續連，絕不彈出登入視窗（適合背景自動同步） */
  silentOnly?: boolean
  /** 若為 true，強制重新選擇 Google 帳號 */
  selectAccount?: boolean
  /** 本機是否有尚未上傳的新變更；為 false 且雲端檔案未異動時將快速略過上傳 */
  hasLocalChanges?: boolean
  /** 若遠端已有備份檔，下載後交由呼叫端透過 UUID 與 updatedAt 執行無損合併 */
  onMergeRemote: (rawJson: unknown) => Promise<LedgerMergeStats>
  /** 取得合併完成後的最新本地完整備份物件以回傳至 Google Drive */
  getMergedBackup: () => LedgerBackup
}

export interface GoogleDriveSyncResult {
  fileId: string
  syncedAt: number
  hadRemoteFile: boolean
  mergeStats: LedgerMergeStats | null
  skippedNoChanges: boolean
  uploaded: boolean
  account: GoogleDriveAccountInfo | null
}

export function getLastGoogleSyncAt(): number | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(GOOGLE_DRIVE_LAST_SYNC_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

function saveLastGoogleSyncAt(timestamp: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(GOOGLE_DRIVE_LAST_SYNC_KEY, String(timestamp))
  } catch {
    // 忽略儲存受限環境
  }
}

export function isGoogleAutoSyncEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(GOOGLE_DRIVE_AUTO_SYNC_KEY) === 'true'
  } catch {
    return false
  }
}

export function setGoogleAutoSyncEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(GOOGLE_DRIVE_AUTO_SYNC_KEY, 'true')
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_AUTO_SYNC_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

export function hasGoogleDriveDirtyChanges(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(GOOGLE_DRIVE_DIRTY_KEY) === 'true'
  } catch {
    return false
  }
}

export function setGoogleDriveDirtyChanges(dirty: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (dirty) {
      window.localStorage.setItem(GOOGLE_DRIVE_DIRTY_KEY, 'true')
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_DIRTY_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

function getSavedRemoteModifiedTime(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(GOOGLE_DRIVE_REMOTE_MTIME_KEY) || ''
  } catch {
    return ''
  }
}

function saveRemoteModifiedTime(mtime: string | undefined): void {
  if (typeof window === 'undefined') return
  try {
    if (mtime) {
      window.localStorage.setItem(GOOGLE_DRIVE_REMOTE_MTIME_KEY, mtime)
    } else {
      window.localStorage.removeItem(GOOGLE_DRIVE_REMOTE_MTIME_KEY)
    }
  } catch {
    // 忽略儲存受限環境
  }
}

export function disconnectGoogleDrive(): void {
  revokeAndClearGoogleAuth()
  setGoogleAutoSyncEnabled(false)
  saveRemoteModifiedTime(undefined)
}

/**
 * 透過既有的 `drive.file` 權限查詢目前登入的 Google 帳號名稱與 Email（不需額外權限）
 */
async function fetchDriveAccountInfo(
  accessToken: string,
): Promise<GoogleDriveAccountInfo | null> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    )
    if (!res.ok) return getSavedGoogleAccount()
    const data = (await res.json()) as {
      user?: { displayName?: string; emailAddress?: string }
    }
    const email = data.user?.emailAddress?.trim()
    if (!email) return getSavedGoogleAccount()
    const info: GoogleDriveAccountInfo = {
      email,
      displayName: data.user?.displayName?.trim() || email,
    }
    saveGoogleAccount(info)
    return info
  } catch {
    return getSavedGoogleAccount()
  }
}

interface DriveBackupFileMeta {
  id: string
  name: string
  modifiedTime?: string
}

async function findExistingBackupFile(
  accessToken: string,
): Promise<DriveBackupFileMeta | null> {
  const query = encodeURIComponent(
    `name='${GOOGLE_DRIVE_BACKUP_FILENAME}' and trashed=false`,
  )
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=1`

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!res.ok) {
    if (res.status === 401) {
      clearSessionToken()
      throw new GoogleDriveSyncError('ERR_OAUTH_SILENT_REQUIRED', 'HTTP 401')
    }
    throw new GoogleDriveSyncError('ERR_DRIVE_LIST_FAILED', `HTTP ${res.status}`)
  }

  const data = (await res.json()) as {
    files?: DriveBackupFileMeta[]
  }
  return data.files?.[0] ?? null
}

async function fetchDriveBackupJson(
  accessToken: string,
  fileId: string,
): Promise<unknown> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )

  if (!res.ok) {
    if (res.status === 401) {
      clearSessionToken()
      throw new GoogleDriveSyncError('ERR_OAUTH_SILENT_REQUIRED', 'HTTP 401')
    }
    throw new GoogleDriveSyncError(
      'ERR_DRIVE_DOWNLOAD_FAILED',
      `HTTP ${res.status}`,
    )
  }

  return (await res.json()) as unknown
}

async function uploadBackupPayload(
  accessToken: string,
  backup: LedgerBackup,
  existingFileId: string | null,
  options?: { clearDirtyOnSuccess?: boolean },
): Promise<{ fileId: string; syncedAt: number; modifiedTime?: string }> {
  const boundary = `clearbill_drive_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  const metadata = {
    name: GOOGLE_DRIVE_BACKUP_FILENAME,
    mimeType: 'application/json',
  }
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(backup, null, 2)}\r\n` +
    `--${boundary}--`

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime'

  const res = await fetch(endpoint, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  })

  if (!res.ok) {
    if (res.status === 401) {
      clearSessionToken()
      throw new GoogleDriveSyncError('ERR_OAUTH_SILENT_REQUIRED', 'HTTP 401')
    }
    throw new GoogleDriveSyncError(
      'ERR_DRIVE_UPLOAD_FAILED',
      `HTTP ${res.status}`,
    )
  }

  const uploaded = (await res.json()) as { id: string; modifiedTime?: string }
  const syncedAt = Date.now()
  saveLastGoogleSyncAt(syncedAt)
  if (uploaded.modifiedTime) {
    saveRemoteModifiedTime(uploaded.modifiedTime)
  }
  if (options?.clearDirtyOnSuccess !== false) {
    setGoogleDriveDirtyChanges(false)
  }
  return {
    fileId: uploaded.id,
    syncedAt,
    modifiedTime: uploaded.modifiedTime,
  }
}

/**
 * 智慧跨裝置安全無損雙向同步（Pull ➔ Merge ➔ Push）：
 * 1. 取得存取權杖（可選靜默續連）並確認 Google 帳號資訊
 * 2. 比對遠端 modifiedTime；若無遠端異動且無本機新變更則秒速略過
 * 3. 若遠端有檔案且有異動（或首次同步），先拉回透過 UUID + updatedAt 與本地無損合併
 * 4. 依需要將最新合併結果上傳至 Google Drive，並更新同步時間戳
 */
export async function syncWithGoogleDrive(
  options: GoogleDriveSyncOptions,
): Promise<GoogleDriveSyncResult> {
  const runOnce = async (
    forceRefreshToken = false,
  ): Promise<GoogleDriveSyncResult> => {
    if (forceRefreshToken) {
      clearSessionToken()
    }
    const token = await requestGoogleDriveToken(
      options.clientId,
      options.selectAccount ? 'select_account' : '',
      { silentOnly: options.silentOnly },
    )
    const account = await fetchDriveAccountInfo(token)
    const existingFile = await findExistingBackupFile(token)

    const hadRemoteFile = Boolean(existingFile)
    const lastKnownMtime = getSavedRemoteModifiedTime()
    const remoteChanged =
      !existingFile ||
      !lastKnownMtime ||
      existingFile.modifiedTime !== lastKnownMtime

    const hasLocalChanges = options.hasLocalChanges ?? true

    // 遠端沒有變動且本地也沒有新變更：直接更新同步檢查時間，省去重複下載與上傳
    if (existingFile && !remoteChanged && !hasLocalChanges) {
      const syncedAt = Date.now()
      saveLastGoogleSyncAt(syncedAt)
      return {
        fileId: existingFile.id,
        syncedAt,
        hadRemoteFile: true,
        mergeStats: null,
        skippedNoChanges: true,
        uploaded: false,
        account,
      }
    }

    let mergeStats: LedgerMergeStats | null = null
    if (existingFile && remoteChanged) {
      const remoteJson = await fetchDriveBackupJson(token, existingFile.id)
      mergeStats = await options.onMergeRemote(remoteJson)
      if (existingFile.modifiedTime) {
        saveRemoteModifiedTime(existingFile.modifiedTime)
      }
    }

    // 若雲端已經有檔且本機原本無未上傳變更，且合併僅單純吸收遠端資料，可免除不必要上傳
    const latestBackup = options.getMergedBackup()
    const shouldUpload =
      !existingFile ||
      hasLocalChanges ||
      (mergeStats !== null &&
        (mergeStats.projectsSkipped > 0 || mergeStats.transactionsSkipped > 0))

    if (!shouldUpload && existingFile) {
      const syncedAt = Date.now()
      saveLastGoogleSyncAt(syncedAt)
      return {
        fileId: existingFile.id,
        syncedAt,
        hadRemoteFile: true,
        mergeStats,
        skippedNoChanges: false,
        uploaded: false,
        account,
      }
    }

    const { fileId, syncedAt } = await uploadBackupPayload(
      token,
      latestBackup,
      existingFile?.id ?? null,
      { clearDirtyOnSuccess: false },
    )

    return {
      fileId,
      syncedAt,
      hadRemoteFile,
      mergeStats,
      skippedNoChanges: false,
      uploaded: true,
      account,
    }
  }

  try {
    return await runOnce(false)
  } catch (err) {
    // 手動操作若遇快取 Token 提前 401 失效，自動清快取重新驗證一次並重試
    if (
      !options.silentOnly &&
      err instanceof GoogleDriveSyncError &&
      err.code === 'ERR_OAUTH_SILENT_REQUIRED'
    ) {
      return await runOnce(true)
    }
    throw err
  }
}

/**
 * 僅將本地完整備份 JSON 上傳（保留供單獨上傳使用）
 */
export async function uploadBackupToGoogleDrive(
  backup: LedgerBackup,
  clientId?: string,
): Promise<{ fileId: string; syncedAt: number }> {
  const token = await requestGoogleDriveToken(clientId)
  const existingFile = await findExistingBackupFile(token)
  return uploadBackupPayload(token, backup, existingFile?.id ?? null)
}

/**
 * 從 Google Drive 下載 ClearBill 備份 JSON 原始內容
 * - allowMissing 為 true 時，若雲端尚無備份檔則回傳 null 而不拋錯
 */
export async function downloadBackupFromGoogleDrive(
  clientId?: string,
  allowMissing = false,
): Promise<{
  rawJson: unknown
  syncedAt: number
  account: GoogleDriveAccountInfo | null
} | null> {
  const token = await requestGoogleDriveToken(clientId)
  const account = await fetchDriveAccountInfo(token)
  const existingFile = await findExistingBackupFile(token)

  if (!existingFile) {
    if (allowMissing) return null
    throw new GoogleDriveSyncError('ERR_DRIVE_NOT_FOUND')
  }

  const rawJson = await fetchDriveBackupJson(token, existingFile.id)
  const syncedAt = Date.now()
  saveLastGoogleSyncAt(syncedAt)
  if (existingFile.modifiedTime) {
    saveRemoteModifiedTime(existingFile.modifiedTime)
  }
  return { rawJson, syncedAt, account }
}
