export type Language = 'en' | 'te'
export type Intake = {
  site: string
  lesion: string
  habits: string[]
  ulcerDays: number
  openingMm: number
  neckLump: boolean
  swallowingDifficulty: boolean
}
export type Vision = { classification: 'NORMAL'|'BENIGN'|'OPMD_LOW_RISK'|'OPMD_HIGH_RISK'|'SUSPICIOUS_MALIGNANCY'|'INDETERMINATE', confidence?: number }
export type Tier = 'LOW'|'MODERATE'|'HIGH'|'URGENT'
