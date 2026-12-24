import { retrieve } from '../knowledge/retrieve.js';
import { linkedSources } from '../knowledge/retrieved/index.js';

// Keep evidence independent. A photo cannot verify history, and a rule triggered
// by that photo is not a second independent vote for the image classification.
export function reviewEvidence({query='', report, history={}, intake, triage}={}) {
  const agreements=[], conflicts=[], gaps=[];
  const flags = triage?.flags || [];
  const independent = flags.filter(flag => flag.field !== 'vision');
  const eligible = report?.isOralCavityImage === true && report.imageQuality === 'ADEQUATE'
    && ['NORMAL','BENIGN','OPMD_HIGH_RISK','OPMD_LOW_RISK','SUSPICIOUS_MALIGNANCY'].includes(report.classification);
  const concerning = eligible && !['NORMAL','BENIGN'].includes(report.classification);
  if (!intake || !triage) gaps.push('No confirmed intake and rule evaluation.');
  if (!eligible) gaps.push('No adequate, conclusive oral photo report for comparison.');
  if (flags.some(f=>f.field==='vision')) gaps.push('The image rule uses the same photo and cannot independently confirm it.');
  if (intake && triage && eligible) {
    if (independent.length && !concerning)
      conflicts.push('The image label is normal or benign, but intake rules fired ('+independent.map(f=>f.id).join(', ')+'). Keep those flags for review.');
    else if (independent.length && concerning)
      agreements.push('Both history or exam rules and the photo call for review. This does not confirm a diagnosis.');
    else if (concerning)
      gaps.push('The image raises concern without a matching intake flag. Check the image and intake independently.');
  }
  if (intake && triage) {
    if (intake.neckLump === false && history.symptoms?.some(s=>['neck_lump','neckLump'].includes(s)))
      conflicts.push('Neck lump is reported in history but marked absent at intake.');
    if (intake.swallowingDifficulty === false && history.symptoms?.some(s=>['swallowing_difficulty','swallowingDifficulty'].includes(s)))
      conflicts.push('Swallowing difficulty is reported in history but marked absent at intake.');
  }
  const search = query.trim() || [intake?.site, intake?.lesion, ...(history?.symptoms || []),
    ...independent.map(f=>f.en), eligible && report.classification].filter(Boolean).join(' ').replaceAll('_',' ');
  const evidence = search ? retrieve(search.slice(0,500),5) : [];
  if (!evidence.length) gaps.push('No matching reference. Leave the question open.');
  const summary = conflicts.length ? 'Conflicting inputs require clinician review.'
    : agreements.length ? agreements[0]
    : evidence.length ? 'Review the retrieved references alongside the original findings.'
    : 'Insufficient evidence for a supported answer.';
  return {summary,agreements,conflicts,gaps,evidence:[...evidence.slice(0,1),...linkedSources(evidence),...evidence.slice(1)]};
}
