import { describe, expect, it } from 'vitest';
import { isValidOralScreeningReport, normalizeOralScreeningReport } from '../../shared/oralScreening.js';

const baseReport = {
  isOralCavityImage: true,
  imageRejectionReason: 'None',
  classification: 'NORMAL',
  categoryName: 'No obvious abnormality visible',
  clinicalImpression: 'This image shows oral mucosa without an obvious visible lesion.',
  imageQuality: 'ADEQUATE',
  urgency: 'ROUTINE',
  urgencyLabel: 'Routine clinician follow-up',
  anatomicalSite: 'Buccal mucosa',
  visualBiomarkers: ['No obvious visible lesion in this image'],
  riskFactorCorrelation: 'Not assessed',
  clinicalActionPlan: ['Continue routine clinician-led oral examination.'],
  summaryNarrative: 'Image-based screening only; it does not rule out disease.',
};

describe('oral image screening report validation', () => {
  it('accepts a complete report for a clear oral-cavity image', () => {
    expect(isValidOralScreeningReport(baseReport)).toBe(true);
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
