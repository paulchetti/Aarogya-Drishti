import { describe, expect, it } from 'vitest';
import {
  buildOralScreeningPrompt,
  isValidOralScreeningReport,
  normalizeOralScreeningReport,
} from '../../shared/oralScreening.js';

const baseReport = {
  isOralCavityImage: true,
  imageRejectionReason: 'None',
  classification: 'NORMAL',
  categoryName: 'No obvious abnormality visible',
  clinicalImpression: 'This image shows oral mucosa without an obvious visible lesion.',
  clinicalCaseDescription: 'The visible buccal mucosa appears pink without an obvious lesion.',
  anatomicalSignificance: 'The visible buccal mucosa is part of the oral cavity screening examination.',
  imageQuality: 'ADEQUATE',
  urgency: 'ROUTINE',
  urgencyLabel: 'Routine clinician follow-up',
  anatomicalSite: 'Buccal mucosa',
  visualBiomarkers: ['No obvious visible lesion in this image'],
  differentialConsiderations: ['No specific differential is suggested by the visible appearance.'],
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
  });

  it('asks the model for case-style analysis without presenting differentials as diagnoses', () => {
    const prompt = buildOralScreeningPrompt({ site: 'Lateral tongue', habits: 'Areca nut' });
    expect(prompt).toContain('"clinicalCaseDescription"');
    expect(prompt).toContain('"differentialConsiderations"');
    expect(prompt).toContain('never as diagnoses');
    expect(prompt).toContain('Areca nut');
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
});
