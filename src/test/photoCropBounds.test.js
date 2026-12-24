import {expect, it} from 'vitest';
import {createElement} from 'react';
import {fireEvent, render} from '@testing-library/react';
import PhotoCrop from '../components/common/PhotoCrop';
import {cropBounds} from '../components/common/PhotoCrop';

it('preserves the entire frame at 1× and centers a 2× crop', () => {
  expect(cropBounds(1920,1080,1,1,0)).toEqual({left:0,top:0,w:1920,h:1080});
  expect(cropBounds(1920,1080,2,0.5,0.5)).toEqual({left:480,top:270,w:960,h:540});
});

it('keeps portrait crops within the source when dragging beyond either edge', () => {
  expect(cropBounds(801,1201,3,-1,2)).toEqual({left:0,top:801,w:267,h:400});
  expect(cropBounds(801,1201,3,2,-1)).toEqual({left:534,top:0,w:267,h:400});
});

it('moves the frame with pointer drag and keeps keyboard controls synchronized', () => {
  const view = render(createElement(PhotoCrop, {source:'test.jpg', current:'test.jpg'}));
  fireEvent.click(view.getByText('Zoom and select area'));
  const frame = view.getByAltText('Full photo for cropping').parentElement;
  frame.getBoundingClientRect = () => ({width:400, height:200});
  frame.setPointerCapture = () => {};
  fireEvent(frame, new MouseEvent('pointerdown', {bubbles:true,clientX:200,clientY:100}));
  fireEvent(frame, new MouseEvent('pointermove', {bubbles:true,clientX:100,clientY:150}));
  expect(view.getByLabelText('Left / right').value).toBe('1');
  expect(view.getByLabelText('Up / down').value).toBe('0');
  view.unmount();
});
