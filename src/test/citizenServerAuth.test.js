import {expect, it, vi} from 'vitest';
import {apiRequest} from '../services/apiClient';
import {requestCitizenOtpAsync,verifyCitizenOtpAsync} from '../services/citizenAuthService';
vi.mock('../services/apiClient',()=>({apiRequest:vi.fn()}));
vi.mock('../services/referralRoutingService',()=>({getAllPatients:()=>[]}));
const email='test@example.invalid';
it.each([[{networkOffline:true},/unreachable/],[{status:429},/limiting/],[{status:503},/503/],[{status:504,timedOut:true},/timed out/]])('fails closed on %j',async(res,reason)=>{
  apiRequest.mockResolvedValue(res);
  for(const result of [await requestCitizenOtpAsync({email,isOtpMode:true}),await verifyCitizenOtpAsync(email,'000000')]){
    expect(result.success).toBe(false);
    expect(result.message).toMatch(reason);
    expect(result.demoOtp).toBeUndefined();
  }
  expect(localStorage.getItem('aarogya_citizen_otp_v1')).toBeNull();
});
it('requires a server-issued session before caching the profile',async()=>{
  const data={success:true,citizen:{id:'fake-id',email}};
  apiRequest.mockResolvedValueOnce({ok:true,data});
  expect((await verifyCitizenOtpAsync(email,'000000')).success).toBe(false);
  expect(localStorage.getItem('aarogya_citizen_accounts_v1')).toBeNull();
  apiRequest.mockResolvedValueOnce({ok:true,data:{...data,token:'test-session'}});
  expect((await verifyCitizenOtpAsync(email,'000000')).token).toBe('test-session');
});
