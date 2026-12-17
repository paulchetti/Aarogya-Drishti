import React from 'react';
import {render, screen, fireEvent} from '@testing-library/react';
import {it, expect} from 'vitest';
import ClinicalCorePreview from '../components/common/ClinicalCorePreview';

it('uses current findings, updates with the photo report and excludes demo photos', () => {
  const history = { habits:['reverse_smoking'], symptoms:['trismus','ulcer','white_patch'], opening:'22', weeks:'6' };
  const report = {isOralCavityImage:true, imageQuality:'ADEQUATE', classification:'SUSPICIOUS_MALIGNANCY'};
  const preview = props => <ClinicalCorePreview history={history} {...props}/>;
  const {rerender} = render(preview({}));
  fireEvent.click(screen.getByText(/Clinical AI preview/));
  expect(screen.getByLabelText(/Ulcer days/)).toHaveValue('42');
  expect(screen.getByLabelText(/Mouth opening/)).toHaveValue('22');
  expect(screen.getByLabelText(/Reverse smoking/)).toBeChecked();
  expect(screen.queryByText(/Draft tier/)).toBeNull();
  for (const [label,value] of [[/Oral site/,'lip'],[/Neck lump/,'no'],[/Difficulty swallowing/,'no']]) {
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
  }
  fireEvent.click(screen.getByLabelText(/I checked/));
  expect(screen.getByText(/Draft tier · HIGH/)).toBeInTheDocument();
  rerender(preview({report}));
  expect(screen.getByText(/Draft tier · URGENT/)).toBeInTheDocument();
  rerender(preview({report:{...report,imageQuality:'INADEQUATE'}}));
  expect(screen.queryByText(/Draft tier/)).toBeNull();
  rerender(preview({report,sample:true}));
  expect(screen.queryByText(/Draft tier/)).toBeNull();
  rerender(preview({language:'te'}));
  fireEvent.change(screen.getByLabelText(/Search local cards/),{target:{value:'చుట్ట'}});
  expect(screen.getByText(/QA01/)).toBeInTheDocument();
});
