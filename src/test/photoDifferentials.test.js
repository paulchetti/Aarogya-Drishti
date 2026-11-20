import { describePhotoDifferentials } from '../../server/photoDifferentials.js';
import { expect, it } from 'vitest';

it('keeps each report tied to the findings returned for that case', () => {
  const first = { interpretation: 'Cause uncertain', finding: 'Glare obscures the cheek surface.' };
  const second = { interpretation: 'Cause uncertain', finding: 'A discrete colour change is visible near the lip.' };
  expect(describePhotoDifferentials([first])).toEqual(['Cause uncertain — Glare obscures the cheek surface.']);
  expect(describePhotoDifferentials([second])).toEqual(['Cause uncertain — A discrete colour change is visible near the lip.']);
  expect(describePhotoDifferentials([])).toBeNull();
  expect(describePhotoDifferentials([{interpretation: 'Unsupported label'}])).toBeNull();
});
