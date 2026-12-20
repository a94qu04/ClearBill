import type { ComputedRef, Ref } from 'vue'
import {
  CURRENT_SCHEMA_VERSION,
  type Project,
  type ProjectMember,
  type ProjectSplitGroup,
  type SplitMode,
  type Transaction,
  type UserProfile,
} from '@/schemas/ledgerSchema'
import {
  runNormalVaultWriteTransaction,
  saveProjectToNormalVault,
  saveTransactionToNormalVault,
} from '@/db/normalVaultDb'
import {
  normalizeAvatarText,
  roundExchangeRatePrecision,
  truncateUtf16Safely,
} from '@/core/ledgerHelpers'
import {
  canActorBindMember,
  canActorEditMemberProfile,
  canActorUnbindMember,
  createMemberBinding,
  isMemberBoundByActor,
  isMemberBoundByOther,
  type BindMemberCheckResult,
  type CurrentActorIdentity,
} from '@/core/memberBinding'
import { AVATAR_PALETTE } from '@/stores/userPrefsStore'

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export interface CreateProjectPayload {
  name: string
  baseCurrency: string
  memberNames: string[]
  defaultSplitMode?: SplitMode
  defaultSplitWeightsByIndex?: number[]
  defaultSplitPercentsByIndex?: number[]
  startDate?: string
  endDate?: string
  cardColor?: string
  cardCoverImage?: string
}

export interface UpdateProjectPayload {
  name?: string
  baseCurrency?: string
  defaultSplitMode?: SplitMode
  defaultSplitWeights?: Record<string, number> | null
  defaultSplitPercents?: Record<string, number> | null
  defaultPayerId?: string
  defaultPayerIds?: string[]
  startDate?: string | null
  endDate?: string | null
  cardColor?: string | null
  cardCoverImage?: string | null
}

export interface LedgerCrudActionsContext {
  projects: Ref<Project[]>
  transactions: Ref<Transaction[]>
  activeProjectId: Ref<string | null>
  activeProjects: ComputedRef<Project[]>
  projectOrder: Ref<string[]>
  projectOrderUpdatedAt: Ref<number>
  userProfile: Ref<UserProfile>
  currentActorIdentity: ComputedRef<CurrentActorIdentity>
  ensureCurrentActorIdentity: () => Promise<CurrentActorIdentity>
  persistActiveProjectId: (id: string | null) => void
  saveUserPrefs: () => void
  clearProjectLastSplitConfig: (projectId: string) => void
  syncRememberedPayerForProject: (
    projectId: string,
    nextPayerId: string | undefined,
  ) => void
  applyUserProfilePatch: (patch: {
    displayName?: string
    avatarColor?: string
    avatarImage?: string | null
    paymentInfo?: string | null
  }) => UserProfile
  getEffectiveExchangeRate: (from: string, to: string) => number | null
  enqueueAndFlushProjectChange: (
    projectId: string | undefined,
    entityType: 'project' | 'transaction',
    entityId: string,
    updatedAt: number,
  ) => Promise<void>
  markGoogleDriveDirty: () => void
  toPlainClone: <T>(value: T) => T
}

