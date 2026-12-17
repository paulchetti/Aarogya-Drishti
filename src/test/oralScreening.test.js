import { describe, expect, it } from 'vitest';
import {
  buildOralScreeningPrompt,
  getOralScreeningErrorMessage,
  isValidOralScreeningReport,
  normalizeOralScreeningReport,
} from '../../shared/oralScreening.js';

it('distinguishes network restrictions and provider outages from photo rejection', () => {
  expect(getOralScreeningErrorMessage({code:'AI_NETWORK_BLOCKED'})).toMatch(/server network access/);
  expect(getOralScreeningErrorMessage({code:'AI_PROVIDER_BUSY'})).toMatch(/same photo later/);
});

const screeningScore = {
  lesionAppearance: { score: 0, rationale: 'No visible lesion is apparent.' },
  colourAbnormality: { score: 0, rationale: 'No visible colour abnormality is apparent.' },
  surfaceTexture: { score: 0, rationale: 'Surface detail is visible and appears unremarkable.' },
  anatomicalLocation: { score: 0, rationale: 'The site is not identified as a higher-concern location.' },
  ulcerationOrGrowth: { score: 0, rationale: 'No ulceration or growth is visible.' },
  visibleWarningSigns: { score: 0, rationale: 'No visible warning sign is apparent; symptoms require history.' },
  totalScore: 0,
  riskClassification: 'LOW_VISUAL_CONCERN',
  explanation: 'Illustrative image score only; a low score cannot rule out cancer.',
};

function scoreForTotal(total) {
  const capacities = [
    ['lesionAppearance', 2],
    ['colourAbnormality', 2],
    ['surfaceTexture', 2],
    ['anatomicalLocation', 1],
    ['ulcerationOrGrowth', 2],
    ['visibleWarningSigns', 1],
  ];
  let remaining = total;
  const parameters = Object.fromEntries(capacities.map(([key, maximum]) => {
    const value = Math.min(remaining, maximum);
    remaining -= value;
    return [key, { score: value, rationale: `Image-grounded score ${value}.` }];
  }));
  const riskClassification = total <= 2
    ? 'LOW_VISUAL_CONCERN'
    : total <= 5
      ? 'MODERATE_VISUAL_CONCERN'
      : total <= 8
        ? 'HIGH_VISUAL_CONCERN'
        : 'VERY_HIGH_VISUAL_CONCERN';
  return {
    ...parameters,
    totalScore: total,
    riskClassification,
    explanation: 'Illustrative score only; low score cannot rule out cancer.',
  };
}

const baseReport = {
  isOralCavityImage: true,
  imageRejectionReason: 'None',
  classification: 'NORMAL',
  categoryName: 'No obvious abnormality visible',
  clinicalImpression: 'This image shows oral mucosa without an obvious visible lesion.',
  clinicalCaseDescription: 'The visible buccal mucosa appears pink without an obvious lesion.',
  clinicalObservation: 'The visible buccal mucosa appears pink without an obvious lesion; persistence and symptoms are unavailable from this image.',
  anatomicalSignificance: 'The visible buccal mucosa is part of the oral cavity screening examination.',
  clinicalSignificance: 'Persistent abnormalities deserve professional review; a photograph cannot establish diagnosis.',
  imageQuality: 'ADEQUATE',
  urgency: 'ROUTINE',
  urgencyLabel: 'Routine clinician follow-up',
  anatomicalSite: 'Buccal mucosa',
  visualBiomarkers: ['No obvious visible lesion in this image'],
  differentialConsiderations: ['No specific differential is suggested by the visible appearance.'],
  possibleConditions: ['No specific differential is suggested by the visible appearance.'],
  riskFactors: ['Tobacco and areca nut are relevant general risks; patient history was not reported.'],
  warningSigns: ['Symptoms and persistence are unavailable from the photograph and require patient history.'],
  screeningScore,
  scoreExplanation: 'Illustrative, non-validated image-assessment score; a low score cannot rule out cancer.',
  riskFactorCorrelation: 'Not assessed',
  clinicalActionPlan: ['Continue routine clinician-led oral examination.'],
  summaryNarrative: 'Image-based screening only; it does not rule out disease.',
};

