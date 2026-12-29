import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {launchBrowser,closeBrowser,createPage,defaultBaseUrl} from './harness.mjs';
const browser=await launchBrowser(),base=defaultBaseUrl();mkdirSync('artifacts/browser',{recursive:true});
try{
 {
  // Enter while the first count is still loading: wait for that request, do not cancel and repeat it.
  // A focus event replaces the pending count: the Enter must survive that too.
  const page=await createPage(browser,{width:390});const held=[],aborted=[];
  page.on('requestfailed',r=>{if(new URL(r.url()).pathname==='/api/assistant/quota')aborted.push(r.failure()?.errorText);});
  await page.setRequestInterception(true);page.on('request',r=>{if(new URL(r.url()).pathname==='/api/assistant/quota')held.push(r);else void r.continue();});
  const until=async n=>{const end=Date.now()+4000;while(held.length<n&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,20));assert.equal(held.length,n);};
  await page.goto(new URL('/assistente',base).href,{waitUntil:'domcontentloaded'});await until(1);
  await page.type('#assistant-prompt','Prova');await page.keyboard.press('Enter');await new Promise(resolve=>setTimeout(resolve,200));
  assert.equal(held.length,1,'one quota request while the first is pending');assert.deepEqual(aborted,[]);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await until(2);
  await held[1].respond({status:200,contentType:'application/json',body:JSON.stringify({available:true,remaining:10,resetAt:new Date(Date.now()+3600000).toISOString()})});
  await page.waitForSelector('#assistant-free-title',{timeout:4000});await page.close();
 }
 for(const width of [390,768,1280]){
  const page=await createPage(browser,{width});await page.setViewport({width,height:900});const requests=[],errors=[];let remaining=10,quotaDown=true;
  page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  page.on('request',r=>{
   const path=new URL(r.url()).pathname;
   if(path==='/api/assistant/quota'){if(quotaDown){void r.respond({status:503,contentType:'text/plain',body:'giù'});return;}void r.respond({status:200,contentType:'application/json',body:JSON.stringify({available:true,remaining,resetAt:new Date(Date.now()+3600000).toISOString()})});return;}
   if(path!=='/api/assistant/chat'){void r.continue();return;}
   const body=JSON.parse(r.postData());requests.push({headers:r.headers(),body});if(body.mode==='free')remaining--;
   const answer={ok:true,kind:'ai_answer',provider:body.provider,model:body.model,text:'I pagamenti dei comuni sono dati di cassa. Periodo 2025.',evidence:[{dataset:'siope_comuni',title:'Pagamenti dei Comuni',sources:[{name:'SIOPE',url:'https://www.siope.it/',period:'2025'}]}]};
   void r.respond({status:200,contentType:'text/event-stream',headers:{'X-Assistant-Remaining':String(remaining),'X-Assistant-Reset':new Date(Date.now()+3600000).toISOString()},body:[{type:'delta',text:answer.text.slice(0,15)},{type:'delta',text:answer.text.slice(15)},{type:'done',response:answer}].map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')});
  });
  await page.goto(new URL('/assistente',base).href,{waitUntil:'networkidle0'});
  // The count cannot be read: Enter must explain and offer a retry, not demand a personal key.
  await page.waitForFunction(()=>document.querySelector('#assistant-help')?.innerText.includes('Non riesco a verificare'));
  await page.type('#assistant-prompt','Prova');await page.keyboard.press('Enter');await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal(await page.$('dialog[open]'),null);assert.equal(requests.length,0);assert.equal(await page.$eval('#assistant-prompt',e=>e.value),'Prova','the question is kept');
  quotaDown=false;await page.click('#assistant-help button::-p-text(Riprova)');await page.waitForSelector('[data-free-quota]');
  await page.$eval('#assistant-prompt',e=>{e.focus();e.select();});await page.keyboard.press('Backspace');
  assert.match(await page.$eval('[data-free-quota]',e=>e.textContent),/10 domande/);
  await page.type('#assistant-prompt','Pagamenti dei comuni nel 2025');await page.keyboard.press('Enter');await page.waitForSelector('#assistant-free-title');assert.equal(requests.length,0);
  assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'DIALOG','the consent opens on its title, with no button pre-selected');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.equal(requests.length,0);
  await page.focus('#assistant-prompt');await page.keyboard.press('Enter');await page.waitForSelector('#assistant-free-title');
  const bounds=await page.$eval('dialog[open]',e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,w:innerWidth,overflow:e.scrollWidth-e.clientWidth};});assert.ok(bounds.left>=0&&bounds.right<=bounds.w&&bounds.overflow<=1);
  await page.screenshot({path:`artifacts/browser/assistant-free-consent-${width}-${process.env.DVNS_COLOR_SCHEME??"light"}.png`});
  await page.click('button::-p-text(Accetta e invia)');await page.waitForSelector('button[aria-label="Copia risposta"]');
  assert.equal(requests[0].headers.authorization,undefined);assert.equal(requests[0].body.mode,'free');assert.equal(requests[0].body.model,'deepseek-v4.1-flash');assert.equal(requests[0].body.consent,true);
  await page.waitForFunction(()=>document.querySelector('[data-free-quota]').textContent.includes('9 domande'));
  // Simulate the authoritative final remaining question, then verify the personal-key handoff.
  remaining=1;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>document.querySelector('[data-free-quota]').textContent.includes('1 domanda'));
  await page.type('#assistant-prompt','E in Calabria?');await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelectorAll('button[aria-label="Copia risposta"]').length===2);
  assert.deepEqual(requests[1].body.messages.map(m=>m.role),['user','assistant','user']);
  await page.waitForFunction(()=>document.querySelector('[data-free-quota]').textContent.includes('esaurite'));
  await page.type('#assistant-prompt','Continua con la mia chiave');await page.keyboard.press('Enter');await page.waitForSelector('#assistant-provider');assert.equal(requests.length,2);
  await page.select('#assistant-provider','regolo');assert.equal(await page.$eval('#assistant-model',e=>e.value),'deepseek-v4.1-flash');await page.type('#assistant-api-key','test-only-regolo-personal-key');await page.click('dialog input[type="checkbox"]');await page.click('button[type="submit"]::-p-text(Usa in questa scheda)');
  // Closing settings restores focus in requestAnimationFrame. Wait for that
  // accessibility transition before focusing the composer, or Enter can reopen settings.
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')?.startsWith('Impostazioni AI:'));
  assert.equal(await page.$$eval('[data-assistant-reply]',es=>es.length),2,'key handoff retains conversation');
  await page.focus('#assistant-prompt');await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelectorAll('button[aria-label="Copia risposta"]').length===3);
  assert.equal(requests[2].headers.authorization,'Bearer test-only-regolo-personal-key');assert.equal(requests[2].body.messages.length,5);assert.ok(!JSON.stringify(requests[2].body).includes('test-only-regolo-personal-key'));
  assert.ok(await page.$eval('body',e=>e.scrollWidth<=document.documentElement.clientWidth));await page.screenshot({path:`artifacts/browser/assistant-free-handoff-${width}-${process.env.DVNS_COLOR_SCHEME??"light"}.png`});assert.deepEqual(errors,[]);await page.close();
 }
 {
  // The shared provider limit: the pause is announced, the final refusal explains itself and «Riprova» asks again.
  // An intercepted response cannot be streamed, so the page's own fetch is replaced.
  for(const width of [390,1280]){
   const page=await createPage(browser,{width});await page.setViewport({width,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.evaluateOnNewDocument(()=>{
    const original=window.fetch;let asked=0;window.__asked=()=>asked;
    window.fetch=(input,init)=>{
     const path=new URL(typeof input==='string'?input:input.url??input.href,location.href).pathname;
     if(path==='/api/assistant/quota')return Promise.resolve(Response.json({available:true,remaining:10,resetAt:new Date(Date.now()+3600000).toISOString()}));
     if(path!=='/api/assistant/chat')return original(input,init);
     asked++;const encode=e=>new TextEncoder().encode('data: '+JSON.stringify(e)+'\n\n');
     return Promise.resolve(new Response(new ReadableStream({start(c){
      c.enqueue(encode({type:'activity',activity:{id:'planning',label:'Molte richieste in questo momento: riprovo tra poco',status:'running'}}));
      window.__refuse=()=>{c.enqueue(encode({type:'error',response:{ok:false,kind:'ai_error',code:'rate_limit',message:'In questo momento arrivano troppe domande al servizio gratuito. Riprova tra un minuto.',quotaRefunded:true}}));c.close();};
     }}),{headers:{'content-type':'text/event-stream','X-Assistant-Remaining':'9','X-Assistant-Reset':new Date(Date.now()+3600000).toISOString()}}));
    };
   });
   await page.goto(new URL('/assistente',base).href,{waitUntil:'networkidle0'});await page.waitForSelector('[data-free-quota]');
   await page.type('#assistant-prompt','Quanto spende lo Stato per l’istruzione?');await page.keyboard.press('Enter');await page.waitForSelector('#assistant-free-title');await page.click('button::-p-text(Accetta e invia)');
   await page.waitForFunction(()=>document.querySelector('[data-assistant-reply]')?.innerText.includes('riprovo tra poco'));
   assert.ok(await page.evaluate(()=>document.body.scrollWidth<=document.documentElement.clientWidth),'the waiting line fits');
   await page.screenshot({path:`artifacts/browser/assistant-limit-wait-${width}-${process.env.DVNS_COLOR_SCHEME??"light"}.png`});
   await page.evaluate(()=>window.__refuse());await page.waitForFunction(()=>document.body.innerText.includes('Riprova tra un minuto'));
   await page.screenshot({path:`artifacts/browser/assistant-limit-refused-${width}-${process.env.DVNS_COLOR_SCHEME??"light"}.png`});
   await page.click('main button::-p-text(Riprova)');await page.waitForFunction(()=>window.__asked()===2);
   assert.deepEqual(errors,[]);await page.close();
  }
 }
 console.log('PASS free assistant: consent, quota, history, Regolo BYOK handoff, 390/768/1280px');
}finally{await closeBrowser(browser);}
