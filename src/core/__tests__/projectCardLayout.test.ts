import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HOME_PROJECT_CARD_LAYOUT,
  getHomeProjectCardLayoutMeta,
  HOME_PROJECT_CARD_LAYOUT_OPTIONS,
  HOME_PROJECT_CARD_LAYOUTS,
  normalizeHomeProjectCardLayout,
  resolveHomeProjectCardLayout,
  sliceVisibleHomeProjects,
} from '@/core/projectCardLayout'

describe('core/projectCardLayout', () => {
  it('支援六種顯示模式並可容錯正規化', () => {
    expect(HOME_PROJECT_CARD_LAYOUTS).toEqual([
      '1x1',
      '2x1',
      '1x2',
      '2x2',
      '1xn',
      '2xn',
    ])
    expect(HOME_PROJECT_CARD_LAYOUT_OPTIONS).toHaveLength(6)
    expect(normalizeHomeProjectCardLayout('1x1')).toBe('1x1')
    expect(normalizeHomeProjectCardLayout('1*2')).toBe('1x2')
    expect(normalizeHomeProjectCardLayout('2×1')).toBe('2x1')
    expect(normalizeHomeProjectCardLayout('  2X2  ')).toBe('2x2')
    expect(normalizeHomeProjectCardLayout('1*N')).toBe('1xn')
    expect(normalizeHomeProjectCardLayout('2×n')).toBe('2xn')
    expect(normalizeHomeProjectCardLayout('3x3')).toBeNull()
    expect(normalizeHomeProjectCardLayout(null)).toBeNull()
  })

  it('無效值回退至預設 2x1', () => {
    expect(resolveHomeProjectCardLayout(undefined)).toBe(
      DEFAULT_HOME_PROJECT_CARD_LAYOUT,
    )
    expect(resolveHomeProjectCardLayout('invalid')).toBe('2x1')
    expect(resolveHomeProjectCardLayout('1*n')).toBe('1xn')
  })

  it('正確回傳各模式欄數、列數與上限', () => {
    expect(getHomeProjectCardLayoutMeta('1x1')).toMatchObject({
      columns: 1,
      rows: 1,
      maxItems: 1,
    })
    expect(getHomeProjectCardLayoutMeta('1x2')).toMatchObject({
      columns: 1,
      rows: 2,
      maxItems: 2,
    })
    expect(getHomeProjectCardLayoutMeta('2x1')).toMatchObject({
      columns: 2,
      rows: 1,
      maxItems: 2,
    })
    expect(getHomeProjectCardLayoutMeta('2x2')).toMatchObject({
      columns: 2,
      rows: 2,
      maxItems: 4,
    })
    expect(getHomeProjectCardLayoutMeta('1xn')).toMatchObject({
      columns: 1,
      rows: null,
      maxItems: null,
    })
    expect(getHomeProjectCardLayoutMeta('2xn')).toMatchObject({
      columns: 2,
      rows: null,
      maxItems: null,
    })
  })

  it('依模式正確切片專案與判斷虛線新增框顯示時機', () => {
    const items = ['p1', 'p2', 'p3', 'p4', 'p5']

    expect(sliceVisibleHomeProjects(items, '1x1')).toEqual({
      visibleProjects: ['p1'],
      showAddCard: false,
      hiddenCount: 4,
    })

    expect(sliceVisibleHomeProjects(['p1'], '2x1')).toEqual({
      visibleProjects: ['p1'],
      showAddCard: true,
      hiddenCount: 0,
    })

    expect(sliceVisibleHomeProjects(['p1', 'p2'], '2x1')).toEqual({
      visibleProjects: ['p1', 'p2'],
      showAddCard: false,
      hiddenCount: 0,
    })

    expect(sliceVisibleHomeProjects(['p1', 'p2', 'p3'], '2x2')).toEqual({
      visibleProjects: ['p1', 'p2', 'p3'],
      showAddCard: true,
      hiddenCount: 0,
    })

    expect(sliceVisibleHomeProjects(items, '2x2')).toEqual({
      visibleProjects: ['p1', 'p2', 'p3', 'p4'],
      showAddCard: false,
      hiddenCount: 1,
    })

    expect(sliceVisibleHomeProjects(items, '1xn')).toEqual({
      visibleProjects: items,
      showAddCard: true,
      hiddenCount: 0,
    })

    expect(sliceVisibleHomeProjects(items, '2xn')).toEqual({
      visibleProjects: items,
      showAddCard: true,
      hiddenCount: 0,
    })
  })
})
