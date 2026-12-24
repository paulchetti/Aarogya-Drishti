import {dictionary as d, classes, check} from './dictionary.ts'
import type {Intake, Vision, Tier} from './types.ts'

export function evaluateScreening(intake: Intake, vision?: Vision) {
  // A nested vision result would otherwise be overwritten by the optional
  // second argument, silently dropping RF08. Reject misplaced fields.
  check(intake && Object.keys(intake).every(key =>
    ['site','lesion','habits','ulcerDays','openingMm','neckLump','swallowingDifficulty'].includes(key)))
  check(d.sub_sites.some(s=>s.id===intake.site) && d.lesion_types.some(l=>l.id===intake.lesion))
  const {habits, ulcerDays, openingMm, neckLump, swallowingDifficulty} = intake
  check(Array.isArray(habits) && habits.length<=d.risk_factors.length &&
    [...habits].every(h=>d.risk_factors.some(f=>f.id===h)) && new Set(habits).size===habits.length)
  check(Number.isSafeInteger(ulcerDays) && ulcerDays>=0 && Number.isFinite(openingMm) &&
    openingMm>=0 && openingMm<=100 && typeof neckLump==='boolean' && typeof swallowingDifficulty==='boolean')
  check(vision===undefined || (vision && classes.includes(vision.classification) &&
    (vision.confidence===undefined || (Number.isFinite(vision.confidence) && vision.confidence>=0 && vision.confidence<=1))))
  const label = vision?.classification
  const fields: Record<string,unknown> = {...intake, vision:label}
  const flags = d.red_flag_rules.filter(({field,op,value})=>{
    const x = fields[field]
    switch(op) {
      case 'in': return Array.isArray(value) && value.includes(String(x))
      case 'eq': return x===value
      case 'gte': return Number(x)>=Number(value)
      case 'lt': return Number(x)<Number(value)
      default: throw Error('Unknown rule')
    }
  })
  const score = d.risk_factors.filter(f=>habits.includes(f.id)).reduce((n,f)=>n+f.weight,0)
    + Number(ulcerDays>0) + (label?.startsWith('OPMD') ? 3 : Number(label==='INDETERMINATE'))
  const thresholds = d.triage_pathways
  const priority = Math.max(score,...flags.map(f=>thresholds[f.tier as Tier]))
  const tier = (Object.keys(thresholds) as Tier[]).sort((a,b)=>thresholds[b]-thresholds[a]).find(t=>priority>=thresholds[t])!
  return {version:d.version, status:d.status, tier, score, flags, counseling:d.counseling_scripts_te_en[tier]}
}
