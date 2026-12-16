import { describe, expect, it } from 'vitest'
import {
  clampIsoDateYearToFourDigits,
  ISO_DATE_MAX,
  ISO_DATE_MIN,
} from '@/core/ledgerHelpers'

describe('ISO 日期 4 碼年份限制輔助', () => {
  it('上下限常數符合 4 碼年份 YYYY-MM-DD 格式', () => {
    expect(ISO_DATE_MIN).toBe('0001-01-01')
    expect(ISO_DATE_MAX).toBe('9999-12-31')
  })

  it('已為 4 碼年份或空字串時原樣回傳', () => {
    expect(clampIsoDateYearToFourDigits('')).toBe('')
    expect(clampIsoDateYearToFourDigits('   ')).toBe('')
    expect(clampIsoDateYearToFourDigits('2026-12-16')).toBe('2026-12-16')
    expect(clampIsoDateYearToFourDigits('0001-01-01')).toBe('0001-01-01')
    expect(clampIsoDateYearToFourDigits('9999-12-31')).toBe('9999-12-31')
  })

  it('年份超過 4 碼時自動截斷為前 4 碼', () => {
    expect(clampIsoDateYearToFourDigits('20261-12-16')).toBe('2026-12-16')
    expect(clampIsoDateYearToFourDigits('202612-05-01')).toBe('2026-05-01')
    expect(clampIsoDateYearToFourDigits('123456-01-31')).toBe('1234-01-31')
  })
})
