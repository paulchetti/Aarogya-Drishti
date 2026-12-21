import {it,expect,vi} from 'vitest';
import {describe as analyze,checkModel,loadEngine,SIZE,installed} from '../services/deviceMedGemma';

const file = {size:SIZE,slice:()=>({text:async()=>'LITERTLM'})};
const signal = new AbortController().signal;

it('rejects truncated or invalid model files before loading',async()=>{
  await expect(checkModel(new Blob(['LITERTLM']))).rejects.toThrow(/4.69/);
  await expect(checkModel({...file,slice:()=>({text:async()=>'bad'})})).rejects.toThrow(/4.69/);
  expect(await installed({getFileHandle:async()=>({getFile:async()=>file})})).toBe(file);
});

it('uses a local model blob and explicitly configured runtime',async()=>{
  const sdk={Backend:{GPU:1},loadLiteRtLm:vi.fn(),Engine:{create:vi.fn()}};
  await loadEngine(sdk,file,'/runtime/',signal);
  expect(sdk.loadLiteRtLm).toHaveBeenCalledWith('/runtime/');
  expect(sdk.Engine.create).toHaveBeenCalledWith(expect.objectContaining({model:file,visionBackend:1,modelCache:false,maxVisionTokensPerImage:280}));
});

it('uses an isolated conversation and suppresses clinical output',async()=>{
  const conversation={sendMessage:vi.fn().mockResolvedValueOnce({content:[{type:'text',text:'View: oral\nFraming: partial\nLocation: tongue\nFinding: visible\nColor: pink\nForm: unclear\nEdge: distinct\nSurface: smooth'}]}).mockResolvedValueOnce({content:'Normal tissue.'}),close:vi.fn()};
  const engine={createConversation:vi.fn(async()=>conversation)};
  const image=new Blob(['pixels']);
  expect(await analyze(engine,image,signal)).toMatchObject({View:'oral',Framing:'partial',Location:'tongue',Finding:'visible',Color:'pink',Form:null,Edge:'distinct',Surface:'smooth'});
  expect(engine.createConversation.mock.calls[0][0].sessionConfig.maxOutputTokens).toBe(128);
  expect(conversation.sendMessage.mock.calls[0][0].content[0].data).toBe(image);
  await expect(analyze(engine,image,signal)).rejects.toThrow(/withheld/);
  expect(conversation.close).toHaveBeenCalledTimes(2);
});

it('discards cancelled responses and closes the conversation',async()=>{
  const controller=new AbortController();
  const conversation={sendMessage:async()=>{controller.abort();return {content:'ignore'};},close:vi.fn(),cancel:vi.fn()};
  await expect(analyze({createConversation:async()=>conversation},new Blob(),controller.signal)).rejects.toThrow();
  expect(conversation.cancel).toHaveBeenCalled();
  expect(conversation.close).toHaveBeenCalled();
});

it.each(['Color: red', 'Location: tongue', 'UNKNOWN', 'Location: gum\nColor: pink\nTake medication', 'Location: gum\nColor: pink\nShape: 2cm','Location: gum\nColor: pink\nColor: white'])('withholds incomplete or out-of-scope observations %s',async content=>{
  const conversation={sendMessage:async()=>({content}),close:vi.fn()};
  await expect(analyze({createConversation:async()=>conversation},new Blob(),signal)).rejects.toThrow(/withheld/);
  expect(conversation.close).toHaveBeenCalled();
});