describe('oral image screening report validation', () => {
  it('accepts a complete report for a clear oral-cavity image', () => {
    expect(isValidOralScreeningReport(baseReport)).toBe(true);
    expect(normalizeOralScreeningReport(baseReport)).toMatchObject({
      clinicalCaseDescription: baseReport.clinicalCaseDescription,
      anatomicalSignificance: baseReport.anatomicalSignificance,
      differentialConsiderations: baseReport.differentialConsiderations,
      screeningScore: baseReport.screeningScore,
    });
  });

  it('requires the detailed, non-diagnostic explanation fields', () => {
    expect(isValidOralScreeningReport({
      ...baseReport,
      differentialConsiderations: [],
    })).toBe(false);
    expect(isValidOralScreeningReport({
      ...baseReport,
      clinicalCaseDescription: '',
    })).toBe(false);
    expect(isValidOralScreeningReport({
      ...baseReport,
      screeningScore: { ...screeningScore, totalScore: 3 },
    })).toBe(false);
    expect(isValidOralScreeningReport({
      ...baseReport,
      screeningScore: {
        ...screeningScore,
        lesionAppearance: { score: 3, rationale: 'Out of range.' },
      },
    })).toBe(false);
  });

  it('rejects copied prompt instructions instead of accepting them as analysis', () => {
    expect(isValidOralScreeningReport({
      ...baseReport,
      clinicalObservation: 'Section 1: actual image observation; state normal/abnormal appearance.',
    })).toBe(false);
    expect(isValidOralScreeningReport({
      ...baseReport,
      riskFactors: ['Section 4: explain relevance of smoking and mark history not reported.'],
    })).toBe(false);
  });

  it.each([
    [2, 'LOW_VISUAL_CONCERN'],
    [3, 'MODERATE_VISUAL_CONCERN'],
    [5, 'MODERATE_VISUAL_CONCERN'],
    [6, 'HIGH_VISUAL_CONCERN'],
    [8, 'HIGH_VISUAL_CONCERN'],
    [9, 'VERY_HIGH_VISUAL_CONCERN'],
    [10, 'VERY_HIGH_VISUAL_CONCERN'],
  ])('maps total score %i to %s', (total, riskClassification) => {
    expect(isValidOralScreeningReport({
      ...baseReport,
      screeningScore: scoreForTotal(total),
    })).toBe(true);
    expect(scoreForTotal(total).riskClassification).toBe(riskClassification);
  });

  it('does not assign a concern band when any score parameter is unavailable', () => {
    const partialScore = {
      ...scoreForTotal(3),
      anatomicalLocation: { score: null, rationale: 'Unavailable from this image.' },
      riskClassification: 'UNAVAILABLE',
    };
    expect(isValidOralScreeningReport({ ...baseReport, screeningScore: partialScore })).toBe(true);
    expect(isValidOralScreeningReport({
      ...baseReport,
      screeningScore: { ...partialScore, riskClassification: 'MODERATE_VISUAL_CONCERN' },
    })).toBe(false);
  });

  it('asks for all eight report sections without presenting differentials as diagnoses', () => {
    const prompt = buildOralScreeningPrompt({ site: 'Lateral tongue', habits: 'Areca nut' });
    expect(prompt).toContain('clinicalObservation');
    expect(prompt).toContain('differentialConsiderations');
    expect(prompt).toContain('screeningScore object');
    expect(prompt).toContain('FOLLOW THIS EXACT REPORT ORDER');
    expect(prompt).toContain('low score never rules out cancer');
    expect(prompt).toContain('never present them as diagnoses');
    expect(prompt).toContain('Areca nut');
    expect(prompt).toContain('Do not generate a sample, demo, template, or hypothetical case.');
    expect(prompt).toContain('Do not list generic risk factors as if present in this patient.');
    expect(prompt).not.toContain('"lesionAppearance": { "score": 0');
  });

  it('accepts an inadequate oral image report with an explicitly unavailable score', () => {
    const unavailableScore = Object.fromEntries(
      Object.entries(screeningScore).map(([key, value]) => [
        key,
        value && typeof value === 'object' && 'score' in value
          ? { score: null, rationale: 'Unavailable from this image.' }
          : value,
      ])
    );
    unavailableScore.totalScore = null;
    unavailableScore.riskClassification = 'UNAVAILABLE';
    const report = {
      ...baseReport,
      classification: 'INDETERMINATE',
      imageQuality: 'INADEQUATE',
      urgency: 'MODERATE',
      imageRejectionReason: 'The oral image is too blurred to assess tissue detail; retake in focus with good lighting.',
      screeningScore: unavailableScore,
    };
    expect(normalizeOralScreeningReport(report)).toMatchObject({
      classification: 'INDETERMINATE',
      imageQuality: 'INADEQUATE',
      screeningScore: { totalScore: null, riskClassification: 'UNAVAILABLE' },
    });
  });

  it('accepts an empty or null imageRejectionReason on a valid oral-cavity report and normalizes it to None', () => {
    const withEmptyReason = { ...baseReport, imageRejectionReason: '' };
    const withNullReason = { ...baseReport, imageRejectionReason: null };
    expect(isValidOralScreeningReport(withEmptyReason)).toBe(true);
    expect(normalizeOralScreeningReport(withEmptyReason)).toMatchObject({
      isOralCavityImage: true,
      imageRejectionReason: 'None',
    });
    expect(normalizeOralScreeningReport(withNullReason)).toMatchObject({
      isOralCavityImage: true,
      imageRejectionReason: 'None',
    });

    expect(isValidOralScreeningReport({
      ...baseReport,
      isOralCavityImage: false,
      classification: 'INDETERMINATE',
      imageQuality: 'INADEQUATE',
      urgency: 'MODERATE',
      imageRejectionReason: '',
    })).toBe(false);
  });

  it('rejects a selfie or non-oral image unless it is explicitly indeterminate and inadequate', () => {
    const selfieReport = {
      ...baseReport,
      isOralCavityImage: false,
      imageRejectionReason: 'The image shows a face rather than the inside of the mouth.',
      classification: 'SUSPICIOUS_MALIGNANCY',
    };
    expect(isValidOralScreeningReport(selfieReport)).toBe(false);

    const rejectedImageReport = {
      ...selfieReport,
      classification: 'INDETERMINATE',
      imageQuality: 'INADEQUATE',
      urgency: 'MODERATE',
      urgencyLabel: 'Retake the photograph and arrange clinician review if there is a concern.',
    };
    expect(normalizeOralScreeningReport(rejectedImageReport)).toMatchObject({
      isOralCavityImage: false,
      classification: 'INDETERMINATE',
    });
  });

  it('maps AI timeout errors to a clear retry message without blaming the photo', () => {
    const msg = getOralScreeningErrorMessage({ code: 'AI_TIMEOUT', status: 504 });
    expect(msg).toMatch(/timed out/i);
    expect(msg).not.toContain('5 seconds');
    expect(msg).not.toContain('clear, well-lit photo');
  });
});
