import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect} from 'vitest';
import ModelAudit from '../ModelAudit';
import {reviewEvidence} from '../../shared/reviewEvidence';
import audit from '../data/modelAudit.json';
import study from '../data/groupedAudit.json';
import development from '../data/developmentAudit.json';

it('excludes cancer from three-class scores and exposes failures',()=>{
  render(<ModelAudit/>);
  expect(screen.getByText(/cannot predict cancer/)).toBeInTheDocument();
  expect(screen.getAllByText(/Calling every image normal/)).toHaveLength([study.test,study.code].filter(Boolean).length);
  expect(screen.getByText(/cancer photos were classified/)).toBeInTheDocument();
  for (const row of [study.validation,study.test,study.code]){
    expect(row.matrix.map(r=>r.reduce((a,b)=>a+b,0))).toEqual(row.classes);
    const correct=[0,1,2].map(i=>row.matrix[i][i]);
    expect(correct.reduce((a,b)=>a+b,0)/(row.images-row.classes[3])).toBeCloseTo(row.accuracy,6);
    expect(correct.reduce((a,b,i)=>a+b/row.classes[i],0)/3).toBeCloseTo(row.balanced,6);
  }
});
import {ORAL_SCREENING_CLASSIFICATIONS} from '../../shared/oralScreening';

it('reconciles real development predictions and filters research sources',()=>{
  render(<ModelAudit/>);
  for(const [name,row] of Object.entries(development.results)){
    expect(screen.getByText(name)).toBeInTheDocument();
    expect(row.images).toBe(study.train.images+study.validation.images);
    expect(row.groups).toBe(study.train.groups+study.validation.groups);
    expect(row.matrix.map(r=>r.reduce((a,b)=>a+b,0))).toEqual(row.classes);
    expect([0,1,2].reduce((s,i)=>s+row.matrix[i][i]/row.classes[i],0)/3).toBeCloseTo(row.balanced,7);
  }
  fireEvent.change(screen.getByPlaceholderText(/MeMoSA/),{target:{value:'MeMoSA'}});
  expect(screen.getByText(/MEMOSA · MeMoSA/)).toBeInTheDocument();
  expect(screen.queryByText(/WEB01 ·/)).toBeNull();
});
it('keeps history conflicts without an image and avoids double counting a photo',()=>{
  const result=reviewEvidence({history:{symptoms:['neckLump']},intake:{neckLump:false},triage:{flags:[{field:'vision'}]}});
  expect(result.conflicts).toHaveLength(1);
  expect(result.agreements).toHaveLength(0);
  expect(result.gaps.join(' ')).toMatch(/same photo/);
});
it('reconciles all measured counts with the main taxonomy and saved scores',()=>{
  expect(ORAL_SCREENING_CLASSIFICATIONS.filter(x=>audit.labels.includes(x))).toEqual(audit.labels);
  for (const m of audit.models) {
    expect(m.balanced).toBeCloseTo(m.saved,5);
    expect(m.matrix.flat().reduce((a,b)=>a+b,0)).toBe(m.splits.test);
    m.matrix.forEach((row,i)=>expect(row.reduce((a,b)=>a+b,0)).toBe(m.thresholdMatrix[i].reduce((a,b)=>a+b,0)));
  }
});
