import { describe, expect, it } from 'vitest'
import {
  formatProjectDateRange,
  getOrderedHumanMembersForCard,
  resolveProjectOwnerMemberId,
} from '@/views/projectCardHelpers'

describe('projectCardHelpers', () => {
  const members = [
    { id: 'm1', name: 'Alice' },
    { id: 'm2', name: 'Bob' },
    { id: 'm3', name: 'Charlie' },
    { id: 'pool_1', name: '公費袋', isPool: true },
  ]

  it('resolveProjectOwnerMemberId 優先取 syncMeta.myMemberId，其次為真人 defaultPayerId，並忽略公費袋', () => {
    expect(
      resolveProjectOwnerMemberId({
        members,
        defaultPayerId: 'm2',
        syncMeta: { myMemberId: 'm3' },
      }),
    ).toBe('m3')

    expect(
      resolveProjectOwnerMemberId({
        members,
        defaultPayerId: 'm2',
      }),
    ).toBe('m2')

    // 若預設墊付人為公費袋，安全回退第一位真人成員
    expect(
      resolveProjectOwnerMemberId({
        members,
        defaultPayerId: 'pool_1',
      }),
    ).toBe('m1')
  })

  it('getOrderedHumanMembersForCard 將專案所有人置於第一位且保留其餘成員順序', () => {
    const res = getOrderedHumanMembersForCard({
      members,
      syncMeta: { myMemberId: 'm3' },
    })
    expect(res.ownerId).toBe('m3')
    expect(res.members.map((m) => m.id)).toEqual(['m3', 'm1', 'm2'])
  })

  it('formatProjectDateRange 正確格式化同年、跨年、單日與單邊日期', () => {
    expect(formatProjectDateRange('2026-05-01', '2026-05-05')).toBe(
      '2026/05/01 – 05/05',
    )
    expect(formatProjectDateRange('2026-12-28', '2027-01-03')).toBe(
      '2026/12/28 – 2027/01/03',
    )
    expect(formatProjectDateRange('2026-05-01', '2026-05-01')).toBe('2026/05/01')
    expect(formatProjectDateRange('2026-05-01', undefined)).toBe('2026/05/01 –')
    expect(formatProjectDateRange(undefined, '2026-05-05')).toBe('– 2026/05/05')
    expect(formatProjectDateRange('', '')).toBe('')
  })
})
