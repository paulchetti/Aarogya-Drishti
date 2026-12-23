import React from 'react';
import {it,expect} from 'vitest';
import {render} from '@testing-library/react';
import VisionChecklist from '../components/common/VisionChecklist';

const fields={View:'oral',gate:'accepted',Finding:'visible',Location:'tongue',Framing:'complete',
  Color:'red and white',Form:'flat patch',Edge:'rolled',Count:'multiple',
  previewRegion:{source:'experimental',box:[0,0,.5,.5],framePercent:12}};
const photo='data:image/jpeg;base64,AA==';
it('shows nine checks and keeps predicted features separate from priority',()=>{
  const {container}=render(<VisionChecklist report={{}} fields={fields} image={photo}/>);
  expect(container.querySelectorAll('dt')).toHaveLength(9);
  expect(container.textContent).toContain('rolled edge');
  expect(container.textContent).toContain('Priority undetermined');
  expect(container.querySelector('figure')).toBeTruthy();
});
it.each([{gate:'uncertain'},{Framing:'partial'},{Location:'inner cheek'},{Finding:'uncertain'}])('withholds unreliable localization %o',change=>{
  const {container}=render(<VisionChecklist report={{observations:{growth:true}}} expectedSite="tongue"
    fields={{...fields,...change}} image={photo}/>);
  expect(container.querySelector('figure')).toBeNull();
  expect(container.textContent).toContain('Uncertain.');
  expect(container.textContent).toContain('Urgent in-person');
});

it('withholds both overlays and the training class on site disagreement',()=>{
  const pilot={research_only:true,clinical_decision:null,site_candidate:'lip',dataset_folder_prediction:'oral_cancer',
    experimental_grid_8x8:Array.from({length:8},()=>Array(8).fill(1))};
  const {container}=render(<VisionChecklist report={{}} fields={{...fields,pilot}} image={photo}/>);
  expect(container.textContent).toContain('Sites disagree');
  expect(container.textContent).not.toContain('Oral cancer');
  expect(container.querySelector('figure')).toBeNull();
});
