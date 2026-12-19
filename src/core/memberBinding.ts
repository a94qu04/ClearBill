import type { MemberBinding, ProjectMember } from '@/schemas/ledgerSchema'

export interface CurrentActorIdentity {
  googleEmail?: string
  ipAddress?: string
  deviceId: string
}

export type BindMemberCheckResult =
  | { ok: true }
  | {
      ok: false
      reason:
        | 'member_not_found'
        | 'pool_member_not_bindable'
        | 'already_bound_by_other'
        | 'actor_already_bound_another'
      existingMemberId?: string
    }

export function normalizeBindingEmail(email?: string | null): string | undefined {
  const trimmed = email?.trim().toLowerCase()
  return trimmed ? trimmed : undefined
}

export function normalizeBindingIp(ip?: string | null): string | undefined {
  const trimmed = ip?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * 判斷成員綁定紀錄是否與目前操作者屬於同一人：
 * - 同一個 Google 帳號（email 相同）
 * - 或同一個公網 IP
 * - 或同一台本機裝置（deviceId 相同）
 */
export function isSameBindingActor(
  binding: MemberBinding | undefined,
  actor: CurrentActorIdentity,
): boolean {
  if (!binding) return false

  const bindingEmail = normalizeBindingEmail(binding.googleEmail)
  const actorEmail = normalizeBindingEmail(actor.googleEmail)
  if (bindingEmail && actorEmail && bindingEmail === actorEmail) {
    return true
  }

  const bindingIp = normalizeBindingIp(binding.ipAddress)
  const actorIp = normalizeBindingIp(actor.ipAddress)
  if (bindingIp && actorIp && bindingIp === actorIp) {
    return true
  }

  if (binding.deviceId && actor.deviceId && binding.deviceId === actor.deviceId) {
    return true
  }

  return false
}

export function isMemberBound(member: Pick<ProjectMember, 'boundBy'>): boolean {
  return Boolean(member.boundBy)
}

export function isMemberBoundByActor(
  member: Pick<ProjectMember, 'boundBy'>,
  actor: CurrentActorIdentity,
): boolean {
  return Boolean(member.boundBy && isSameBindingActor(member.boundBy, actor))
}

export function isMemberBoundByOther(
  member: Pick<ProjectMember, 'boundBy'>,
  actor: CurrentActorIdentity,
): boolean {
  return Boolean(member.boundBy && !isSameBindingActor(member.boundBy, actor))
}

/** 查找目前操作者（同 Google 帳號、同 IP 或同裝置）在此專案中已綁定的成員 */
export function findMemberBoundByActor(
  members: readonly ProjectMember[],
  actor: CurrentActorIdentity,
): ProjectMember | undefined {
  return members.find((m) => isMemberBoundByActor(m, actor))
}

/**
 * 檢查操作者是否可綁定指定成員：
 * 1. 公費袋不可綁定
 * 2. 若目標成員已被他人綁定 -> 拒絕
 * 3. 若操作者（同 Google 帳號或同 IP／同裝置）已綁定專案內另一位成員 -> 拒絕（須先解除原本綁定）
 */
export function canActorBindMember(
  members: readonly ProjectMember[],
  targetMemberId: string,
  actor: CurrentActorIdentity,
): BindMemberCheckResult {
  const target = members.find((m) => m.id === targetMemberId)
  if (!target) {
    return { ok: false, reason: 'member_not_found' }
  }
  if (target.isPool) {
    return { ok: false, reason: 'pool_member_not_bindable' }
  }
  if (isMemberBoundByOther(target, actor)) {
    return { ok: false, reason: 'already_bound_by_other' }
  }

  const existingBound = members.find(
    (m) => m.id !== targetMemberId && isMemberBoundByActor(m, actor),
  )
  if (existingBound) {
    return {
      ok: false,
      reason: 'actor_already_bound_another',
      existingMemberId: existingBound.id,
    }
  }

  return { ok: true }
}

/**
 * 檢查操作者是否可解除指定成員之綁定：
 * - 綁定者本人可解除
 * - 或專案建立者（owner）可解除專案內任一已綁定成員
 */
export function canActorUnbindMember(
  member: Pick<ProjectMember, 'boundBy'>,
  actor: CurrentActorIdentity,
  options?: { isProjectOwner?: boolean },
): boolean {
  if (!member.boundBy) return false
  if (options?.isProjectOwner) return true
  return isMemberBoundByActor(member, actor)
}

/**
 * 檢查操作者是否可修改指定成員的名稱、大頭貼與收款帳號：
 * - 未綁定成員：任何人皆可修改
 * - 已綁定成員：僅綁定者本人可修改
 */
export function canActorEditMemberProfile(
  member: Pick<ProjectMember, 'boundBy'>,
  actor: CurrentActorIdentity,
): boolean {
  if (!member.boundBy) return true
  return isSameBindingActor(member.boundBy, actor)
}

export function createMemberBinding(
  actor: CurrentActorIdentity,
  now = Date.now(),
): MemberBinding {
  const googleEmail = normalizeBindingEmail(actor.googleEmail)
  const ipAddress = normalizeBindingIp(actor.ipAddress)
  return {
    ...(googleEmail ? { googleEmail } : {}),
    ...(ipAddress ? { ipAddress } : {}),
    deviceId: actor.deviceId,
    boundAt: now,
  }
}
