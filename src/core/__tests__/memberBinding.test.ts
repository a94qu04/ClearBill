import { describe, expect, it } from 'vitest'
import type { ProjectMember } from '@/schemas/ledgerSchema'
import {
  canActorBindMember,
  canActorEditMemberProfile,
  canActorUnbindMember,
  createMemberBinding,
  isMemberBoundByActor,
  isMemberBoundByOther,
  type CurrentActorIdentity,
} from '@/core/memberBinding'

const actorA: CurrentActorIdentity = {
  googleEmail: 'alice@example.com',
  ipAddress: '203.0.113.10',
  deviceId: 'dev_a',
}

const actorASameGoogleOtherDevice: CurrentActorIdentity = {
  googleEmail: 'ALICE@example.com',
  ipAddress: '198.51.100.20',
  deviceId: 'dev_a2',
}

const actorASameIpOtherDevice: CurrentActorIdentity = {
  ipAddress: '203.0.113.10',
  deviceId: 'dev_a3',
}

const actorB: CurrentActorIdentity = {
  googleEmail: 'bob@example.com',
  ipAddress: '198.51.100.99',
  deviceId: 'dev_b',
}

function makeMembers(): ProjectMember[] {
  return [
    { id: 'm1', name: 'Alice' },
    { id: 'm2', name: 'Bob' },
    { id: 'pool_1', name: '公費袋', isPool: true },
  ]
}

describe('memberBinding 成員綁定、鎖定與修改權限保護', () => {
  it('同一個 Google 帳號不能同時綁定多個成員', () => {
    const members = makeMembers()
    members[0].boundBy = createMemberBinding(actorA, 1000)

    const res = canActorBindMember(members, 'm2', actorASameGoogleOtherDevice)
    expect(res).toEqual({
      ok: false,
      reason: 'actor_already_bound_another',
      existingMemberId: 'm1',
    })
  })

  it('同一個 IP 不能同時綁定多個成員', () => {
    const members = makeMembers()
    members[0].boundBy = createMemberBinding(actorA, 1000)

    const res = canActorBindMember(members, 'm2', actorASameIpOtherDevice)
    expect(res).toEqual({
      ok: false,
      reason: 'actor_already_bound_another',
      existingMemberId: 'm1',
    })
  })

  it('已被他人綁定的成員不可被重複綁定，也不可被他人解除綁定', () => {
    const members = makeMembers()
    members[0].boundBy = createMemberBinding(actorA, 1000)

    expect(isMemberBoundByActor(members[0], actorA)).toBe(true)
    expect(isMemberBoundByOther(members[0], actorB)).toBe(true)

    expect(canActorBindMember(members, 'm1', actorB)).toEqual({
      ok: false,
      reason: 'already_bound_by_other',
    })
    expect(canActorUnbindMember(members[0], actorB)).toBe(false)
    expect(canActorUnbindMember(members[0], actorA)).toBe(true)
    expect(canActorUnbindMember(members[0], actorASameGoogleOtherDevice)).toBe(true)
  })

  it('專案建立者可解除專案內任一已綁定成員，對未綁定成員則回傳 false', () => {
    const members = makeMembers()
    expect(canActorUnbindMember(members[0], actorB, { isProjectOwner: true })).toBe(false)

    members[0].boundBy = createMemberBinding(actorA, 1000)
    expect(canActorUnbindMember(members[0], actorB, { isProjectOwner: false })).toBe(false)
    expect(canActorUnbindMember(members[0], actorB, { isProjectOwner: true })).toBe(true)
  })

  it('公費袋不可被綁定', () => {
    const members = makeMembers()
    expect(canActorBindMember(members, 'pool_1', actorA)).toEqual({
      ok: false,
      reason: 'pool_member_not_bindable',
    })
  })

  it('被綁定的成員僅綁定者本人可修改名稱、大頭貼與收款帳號，未綁定成員則皆可修改', () => {
    const members = makeMembers()
    expect(canActorEditMemberProfile(members[0], actorB)).toBe(true)

    members[0].boundBy = createMemberBinding(actorA, 1000)
    expect(canActorEditMemberProfile(members[0], actorA)).toBe(true)
    expect(canActorEditMemberProfile(members[0], actorASameGoogleOtherDevice)).toBe(true)
    expect(canActorEditMemberProfile(members[0], actorASameIpOtherDevice)).toBe(true)
    expect(canActorEditMemberProfile(members[0], actorB)).toBe(false)
  })
})
