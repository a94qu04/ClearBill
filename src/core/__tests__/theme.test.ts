import { describe, expect, it } from 'vitest'
import {
  APP_THEMES,
  getHexLuminance,
  getThemeMetaColor,
  isDarkTheme,
  isLightHexColor,
  isNeutralWhiteTint,
  normalizeAppTheme,
  parseHexColor,
  resolveInitialTheme,
} from '@/core/theme'

describe('core/theme', () => {
  it('支援四種外觀主題並可容錯正規化', () => {
    expect(APP_THEMES).toEqual(['light', 'dark', 'cute', 'glass'])
    expect(normalizeAppTheme('light')).toBe('light')
    expect(normalizeAppTheme('DARK')).toBe('dark')
    expect(normalizeAppTheme('  cute  ')).toBe('cute')
    expect(normalizeAppTheme('glass')).toBe('glass')
    expect(normalizeAppTheme('invalid')).toBeNull()
    expect(normalizeAppTheme(null)).toBeNull()
  })

  it('依儲存值與系統深色偏好決定初始主題', () => {
    expect(resolveInitialTheme('cute', true)).toBe('cute')
    expect(resolveInitialTheme('glass', true)).toBe('glass')
    expect(resolveInitialTheme('light', true)).toBe('light')
    expect(resolveInitialTheme('dark', false)).toBe('dark')
    expect(resolveInitialTheme(null, true)).toBe('dark')
    expect(resolveInitialTheme(null, false)).toBe('light')
    expect(resolveInitialTheme('unknown', true)).toBe('dark')
  })

  it('正確判斷深色主題與 theme-color', () => {
    expect(isDarkTheme('dark')).toBe(true)
    expect(isDarkTheme('light')).toBe(false)
    expect(isDarkTheme('cute')).toBe(false)
    expect(isDarkTheme('glass')).toBe(false)

    expect(getThemeMetaColor('light')).toBe('#F2F2F7')
    expect(getThemeMetaColor('dark')).toBe('#090B10')
    expect(getThemeMetaColor('cute')).toBe('#FDF6E9')
    expect(getThemeMetaColor('glass')).toBe('#DCE8F7')
  })

  it('能正確解析 Hex 色碼並區分純白中性底色與一般彩色', () => {
    expect(parseHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseHexColor('#059669')).toEqual({ r: 5, g: 150, b: 105 })
    expect(parseHexColor('not-a-color')).toBeNull()

    expect(getHexLuminance('#ffffff')).toBe(255)
    expect(getHexLuminance('#000000')).toBe(0)
    expect(isLightHexColor('#ffffff')).toBe(true)
    expect(isLightHexColor('#4f46e5')).toBe(false)

    expect(isNeutralWhiteTint('#ffffff')).toBe(true)
    expect(isNeutralWhiteTint('#fafafa')).toBe(true)
    expect(isNeutralWhiteTint('#fffbeb')).toBe(false)
    expect(isNeutralWhiteTint('#059669')).toBe(false)
    expect(isNeutralWhiteTint('#4f46e5')).toBe(false)
  })
})
