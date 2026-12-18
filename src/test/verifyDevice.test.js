import {it,expect,vi,afterEach} from 'vitest';
import {verifyDevice} from '../services/verifyDevice';

afterEach(()=>vi.unstubAllGlobals());
function install(status) {
  const active={postMessage:vi.fn((_,[port])=>port.postMessage(status))};
  vi.stubGlobal('isSecureContext',true);
  vi.stubGlobal('navigator',{serviceWorker:{controller:active,ready:Promise.resolve(),register:async()=>({active})}});
}
const script='https://test.example/app.js';
it('checks the controlling worker for this exact build',async()=>{
  install({complete:true,assets:['/app.js']});
  await expect(verifyDevice(script)).resolves.toBeUndefined();
});
it('rejects partial and mismatched caches',async()=>{
  for (const status of [{complete:false,assets:['/app.js']},{complete:true,assets:['/old.js']}]){
    install(status);
    await expect(verifyDevice(script)).rejects.toThrow(/Incomplete/);
  }
});
