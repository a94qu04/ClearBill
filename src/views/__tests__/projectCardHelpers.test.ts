import { describe, expect, it } from 'vitest'
import {
  getCurrencyFlagEmoji,
  getCurrencyRegionCode,
} from '@/core/currencyCatalog'
import {
  canProjectCardStatsFitSideBySide,
  computeDevicePreviewCardWidths,
  computeProjectCardCoverHeight,
  DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX,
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

  it('computeDevicePreviewCardWidths 依手機、平板、桌機視窗寬度回傳 1×1、2×1 與專案主卡真實寬度比例', () => {
    const mobile = computeDevicePreviewCardWidths(390)
    expect(mobile.homeCard1x1Width).toBe(mobile.projectHeroWidth)
    expect(mobile.homeCard2x1Width).toBeLessThan(mobile.homeCard1x1Width)
    expect(mobile.homeCard1x1Width / mobile.homeCard2x1Width).toBeGreaterThan(1.9)

    const tablet = computeDevicePreviewCardWidths(820)
    expect(tablet.homeCard1x1Width).toBe(tablet.projectHeroWidth)
    expect(tablet.homeCard2x1Width).toBeLessThan(tablet.homeCard1x1Width)

    const desktop = computeDevicePreviewCardWidths(1280)
    expect(desktop.homeCard1x1Width).toBeLessThan(desktop.projectHeroWidth)
    expect(desktop.homeCard1x1Width / desktop.projectHeroWidth).toBeCloseTo(5 / 12, 1)
    expect(desktop.homeCard2x1Width).toBeLessThan(desktop.homeCard1x1Width)
    expect(desktop.homeCard1x1Width / desktop.homeCard2x1Width).toBeGreaterThan(1.9)
  })

  it('currencyCatalog 國旗查詢正確對應常見幣別與未知幣別', () => {
    expect(getCurrencyRegionCode('krw')).toBe('KR')
    expect(getCurrencyRegionCode('TWD')).toBe('TW')
    expect(getCurrencyRegionCode('JPY')).toBe('JP')
    expect(getCurrencyRegionCode('XXX')).toBeNull()
    expect(getCurrencyFlagEmoji('KRW')).toBe('🇰🇷')
    expect(getCurrencyFlagEmoji('TWD')).toBe('🇹🇼')
    expect(getCurrencyFlagEmoji('XXX')).toBe('')
  })

  it('canProjectCardStatsFitSideBySide 依容器寬度與兩張統計卡所需寬度決定並排或分排', () => {
    // 寬度足夠：(320 - 8) / 2 = 156，兩張卡各需 120 + 2 = 122 <= 156 → 並排
    expect(
      canProjectCardStatsFitSideBySide({
        containerWidth: 320,
        gap: 8,
        expenseStatNeededWidth: 120,
        poolStatNeededWidth: 110,
      }),
    ).toBe(true)

    // 其中一張金額較長導致超出半欄：(240 - 8) / 2 = 116 < 120 + 2 → 分排
    expect(
      canProjectCardStatsFitSideBySide({
        containerWidth: 240,
        gap: 8,
        expenseStatNeededWidth: 120,
        poolStatNeededWidth: 95,
      }),
    ).toBe(false)

    // 容器寬度為 0 或異常數值時安全回退分排
    expect(
      canProjectCardStatsFitSideBySide({
        containerWidth: 0,
        gap: 6,
        expenseStatNeededWidth: 100,
        poolStatNeededWidth: 100,
      }),
    ).toBe(false)
  })

  it('computeProjectCardCoverHeight 回傳累計支出欄位高度的兩倍，異常值安全回退預設高度', () => {
    expect(computeProjectCardCoverHeight(44)).toBe(88)
    expect(computeProjectCardCoverHeight(50.4)).toBe(101)
    expect(computeProjectCardCoverHeight(0)).toBe(
      DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX,
    )
    expect(computeProjectCardCoverHeight(-10)).toBe(
      DEFAULT_PROJECT_CARD_COVER_HEIGHT_PX,
    )
    expect(computeProjectCardCoverHeight(Number.NaN, 96)).toBe(96)
  })
})
