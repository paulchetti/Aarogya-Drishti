import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const browser=await puppeteer.launch({args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],executablePath:await chromium.executablePath(),headless:true,protocolTimeout:12000,dumpio:true});
console.log('Browser started');
const page=await browser.newPage();
const origin='http://127.0.0.1:4000';
const errors=[];
await page.setBypassServiceWorker(true);
page.on('console',msg=>console.log(msg.text().slice(0,120)));
page.on('pageerror',e=>errors.push(e.message));
await page.setViewport({width:390,height:844});
await page.setRequestInterception(true);
page.on('request',r=>{
  if(r.method()==='GET' && [origin,'null'].includes(new URL(r.url()).origin))return r.continue();
  errors.push(r.method()+' '+new URL(r.url()).origin);
  return r.abort();
});
const click=async name=>{
  const button=await page.waitForFunction(n=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===n&&!b.disabled),{timeout:5000},name);
  await button.click();
};
const refs='[aria-label="Scan references"]';
const clear=async()=>assert.equal(await page.$(refs),null);
async function run(){
  await click('Run on device only');
  await page.waitForSelector(refs+',main [role=alert]',{timeout:6000});
  if(!await page.$(refs)){
    const issue=await page.$eval('main [role=alert]',e=>e.textContent);
    assert.match(issue,/Retake the photo/);
    console.log('Quality gate',issue);
    return '';
  }
  const text=await page.$eval(refs,e=>e.textContent);
  assert.ok(!text.includes('withheld'));
  console.log(await page.$eval('main [role=status]',e=>e.textContent),text.slice(0,220));
  return text;
}
try{
  await page.goto(origin+'/scan-check',{waitUntil:'domcontentloaded',timeout:10000});
  console.log('Page loaded');
  assert.doesNotMatch(await run(),/Persistent sores/);
  await page.click('.scan-controls label:nth-of-type(3) input');
  await clear();
  assert.match(await run(),/Persistent sores/);
  await click('Zoom and select area');
  await click('Use selected area');
  await clear();
  await run();
  await click('Restore full photo');
  await clear();
  await run();
  assert.match(await page.$eval('main [role=status]',e=>e.textContent),/800 × 600/);
  await click('Zoom and select area');
  await page.focus('[aria-label="Zoom"]');
  for(let i=0;i<4;i++)await page.keyboard.press('ArrowLeft');
  await click('Use selected area');
  await clear();
  assert.match(await run(),/Persistent sores/);
  assert.match(await page.$eval('main [role=status]',e=>e.textContent),/selected area.*727 × 545/);
  for(const view of ['tongue','normal']){
    await page.select('select',view);
    await clear();
    await run();
  }
  await page.select('.scan-controls label:last-of-type select','te');
  assert.match(await page.$eval(refs,e=>e.textContent),/[\u0c00-\u0c7f]/);
  await click('Reset test');
  await clear();
  assert.deepEqual(errors,[]);
  console.log('Scan rehearsal passed');
}catch(e){
  console.log(errors,e.message);
  console.log((await page.evaluate(()=>document.body.innerText)).slice(0,900));
  throw e;
}finally{await browser.close();}
