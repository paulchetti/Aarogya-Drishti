import {it,expect,vi} from 'vitest';
import {apiRequest} from '../services/apiClient';
import {analyzeOralLesionWithGemini,askDrishtiClinicalAssistant} from '../services/geminiOralCancerService';

vi.mock('../services/apiClient',()=>({apiRequest:vi.fn()}));

it('uses the server proxy and limits chat context to the selected record ID',async()=>{
  apiRequest.mockResolvedValueOnce({ok:true,data:{success:true,answer:'Ready'}});
  const patientContext={id:'test',name:'Example',contact:'private'};
  const result=await askDrishtiClinicalAssistant('Hello',{patientContext});
  expect(result.mode).toBe('gemini');
  const [path,opts]=apiRequest.mock.calls.at(-1);
  expect(path).toBe('/ai/chat');
  expect(opts.body.patientContext).toEqual({id:'test'});
});

it('sends the selected photo and propagates an unsuitable image response',async()=>{
  apiRequest.mockResolvedValueOnce({ok:false,status:422,data:{message:'Retake'}});
  const photo='data:image/png;base64,AA==';
  await expect(analyzeOralLesionWithGemini(photo,{name:'Example',habits:'reported'}))
    .rejects.toMatchObject({code:'UNSUITABLE_ORAL_IMAGE'});
  const [path,opts]=apiRequest.mock.calls.at(-1);
  expect(path).toBe('/ai/analyze');
  expect(opts.body).toEqual({imageBase64:photo,mimeType:'image/png',patientContext:{site:'',habits:'reported'}});
});