export function createLedgerCrudActions(ctx: LedgerCrudActionsContext) {
  function reorderProjects(sourceId: string, targetId: string): void {
    if (!sourceId || !targetId || sourceId === targetId) return
    const currentIds = ctx.activeProjects.value.map((p) => p.id)
    const fromIdx = currentIds.indexOf(sourceId)
    const toIdx = currentIds.indexOf(targetId)
    if (fromIdx === -1 || toIdx === -1) return

    const next = [...currentIds]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    ctx.projectOrder.value = next
    ctx.projectOrderUpdatedAt.value = Date.now()
    ctx.saveUserPrefs()
    ctx.markGoogleDriveDirty()
  }

  function moveProjectOrder(
    projectId: string,
    direction: 'up' | 'down',
  ): boolean {
    const currentIds = ctx.activeProjects.value.map((p) => p.id)
    const idx = currentIds.indexOf(projectId)
    if (idx === -1) return false

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1
    if (targetIdx < 0 || targetIdx >= currentIds.length) return false

    const next = [...currentIds]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    ctx.projectOrder.value = next
    ctx.projectOrderUpdatedAt.value = Date.now()
    ctx.saveUserPrefs()
    ctx.markGoogleDriveDirty()
    return true
  }

  async function updateUserProfile(
    patch: {
      displayName?: string
      avatarColor?: string
      avatarImage?: string | null
      paymentInfo?: string | null
    },
    options?: { applyToExistingProjects?: boolean },
  ): Promise<number> {
    const next = ctx.applyUserProfilePatch(patch)

    let updatedProjectsCount = 0
    if (options?.applyToExistingProjects) {
      const nonDeleted = ctx.projects.value.filter((p) => !p.isDeleted)
      for (const proj of nonDeleted) {
        const myId =
          proj.syncMeta?.myMemberId ||
          proj.defaultPayerId ||
          proj.members[0]?.id
        if (!myId) continue
        const targetMember = proj.members.find((m) => m.id === myId)
        if (!targetMember) continue
        const saved = await updateProjectMember(proj.id, myId, {
          name: next.displayName || targetMember.name,
          avatarColor: next.avatarColor,
          avatarImage: next.avatarImage ?? null,
          paymentInfo: next.paymentInfo ?? null,
        })
        if (saved) {
          updatedProjectsCount += 1
        }
      }
    }
    return updatedProjectsCount
  }

  async function createProject(payload: CreateProjectPayload): Promise<Project> {
    const now = Date.now()
    const members: ProjectMember[] = payload.memberNames
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name, idx) => {
        const isFirstSelf = idx === 0
        const profile = ctx.userProfile.value
        return {
          id: `m_${idx + 1}_${now.toString(36)}`,
          name,
          avatarColor:
            isFirstSelf && profile.avatarColor
              ? profile.avatarColor
              : AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
          ...(isFirstSelf && profile.avatarImage
            ? { avatarImage: profile.avatarImage }
            : {}),
          ...(isFirstSelf && profile.paymentInfo
            ? { paymentInfo: profile.paymentInfo }
            : {}),
        }
      })

    const defaultSplitWeights: Record<string, number> | undefined =
      payload.defaultSplitWeightsByIndex &&
      payload.defaultSplitWeightsByIndex.length === members.length
        ? Object.fromEntries(
            members.map((m, idx) => [
              m.id,
              Math.max(0, Number(payload.defaultSplitWeightsByIndex?.[idx] ?? 1)),
            ]),
          )
        : undefined
    const defaultSplitPercents: Record<string, number> | undefined =
      payload.defaultSplitPercentsByIndex &&
      payload.defaultSplitPercentsByIndex.length === members.length
        ? Object.fromEntries(
            members.map((m, idx) => [
              m.id,
              Math.max(0, Number(payload.defaultSplitPercentsByIndex?.[idx] ?? 0)),
            ]),
          )
        : undefined

    const cleanStartDate = payload.startDate?.trim() || undefined
    const cleanEndDate = payload.endDate?.trim() || undefined

    const project: Project = {
      id: generateUuid(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      name: payload.name.trim(),
      baseCurrency: payload.baseCurrency.trim().toUpperCase(),
      members,
      defaultSplitMode: payload.defaultSplitMode ?? 'equal',
      ...(defaultSplitWeights ? { defaultSplitWeights } : {}),
      ...(defaultSplitPercents ? { defaultSplitPercents } : {}),
      defaultPayerId: members[0]?.id,
      isActive: true,
      ...(cleanStartDate ? { startDate: cleanStartDate } : {}),
      ...(cleanEndDate ? { endDate: cleanEndDate } : {}),
      ...(payload.cardColor ? { cardColor: payload.cardColor } : {}),
      ...(payload.cardCoverImage
        ? { cardCoverImage: payload.cardCoverImage }
        : {}),
      createdAt: now,
      updatedAt: now,
    }

    const saved = await saveProjectToNormalVault(project)
    ctx.projects.value = [saved, ...ctx.projects.value]
    ctx.projectOrder.value = [
      saved.id,
      ...ctx.projectOrder.value.filter((id) => id !== saved.id),
    ]
    ctx.projectOrderUpdatedAt.value = Date.now()
    ctx.saveUserPrefs()
    ctx.activeProjectId.value = saved.id
    ctx.persistActiveProjectId(saved.id)
    ctx.markGoogleDriveDirty()
    return saved
  }

  async function updateProject(
    projectId: string,
    patch: UpdateProjectPayload,
  ): Promise<Project | null> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return null

    const nextCardColor =
      patch.cardColor === null
        ? undefined
        : patch.cardColor !== undefined
          ? patch.cardColor.trim() || undefined
          : existing.cardColor
    const nextCardCoverImage =
      patch.cardCoverImage === null
        ? undefined
        : patch.cardCoverImage !== undefined
          ? patch.cardCoverImage
          : existing.cardCoverImage
    const nextStartDate =
      patch.startDate === null
        ? undefined
        : patch.startDate !== undefined
          ? patch.startDate.trim() || undefined
          : existing.startDate
    const nextEndDate =
      patch.endDate === null
        ? undefined
        : patch.endDate !== undefined
          ? patch.endDate.trim() || undefined
          : existing.endDate

    const oldBase = existing.baseCurrency.trim().toUpperCase()
    const nextBase =
      patch.baseCurrency !== undefined
        ? patch.baseCurrency.trim().toUpperCase()
        : oldBase
    const baseCurrencyChanged = nextBase !== oldBase
    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name
    const nextDefaultSplitMode =
      patch.defaultSplitMode ?? existing.defaultSplitMode
    const nextDefaultSplitWeights =
      patch.defaultSplitWeights === null
        ? undefined
        : patch.defaultSplitWeights !== undefined
          ? { ...patch.defaultSplitWeights }
          : existing.defaultSplitWeights
    const nextDefaultSplitPercents =
      patch.defaultSplitPercents === null
        ? undefined
        : patch.defaultSplitPercents !== undefined
          ? { ...patch.defaultSplitPercents }
          : existing.defaultSplitPercents
    const defaultSplitPresetChanged =
      nextDefaultSplitMode !== existing.defaultSplitMode ||
      JSON.stringify(nextDefaultSplitWeights ?? null) !==
        JSON.stringify(existing.defaultSplitWeights ?? null) ||
      JSON.stringify(nextDefaultSplitPercents ?? null) !==
        JSON.stringify(existing.defaultSplitPercents ?? null)
    const sharedFieldsChanged =
      nextName !== existing.name ||
      baseCurrencyChanged ||
      defaultSplitPresetChanged ||
      nextStartDate !== existing.startDate ||
      nextEndDate !== existing.endDate ||
      nextCardColor !== existing.cardColor ||
      nextCardCoverImage !== existing.cardCoverImage
    const now = Date.now()

    const validMemberIds = new Set(existing.members.map((m) => m.id))
    let nextDefaultPayerIds: string[] | undefined = existing.defaultPayerIds
    let nextDefaultPayerId: string | undefined = existing.defaultPayerId
    if (patch.defaultPayerIds !== undefined) {
      const cleaned = Array.from(
        new Set(patch.defaultPayerIds.filter((id) => validMemberIds.has(id))),
      )
      nextDefaultPayerIds = cleaned.length > 0 ? cleaned : undefined
      nextDefaultPayerId = cleaned[0] ?? existing.members[0]?.id
    } else if (patch.defaultPayerId !== undefined) {
      nextDefaultPayerId = patch.defaultPayerId
      nextDefaultPayerIds = patch.defaultPayerId
        ? [patch.defaultPayerId]
        : undefined
    }

    // defaultPayerId / defaultPayerIds 屬本機裝置偏好；若本次僅調整預設墊付人而未改動任何共享欄位，
    // 僅更新本機 IndexedDB，不遞增 updatedAt 亦不推播雲端，避免與多人協作遠端更新衝突
    const updated: Project = {
      ...existing,
      name: nextName,
      baseCurrency: nextBase,
      defaultSplitMode: nextDefaultSplitMode,
      defaultSplitWeights: nextDefaultSplitWeights,
      defaultSplitPercents: nextDefaultSplitPercents,
      defaultPayerId: nextDefaultPayerId,
      ...(nextDefaultPayerIds && nextDefaultPayerIds.length > 0
        ? { defaultPayerIds: nextDefaultPayerIds }
        : { defaultPayerIds: undefined }),
      startDate: nextStartDate,
      endDate: nextEndDate,
      cardColor: nextCardColor,
      cardCoverImage: nextCardCoverImage,
      members: existing.members.map((m) => ({ ...m })),
      updatedAt: sharedFieldsChanged ? now : existing.updatedAt,
    }

    // 變更專案記帳主幣別時，預先準備既有交易之匯率重算（保留原幣金額不毀帳）；缺有效匯率時拒絕變更避免 1:1 毀帳
    const affectedTxsToRecalc: Transaction[] = []
    if (baseCurrencyChanged) {
      const affected = ctx.transactions.value.filter(
        (tx) => tx.projectId === projectId && !tx.isDeleted,
      )
      if (affected.length > 0) {
        const oldToNewRate = ctx.getEffectiveExchangeRate(oldBase, nextBase)
        if (
          oldToNewRate === null ||
          !Number.isFinite(oldToNewRate) ||
          oldToNewRate <= 0
        ) {
          throw new Error('ERR_MISSING_EXCHANGE_RATE')
        }
        for (const tx of affected) {
          const txCur = tx.currency.trim().toUpperCase()
          let nextRate: number
          if (txCur === nextBase) {
            nextRate = 1
          } else if (txCur === oldBase) {
            nextRate = roundExchangeRatePrecision(oldToNewRate)
          } else {
            const origToOld = tx.exchangeRateToBase > 0 ? tx.exchangeRateToBase : 1
            nextRate = roundExchangeRatePrecision(origToOld * oldToNewRate)
          }
          if (!Number.isFinite(nextRate) || nextRate <= 0) {
            throw new Error('ERR_INVALID_EXCHANGE_RATE')
          }
          affectedTxsToRecalc.push({
            ...tx,
            exchangeRateToBase: nextRate,
            updatedAt: now,
          })
        }
      }
    }

    const { saved, updatedMap } = await runNormalVaultWriteTransaction(async () => {
      const savedProj = await saveProjectToNormalVault(updated)
      const savedTxMap = new Map<string, Transaction>()
      for (const updatedTx of affectedTxsToRecalc) {
        const savedTx = await saveTransactionToNormalVault(updatedTx)
        savedTxMap.set(savedTx.id, savedTx)
      }
      return { saved: savedProj, updatedMap: savedTxMap }
    })

    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    if (updatedMap.size > 0) {
      ctx.transactions.value = ctx.transactions.value.map(
        (tx) => updatedMap.get(tx.id) ?? tx,
      )
    }

    // 只要透過設定儲存了預設拆帳方式或預設墊付人，即清除上次記帳拆帳快取，確保下次記一筆立即代入最新專案預設
    const hasSplitOrPayerPatch =
      patch.defaultSplitMode !== undefined ||
      patch.defaultSplitWeights !== undefined ||
      patch.defaultSplitPercents !== undefined ||
      patch.defaultPayerId !== undefined ||
      patch.defaultPayerIds !== undefined
    if (defaultSplitPresetChanged || hasSplitOrPayerPatch) {
      ctx.clearProjectLastSplitConfig(projectId)
    }
    if (nextDefaultPayerId && nextDefaultPayerId !== existing.defaultPayerId) {
      ctx.syncRememberedPayerForProject(projectId, nextDefaultPayerId)
    }

    if (!sharedFieldsChanged) {
      return saved
    }

    for (const savedTx of updatedMap.values()) {
      await ctx.enqueueAndFlushProjectChange(
        projectId,
        'transaction',
        savedTx.id,
        savedTx.updatedAt,
      )
    }

    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return saved
  }

  function hasDuplicateMemberName(
    projectId: string,
    candidateName: string,
    excludeMemberId?: string,
  ): boolean {
    const normalized = candidateName.trim().toLowerCase()
    if (!normalized) return false
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return false
    return existing.members.some(
      (m) =>
        m.id !== excludeMemberId && m.name.trim().toLowerCase() === normalized,
    )
  }

  async function addProjectMember(
    projectId: string,
    memberName: string,
    avatarColor?: string,
    avatarImage?: string,
  ): Promise<Project | null> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    const trimmed = memberName.trim()
    if (!existing || !trimmed) return null
    if (hasDuplicateMemberName(projectId, trimmed)) return null

    const now = Date.now()
    const newMember: ProjectMember = {
      id: `m_${existing.members.length + 1}_${now.toString(36)}`,
      name: trimmed,
      avatarColor:
        avatarColor ||
        AVATAR_PALETTE[existing.members.length % AVATAR_PALETTE.length],
      ...(avatarImage ? { avatarImage } : {}),
    }

    const updated: Project = {
      ...existing,
      members: [...existing.members.map((m) => ({ ...m })), newMember],
      updatedAt: now,
    }

    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return saved
  }

  async function updateProjectMember(
    projectId: string,
    memberId: string,
    patch: {
      name?: string
      avatarColor?: string
      avatarText?: string | null
      avatarImage?: string | null
      paymentInfo?: string | null
    },
  ): Promise<Project | null> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return null
    const targetMember = existing.members.find((m) => m.id === memberId)
    if (!targetMember) return null
    if (
      !canActorEditMemberProfile(targetMember, ctx.currentActorIdentity.value)
    ) {
      return null
    }
    if (
      patch.name !== undefined &&
      patch.name.trim() &&
      hasDuplicateMemberName(projectId, patch.name, memberId)
    ) {
      return null
    }

    const oldName = targetMember.name.trim()
    const resolvedNextName =
      patch.name !== undefined
        ? patch.name.trim() || targetMember.name
        : targetMember.name
    const memberRenamed = resolvedNextName.trim() !== oldName
    const nextMembers = existing.members.map((m) => {
      if (m.id !== memberId) return { ...m }
      const nextAvatarText =
        patch.avatarText === null
          ? undefined
          : patch.avatarText !== undefined
            ? normalizeAvatarText(patch.avatarText)
            : m.avatarText
      const nextAvatarImage =
        patch.avatarImage === null
          ? undefined
          : patch.avatarImage !== undefined
            ? patch.avatarImage
            : m.avatarImage
      const nextPaymentInfo =
        patch.paymentInfo === null
          ? undefined
          : patch.paymentInfo !== undefined
            ? truncateUtf16Safely(patch.paymentInfo.trim(), 120) || undefined
            : m.paymentInfo
      return {
        ...m,
        name: resolvedNextName,
        avatarColor: patch.avatarColor ?? m.avatarColor,
        ...(nextAvatarText
          ? { avatarText: nextAvatarText }
          : { avatarText: undefined }),
        ...(nextAvatarImage
          ? { avatarImage: nextAvatarImage }
          : { avatarImage: undefined }),
        ...(nextPaymentInfo
          ? { paymentInfo: nextPaymentInfo }
          : { paymentInfo: undefined }),
      }
    })

    const now = Date.now()
    const updated: Project = {
      ...existing,
      members: nextMembers,
      updatedAt: now,
    }

    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )

    // 成員改名時，連動更新該專案中由該成員最後編輯之帳目（含尚未記錄 memberId 的舊資料）
    if (memberRenamed) {
      const nextEditorName = resolvedNextName.trim().slice(0, 50)
      const affectedTxs = ctx.transactions.value.filter(
        (tx) =>
          tx.projectId === projectId &&
          (tx.lastEditedByMemberId === memberId ||
            (!tx.lastEditedByMemberId && tx.lastEditedBy?.trim() === oldName)),
      )
      if (affectedTxs.length > 0) {
        const updatedTxMap = new Map<string, Transaction>()
        for (const tx of affectedTxs) {
          const nextTx: Transaction = {
            ...tx,
            lastEditedBy: nextEditorName,
            lastEditedByMemberId: memberId,
            updatedAt: now,
          }
          const savedTx = await saveTransactionToNormalVault(nextTx)
          updatedTxMap.set(savedTx.id, savedTx)
          await ctx.enqueueAndFlushProjectChange(
            projectId,
            'transaction',
            savedTx.id,
            savedTx.updatedAt,
          )
        }
        ctx.transactions.value = ctx.transactions.value.map(
          (tx) => updatedTxMap.get(tx.id) ?? tx,
        )
      }
    }

    ctx.markGoogleDriveDirty()
    return saved
  }

  function isMemberUsedInProjectTransactions(
    projectId: string,
    memberId: string,
  ): boolean {
    return ctx.transactions.value.some((tx) => {
      // 連同回收桶中尚未永久刪除的交易一併檢查，避免刪除成員後復原交易出現裸露孤兒 ID
      if (tx.projectId !== projectId || !tx.splitConfig) {
        return false
      }
      if (tx.splitConfig.payerId === memberId) return true
      if (
        tx.splitConfig.payers?.some(
          (p) => p.memberId === memberId && p.amount > 0,
        )
      ) {
        return true
      }
      return tx.splitConfig.shares.some(
        (s) => s.memberId === memberId && s.finalAmount > 0,
      )
    })
  }

  function isCurrentProjectOwner(project: Project): boolean {
    return !project.syncMeta || project.syncMeta.role === 'owner'
  }

  function canEditProjectMember(member: ProjectMember): boolean {
    return canActorEditMemberProfile(member, ctx.currentActorIdentity.value)
  }

  function canUnbindProjectMember(
    project: Project,
    member: ProjectMember,
  ): boolean {
    return canActorUnbindMember(member, ctx.currentActorIdentity.value, {
      isProjectOwner: isCurrentProjectOwner(project),
    })
  }

  function isProjectMemberBoundByMe(member: ProjectMember): boolean {
    return isMemberBoundByActor(member, ctx.currentActorIdentity.value)
  }

  function isProjectMemberBoundByOther(member: ProjectMember): boolean {
    return isMemberBoundByOther(member, ctx.currentActorIdentity.value)
  }

  async function bindProjectMember(
    projectId: string,
    memberId: string,
    options?: { applyProfile?: boolean },
  ): Promise<BindMemberCheckResult> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return { ok: false, reason: 'member_not_found' }
    const actor = await ctx.ensureCurrentActorIdentity()
    const check = canActorBindMember(existing.members, memberId, actor)
    if (!check.ok) return check

    const now = Date.now()
    const binding = createMemberBinding(actor, now)
    const profile = ctx.userProfile.value
    const shouldApplyProfile =
      options?.applyProfile !== false &&
      Boolean(
        profile.displayName.trim() ||
          profile.avatarImage ||
          profile.paymentInfo?.trim() ||
          profile.updatedAt,
      )
    const trimmedProfileName = profile.displayName.trim()
    const canApplyProfileName =
      Boolean(trimmedProfileName) &&
      !existing.members.some(
        (m) =>
          m.id !== memberId &&
          m.name.trim().toLowerCase() === trimmedProfileName.toLowerCase(),
      )
    const trimmedPaymentInfo = profile.paymentInfo?.trim()
    const updated: Project = {
      ...existing,
      members: existing.members.map((m) => {
        if (m.id !== memberId) return { ...m }
        return {
          ...m,
          ...(shouldApplyProfile
            ? {
                ...(canApplyProfileName ? { name: trimmedProfileName } : {}),
                ...(profile.avatarColor
                  ? { avatarColor: profile.avatarColor }
                  : {}),
                ...(profile.avatarImage
                  ? { avatarImage: profile.avatarImage }
                  : {}),
                ...(trimmedPaymentInfo
                  ? { paymentInfo: trimmedPaymentInfo }
                  : {}),
              }
            : {}),
          boundBy: binding,
        }
      }),
      ...(existing.syncMeta
        ? { syncMeta: { ...existing.syncMeta, myMemberId: memberId } }
        : {}),
      updatedAt: now,
    }
    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return { ok: true }
  }

  async function unbindProjectMember(
    projectId: string,
    memberId: string,
  ): Promise<{ ok: boolean; reason?: 'not_found' | 'not_owner' }> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return { ok: false, reason: 'not_found' }
    const target = existing.members.find((m) => m.id === memberId)
    if (!target || !target.boundBy) return { ok: false, reason: 'not_found' }
    const actor = await ctx.ensureCurrentActorIdentity()
    if (
      !canActorUnbindMember(target, actor, {
        isProjectOwner: isCurrentProjectOwner(existing),
      })
    ) {
      return { ok: false, reason: 'not_owner' }
    }

    const now = Date.now()
    const nextSyncMeta = existing.syncMeta
      ? {
          ...existing.syncMeta,
          myMemberId:
            existing.syncMeta.myMemberId === memberId
              ? undefined
              : existing.syncMeta.myMemberId,
        }
      : undefined
    const updated: Project = {
      ...existing,
      members: existing.members.map((m) => {
        if (m.id !== memberId) return { ...m }
        const { boundBy: _removed, ...rest } = m
        return rest
      }),
      ...(nextSyncMeta ? { syncMeta: nextSyncMeta } : {}),
      updatedAt: now,
    }
    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return { ok: true }
  }

  async function removeProjectMember(
    projectId: string,
    memberId: string,
  ): Promise<{
    ok: boolean
    reason?: 'last_member' | 'in_use' | 'bound_by_other'
  }> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return { ok: false }

    const targetMember = existing.members.find((m) => m.id === memberId)
    if (!targetMember) return { ok: false }

    if (isMemberBoundByOther(targetMember, ctx.currentActorIdentity.value)) {
      return { ok: false, reason: 'bound_by_other' }
    }

    const humanMemberCount = existing.members.filter((m) => !m.isPool).length
    if (
      existing.members.length <= 1 ||
      (!targetMember.isPool && humanMemberCount <= 1)
    ) {
      return { ok: false, reason: 'last_member' }
    }

    if (isMemberUsedInProjectTransactions(projectId, memberId)) {
      return { ok: false, reason: 'in_use' }
    }

    const remainingMembers = existing.members
      .filter((m) => m.id !== memberId)
      .map((m) => ({ ...m }))

    const cleanedDefaultPayerIds = existing.defaultPayerIds
      ?.filter((id) => id !== memberId)
    const nextDefaultPayer =
      existing.defaultPayerId === memberId
        ? cleanedDefaultPayerIds?.[0] ??
          remainingMembers.find((m) => !m.isPool)?.id ??
          remainingMembers[0]?.id
        : existing.defaultPayerId

    const cleanedDefaultWeights = existing.defaultSplitWeights
      ? Object.fromEntries(
          Object.entries(existing.defaultSplitWeights).filter(
            ([id]) => id !== memberId,
          ),
        )
      : undefined
    const cleanedDefaultPercents = existing.defaultSplitPercents
      ? Object.fromEntries(
          Object.entries(existing.defaultSplitPercents).filter(
            ([id]) => id !== memberId,
          ),
        )
      : undefined

    const cleanedSplitGroups = existing.splitGroups
      ?.map((g) => ({
        ...g,
        memberIds: g.memberIds.filter((id) => id !== memberId),
      }))
      .filter((g) => g.memberIds.length > 0)

    const now = Date.now()
    const baseExisting = ctx.toPlainClone(existing)
    const nextSyncMeta = baseExisting.syncMeta
      ? {
          ...baseExisting.syncMeta,
          myMemberId:
            baseExisting.syncMeta.myMemberId === memberId
              ? undefined
              : baseExisting.syncMeta.myMemberId,
        }
      : undefined
    const updated: Project = {
      ...baseExisting,
      members: remainingMembers,
      defaultPayerId: nextDefaultPayer,
      defaultPayerIds:
        cleanedDefaultPayerIds && cleanedDefaultPayerIds.length > 0
          ? cleanedDefaultPayerIds
          : nextDefaultPayer
            ? [nextDefaultPayer]
            : undefined,
      defaultSplitWeights:
        cleanedDefaultWeights && Object.keys(cleanedDefaultWeights).length > 0
          ? cleanedDefaultWeights
          : undefined,
      defaultSplitPercents:
        cleanedDefaultPercents && Object.keys(cleanedDefaultPercents).length > 0
          ? cleanedDefaultPercents
          : undefined,
      syncMeta: nextSyncMeta,
      splitGroups:
        cleanedSplitGroups && cleanedSplitGroups.length > 0
          ? cleanedSplitGroups
          : undefined,
      updatedAt: now,
    }

    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )

    // 順手清理既有交易（含回收桶）中該已刪除成員的 0 元分攤殘留（避免日後匯出、復原或對帳出現幽靈成員 ID）
    const txsWithZeroShare = ctx.transactions.value.filter(
      (tx) =>
        tx.projectId === projectId &&
        tx.splitConfig?.shares.some(
          (s) => s.memberId === memberId && s.finalAmount === 0,
        ),
    )
    if (txsWithZeroShare.length > 0) {
      const cleanedTxMap = new Map<string, Transaction>()
      for (const tx of txsWithZeroShare) {
        if (!tx.splitConfig) continue
        const nextShares = tx.splitConfig.shares.filter(
          (s) => !(s.memberId === memberId && s.finalAmount === 0),
        )
        if (nextShares.length === 0) continue
        const plainTx = ctx.toPlainClone(tx)
        if (!plainTx.splitConfig) continue
        const cleanedTx: Transaction = {
          ...plainTx,
          splitConfig: {
            ...plainTx.splitConfig,
            shares: nextShares,
          },
          updatedAt: now,
        }
        const savedTx = await saveTransactionToNormalVault(cleanedTx)
        cleanedTxMap.set(savedTx.id, savedTx)
        await ctx.enqueueAndFlushProjectChange(
          projectId,
          'transaction',
          savedTx.id,
          savedTx.updatedAt,
        )
      }
      if (cleanedTxMap.size > 0) {
        ctx.transactions.value = ctx.transactions.value.map(
          (tx) => cleanedTxMap.get(tx.id) ?? tx,
        )
      }
    }

    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return { ok: true }
  }

  async function toggleArchiveProject(
    projectId: string,
  ): Promise<Project | null> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return null

    const nextArchived = !existing.isArchived
    const updated: Project = {
      ...existing,
      isArchived: nextArchived,
      isActive: !nextArchived,
      members: existing.members.map((m) => ({ ...m })),
      updatedAt: Date.now(),
    }
    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )

    if (nextArchived && ctx.activeProjectId.value === projectId) {
      const next = ctx.activeProjects.value[0]?.id ?? null
      ctx.activeProjectId.value = next
      ctx.persistActiveProjectId(next)
    } else if (!nextArchived) {
      ctx.activeProjectId.value = saved.id
      ctx.persistActiveProjectId(saved.id)
    }
    ctx.markGoogleDriveDirty()
    return saved
  }

  function selectProject(projectId: string | null): void {
    ctx.activeProjectId.value = projectId
    ctx.persistActiveProjectId(projectId)
  }

  async function saveProjectSplitGroup(
    projectId: string,
    name: string,
    memberIds: string[],
  ): Promise<ProjectSplitGroup | null> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing) return null
    const trimmed = name.trim().slice(0, 32)
    const validIds = new Set(existing.members.map((m) => m.id))
    const cleanIds = Array.from(
      new Set(memberIds.filter((id) => validIds.has(id))),
    )
    if (!trimmed || cleanIds.length === 0) return null

    const currentGroups = existing.splitGroups
      ? existing.splitGroups.map((g) => ({ ...g, memberIds: [...g.memberIds] }))
      : []
    const existingIdx = currentGroups.findIndex(
      (g) => g.name.toLowerCase() === trimmed.toLowerCase(),
    )
    let savedGroup: ProjectSplitGroup
    if (existingIdx >= 0) {
      savedGroup = {
        ...currentGroups[existingIdx],
        name: trimmed,
        memberIds: cleanIds,
      }
      currentGroups[existingIdx] = savedGroup
    } else {
      if (currentGroups.length >= 20) return null
      savedGroup = {
        id: `grp_${Date.now().toString(36)}`,
        name: trimmed,
        memberIds: cleanIds,
      }
      currentGroups.push(savedGroup)
    }

    const baseExisting = ctx.toPlainClone(existing)
    const updated: Project = {
      ...baseExisting,
      splitGroups: currentGroups,
      members: baseExisting.members.map((m) => ({ ...m })),
      updatedAt: Date.now(),
    }
    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
    return savedGroup
  }

  async function removeProjectSplitGroup(
    projectId: string,
    groupId: string,
  ): Promise<void> {
    const existing = ctx.projects.value.find(
      (p) => p.id === projectId && !p.isDeleted,
    )
    if (!existing || !existing.splitGroups?.length) return

    const nextGroups = existing.splitGroups.filter((g) => g.id !== groupId)
    const baseExisting = ctx.toPlainClone(existing)
    const updated: Project = {
      ...baseExisting,
      splitGroups: nextGroups.length > 0 ? nextGroups : undefined,
      members: baseExisting.members.map((m) => ({ ...m })),
      updatedAt: Date.now(),
    }
    const saved = await saveProjectToNormalVault(updated)
    ctx.projects.value = ctx.projects.value.map((p) =>
      p.id === projectId ? saved : p,
    )
    await ctx.enqueueAndFlushProjectChange(
      projectId,
      'project',
      saved.id,
      saved.updatedAt,
    )
    ctx.markGoogleDriveDirty()
  }

  return {
    reorderProjects,
    moveProjectOrder,
    updateUserProfile,
    createProject,
    updateProject,
    toggleArchiveProject,
    selectProject,
    hasDuplicateMemberName,
    addProjectMember,
    updateProjectMember,
    isMemberUsedInProjectTransactions,
    isCurrentProjectOwner,
    canEditProjectMember,
    canUnbindProjectMember,
    isProjectMemberBoundByMe,
    isProjectMemberBoundByOther,
    bindProjectMember,
    unbindProjectMember,
    removeProjectMember,
    saveProjectSplitGroup,
    removeProjectSplitGroup,
  }
}
