import React from 'react';
import {it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import {outlineBox, outlineMask, regionPreview, runVision, side} from '../../shared/oralVision';
import RegionPreview from '../components/common/RegionPreview';

const image='data:image/jpeg;base64,AAAA';
const outline=[{x:.25,y:0},{x:1,y:0},{x:1,y:.5}];

it('draws the manual polygon and measures its area separately from the bounding box',async()=>{
  const vision=await runVision({confirmed:true,outline,rgba:new Uint8Array(side*side*4)});
  const region=regionPreview(vision,outline);
  expect(region).toMatchObject({source:'manual',box:[.25,0,1,.5],polygon:outline,framePercent:18.75});
  const {container}=render(<RegionPreview image={image} region={region}/>);
  expect(container.querySelector('polygon')).toHaveAttribute('points','25,0 100,0 100,50');
  expect(screen.getByText(/18.75%/)).toHaveTextContent(/clinician review only/);
  expect(container.querySelector('figure')).toHaveAttribute('data-no-print');
});

it('shows experimental mask bounds without implying a manual tracing',()=>{
  const region=regionPreview({maskSource:'model',mask:outlineMask(outline),region:{framePercent:18.75}},outline);
  // First covered pixel center is in column 33, one pixel past the vertex.
  expect(region.box).toEqual([33/side,0,1,.5]);
  const {container}=render(<RegionPreview image={image} region={region}/>);
  expect(screen.getByText('Experimental region')).toBeInTheDocument();
  expect(container.querySelector('polygon')).toBeNull();
});

it('drops invalid coordinates and refuses external images',()=>{
  expect(outlineBox(outline.slice(1))).toBeNull();
  expect(outlineBox([...outline,{x:1.01,y:0}])).toBeNull();
  const region={source:'manual',box:[0,0,.5,.5],framePercent:25};
  const {container,rerender}=render(<RegionPreview image="https://example.org/test.jpg" region={region}/>);
  expect(container).toBeEmptyDOMElement();
  rerender(<RegionPreview image={image} region={{...region,box:[0,0,2,2]}}/>);
  expect(container).toBeEmptyDOMElement();
});
