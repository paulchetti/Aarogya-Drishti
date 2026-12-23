import React from 'react';
import {it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {topics,guideAnswer} from '../services/offlineGuide';
import AIChatBot from '../components/Dashboard/AIChatBot';
import {LanguageProvider} from '../context/LanguageContext';

it('keeps every guide topic aligned in both languages and declines prescription requests',()=>{
  for(const topic of topics){
    expect(guideAnswer(topic.en)).toBe(topic.answer);
    expect(guideAnswer(topic.te,'te')).toBe(topic.telugu);
  }
  expect(guideAnswer('medicine dose for pain')).toContain('contact a clinician');
  expect(guideAnswer('xxyyzz')).toContain('contact a clinician');
});

it('answers locally and clears the conversation on context change',()=>{
  localStorage.setItem('aarogya_language','en');
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  const fetch = vi.spyOn(window,'fetch').mockRejectedValue(new Error('offline'));
  try {
    const view=id=><LanguageProvider><AIChatBot activePatient={{id}}/></LanguageProvider>;
    const {rerender}=render(view('a'));
    fireEvent.click(screen.getByTitle(/Click to chat/));
    const q=screen.getByLabelText('Screening question');
    fireEvent.change(q,{target:{value:'How do I take a photo?'}});
    fireEvent.keyDown(q,{key:'Enter'});
    expect(screen.getByText(/Get consent/)).toBeInTheDocument();
    rerender(view('b'));
    expect(screen.queryByText(/Get consent/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  }finally{fetch.mockRestore();online.mockRestore();}
});

it('allows only a valid local sentence index and rejects arbitrary prompts',async()=>{
  const {selectGuideLine} = await import('../services/guideHighlight');
  const sendMessage=vi.fn().mockResolvedValueOnce({content:'2'}).mockResolvedValueOnce({content:'unsupported clinical advice'});
  const close=vi.fn();
  const engine={createConversation:async()=>({sendMessage,close})};
  const signal=new AbortController().signal;
  await expect(selectGuideLine(engine,'private text',signal)).rejects.toThrow('Unsupported');
  expect(sendMessage).not.toHaveBeenCalled();
  await expect(selectGuideLine(engine,topics[0].answer,signal)).resolves.toMatch(/^Get consent/);
  await expect(selectGuideLine(engine,topics[0].answer,signal)).rejects.toThrow('withheld');
  expect(close).toHaveBeenCalledTimes(2);
});

it('uses existing bilingual dictionary cards offline and restricts desktop requests to catalog IDs',async()=>{
  const {cards,matchCard,relatedCard}=await import('../services/guideDictionary');
  for(const card of cards){
    expect(matchCard(card.question.en)).toBe(card);
    expect(matchCard(card.question.te)).toBe(card);
  }
  expect(matchCard('prescribe medicine for biopsy')).toBeNull();
  const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({index:0})})
    .mockResolvedValueOnce({ok:true,json:async()=>({index:10,text:'unexpected'})});
  vi.stubGlobal('fetch',fetch);
  try {
    await expect(relatedCard('QA07')).rejects.toThrow();
    vi.stubGlobal('location',{origin:'http://127.0.0.1:8765'});
    await expect(relatedCard('unknown free text')).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect((await relatedCard('QA07')).id).toBe('QA08');
    expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify({topic:'QA07'}));
    await expect(relatedCard('QA07')).rejects.toThrow();
  } finally { vi.unstubAllGlobals(); }
});
