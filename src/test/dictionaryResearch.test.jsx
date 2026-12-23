import React from 'react';
import {it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DictionaryResearch from '../components/common/DictionaryResearch';

const image='data:image/jpeg;base64,AAAA';
const pilot={
  research_only:true,clinical_decision:null,site_candidate:'tongue',
  dataset_folder_prediction:'variation',calibrated_confidence:null,
  quality_annotation_predictions:{shadow:'unmarked','out of focus':'annotated'},
  experimental_grid_8x8:Array.from({length:8},(_,y)=>Array.from({length:8},(_,x)=>Number(y===2 && x===3))),
};

it('shows research annotations without inventing a confidence or enabling the grid',()=>{
  const {container,rerender}=render(<DictionaryResearch pilot={pilot} image={image}/>);
  for(const text of ['Tongue','Variation','Resembles marked examples','Resembles unmarked examples']){
    expect(screen.getByText(text)).toBeInTheDocument();
  }
  expect(screen.getByRole('region')).toHaveAttribute('data-no-print');
  expect(container.textContent).not.toContain('%');
  expect(container.querySelector('svg,img')).toBeNull();
  rerender(<DictionaryResearch pilot={null} image={image}/>);
  expect(container).toBeEmptyDOMElement();
  rerender(<DictionaryResearch pilot={{...pilot,clinical_decision:'diagnosis'}} image={image}/>);
  expect(container).toBeEmptyDOMElement();
});

it('aligns the enabled grid with the image, and can show the original alone',async()=>{
  const user=userEvent.setup();
  const {container}=render(<DictionaryResearch pilot={{...pilot,showGrid:true}} image={image}/>);
  expect(screen.getByRole('img',{name:/highlighted 1 of 64/})).toBeInTheDocument();
  expect(container.querySelectorAll('rect')).toHaveLength(64);
  expect(container.querySelector('rect[x="3"][y="2"]')).not.toHaveAttribute('fill','none');
  await user.click(screen.getByRole('button',{name:'Hide grid'}));
  expect(container.querySelector('svg')).toBeNull();
  expect(container.querySelector('img')).toHaveAttribute('src',image);
  await user.click(screen.getByRole('button',{name:'Show grid'}));
  expect(container.querySelector('svg')).toBeInTheDocument();
});

it('supports Telugu and suppresses malformed or unauthorized overlays',()=>{
  const {container,rerender}=render(<DictionaryResearch te image={image} pilot={{...pilot,showGrid:'true'}}/>);
  expect(screen.getByText('నాలుక')).toBeInTheDocument();
  expect(container.querySelector('svg')).toBeNull();
  rerender(<DictionaryResearch image={image} pilot={{...pilot,showGrid:true,experimental_grid_8x8:[[1]]}}/>);
  expect(container.querySelector('svg')).toBeNull();
  rerender(<DictionaryResearch image="https://example.org/photo" pilot={{...pilot,showGrid:true}}/>);
  expect(container.querySelector('img')).toBeNull();
});
