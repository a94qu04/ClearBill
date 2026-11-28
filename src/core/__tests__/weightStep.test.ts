import { describe, expect, it } from 'vitest'
import {
  snapWeightToHalfStep,
  stepWeightToHalfStep,
} from '@/core/ledgerHelpers'

describe('snapWeightToHalfStep / stepWeightToHalfStep', () => {
  it('0.5 倍數應保持原值且不標記 adjusted', () => {
    expect(snapWeightToHalfStep(0)).toEqual({ value: 0, adjusted: false })
    expect(snapWeightToHalfStep(0.5)).toEqual({ value: 0.5, adjusted: false })
    expect(snapWeightToHalfStep(1)).toEqual({ value: 1, adjusted: false })
    expect(snapWeightToHalfStep(2.5)).toEqual({ value: 2.5, adjusted: false })
  })

  it('非 0.5 倍數應自動修正為最接近的 0.5 倍數並標記 adjusted', () => {
    expect(snapWeightToHalfStep(1.2)).toEqual({ value: 1, adjusted: true })
    expect(snapWeightToHalfStep(1.3)).toEqual({ value: 1.5, adjusted: true })
    expect(snapWeightToHalfStep(1.75)).toEqual({ value: 2, adjusted: true })
    expect(snapWeightToHalfStep(0.24)).toEqual({ value: 0, adjusted: true })
    expect(snapWeightToHalfStep(-1)).toEqual({ value: 0, adjusted: true })
  })

  it('按 +/- 符號後應修正為最接近的 0.5 倍數且不小於 0', () => {
    expect(stepWeightToHalfStep(1, 0.5)).toBe(1.5)
    expect(stepWeightToHalfStep(1, -0.5)).toBe(0.5)
    expect(stepWeightToHalfStep(0, -0.5)).toBe(0)
    expect(stepWeightToHalfStep(1.3, 0.5)).toBe(2)
    expect(stepWeightToHalfStep(1.2, 0.5)).toBe(1.5)
    expect(stepWeightToHalfStep(1.3, -0.5)).toBe(1)
  })
})
