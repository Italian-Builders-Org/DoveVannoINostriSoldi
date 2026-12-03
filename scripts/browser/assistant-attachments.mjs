import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {launchBrowser,closeBrowser,defaultBaseUrl} from './harness.mjs';
const browser=await launchBrowser();
mkdirSync('artifacts/browser',{recursive:true});
mkdirSync('artifacts/assistant-fixtures',{recursive:true});
writeFileSync('artifacts/assistant-fixtures/corrotto.pdf','Not a PDF');
writeFileSync('artifacts/assistant-fixtures/lungo.txt','x'.repeat(80001));
const fixture=name=>resolve('tests/fixtures/assistant',name);
// Scope interception to the mocked API. Page-wide Puppeteer interception can pause
// worker importScripts requests on the page session and resume them on the worker
// session, leaving a real asset blocked until the application's 15-second deadline.
async function mockAssistant(page,requests,errors){
  const session=await page.createCDPSession();
  session.on('Fetch.requestPaused',({requestId,request})=>{
    void (async()=>{
      const payload=JSON.parse(request.postData);requests.push(payload);
      const activities=[{id:'attachments',label:'Allegati disponibili',status:'done',resources:payload.messages.flatMap(m=>m.attachments?.map(f=>f.name)??[])},{id:'planning',label:'Fonti selezionate',status:'done'},{id:'answer',label:'Analisi approfondita completata',status:'done'}];
      const answer={ok:true,kind:'ai_answer',provider:'openrouter',model:'openai/gpt-5.6-luna',text:`Risposta di prova ${requests.length}. Dati sintetici.\n\n| Voce | Stanziamento | Pagamenti | Residuo | Percentuale |\n|---|---:|---:|---:|---:|\n| Biblioteca | 120.000 euro | 90.000 euro | 30.000 euro | 75% |`,evidence:[]};
      await session.send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/event-stream'}],body:Buffer.from([...activities.map(activity=>({type:'activity',activity})),{type:'delta',text:answer.text},{type:'done',response:answer}].map(e=>`data: ${JSON.stringify(e)}\n\n`).join('')).toString('base64')});
    })().catch(async error=>{
      errors.push(error.message);
      await session.send('Fetch.failRequest',{requestId,errorReason:'Failed'}).catch(()=>{});
    });
  });
  await session.send('Fetch.enable',{patterns:[{urlPattern:new URL('/api/assistant/chat',defaultBaseUrl()).href,requestStage:'Request'}]});
}
let activePage,activeWidth;
try {
  // Fresh pages reproduce the worker lifecycle that exposed the interception race.
  for(let batch=0;batch<12;batch++){
    const page=await browser.newPage(),errors=[],requests=[];
    activePage=page;activeWidth=`stress-${batch}`;
    page.on('pageerror',error=>errors.push(error.message));
    await mockAssistant(page,requests,errors);
    await page.setViewport({width:390,height:844});
    await page.goto(new URL('/assistente',defaultBaseUrl()).href,{waitUntil:'networkidle0'});
    const input=await page.$('input[type="file"]');
    await input.uploadFile(...['riepilogo.pdf','relazione.docx','pagamenti.xlsx','nota.txt','criteri.md','nota.txt','criteri.md','nota.txt'].map(fixture));
    await page.waitForFunction(()=>{
      const items=Array.from(document.querySelectorAll('[aria-label="Allegati da inviare"] li'));
      return items.some(el=>el.dataset.error==='true')||(items.length===8&&items.every(el=>el.dataset.ready==='true'));
    },{timeout:20_000});
    const files=await page.$$eval('[aria-label="Allegati da inviare"] li',els=>els.map(el=>({name:el.title,ready:el.dataset.ready,error:el.dataset.error})));
    assert.ok(files.length===8&&files.every(file=>file.ready==='true'&&file.error==='false'),JSON.stringify({batch,files}));
    assert.equal(requests.length,0,'mixed-file preparation must not call the provider');
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('PASS attachments: 96 mixed files on 12 fresh pages without intercepting worker assets');
  for(const width of process.env.DVNS_ATTACHMENT_WIDTH ? [Number(process.env.DVNS_ATTACHMENT_WIDTH)] : [320,390,743,768,983,1280]) {
    const page=await browser.newPage(),errors=[],requests=[],workerEvents=[]; activePage=page;activeWidth=width;
    page.on('pageerror',error=>errors.push(error.message));
    for(const event of ['workercreated','workerdestroyed'])page.on(event,()=>{workerEvents.push({event,at:Date.now()});if(workerEvents.length>64)workerEvents.shift();});
    await page.setViewport({width,height:[743,768,983].includes(width)?695:844});
    await mockAssistant(page,requests,errors);
    await page.goto(new URL('/assistente',defaultBaseUrl()).href,{waitUntil:'networkidle0'});
    await page.evaluate(()=>{
      window.__progress=[];window.__preparationTimeline=[];
      new MutationObserver(()=>{
        for(const el of document.querySelectorAll('[role="progressbar"]')){
          const progress=Number(el.getAttribute('aria-valuenow'));window.__progress.push(progress);
          const item=el.closest('li');
          const record={slot:item?Array.from(item.parentElement.children).indexOf(item):-1,progress,at:performance.now()};
          const previous=window.__preparationTimeline.at(-1);
          if(!previous||previous.slot!==record.slot||previous.progress!==record.progress)window.__preparationTimeline.push(record);
          if(window.__preparationTimeline.length>128)window.__preparationTimeline.shift();
        }
      }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-valuenow']});
    });
    const dialogTimeout=90_000;
    const upload=async paths=>{const input=await page.$('input[type="file"]');await input.uploadFile(...paths);};
    const ready=async count=>page.waitForFunction(count=>document.querySelectorAll('[aria-label="Allegati da inviare"] li[data-ready="true"][data-error="false"]').length===count,{timeout:dialogTimeout},count).catch(async error=>{await page.screenshot({path:`artifacts/browser/assistant-attachments-${width}-failure.png`,fullPage:true});console.error(JSON.stringify({width,errors,workerEvents,preparationTimeline:await page.evaluate(()=>window.__preparationTimeline),files:await page.$$eval('[aria-label="Allegati da inviare"] li',els=>els.map(el=>({title:el.title,ready:el.dataset.ready,error:el.dataset.error}))),alerts:await page.$$eval('[role="alert"]',els=>els.map(el=>el.textContent))}));throw error;});
    const click=async label=>{
      const sel=`button[aria-label="${label}"]`;
      await page.$eval(sel,el=>el.scrollIntoView({block:'nearest',inline:'nearest'}));
      await page.click(sel);
    };
    const settled=()=>page.waitForFunction(()=>!document.getAnimations().some(animation=>animation.playState==='running' && animation.effect?.getComputedTiming?.().iterations!==Infinity));
    const complete=number=>page.waitForFunction(number=>!!document.querySelector('[data-assistant-reply] table')&&document.querySelector('[data-assistant-reply]')?.textContent.includes(`Risposta di prova ${number}.`)&&!document.querySelector('button[aria-label="Interrompi ricerca"]'),{},number);
    await upload(['riepilogo.pdf','relazione.docx','pagamenti.xlsx','nota.txt','criteri.md','nota.txt','criteri.md','nota.txt'].map(fixture));await ready(8);
    assert.equal(requests.length,0,'preparation must not call the provider');
    for(const [name,text] of [['riepilogo.pdf','Biblioteca'],['relazione.docx','120.000'],['pagamenti.xlsx','120000']]){
      await click('Anteprima '+name);await page.waitForSelector('dialog[open] pre',{timeout:dialogTimeout});assert.ok((await page.$eval('dialog pre',el=>el.textContent)).includes(text));await click('Chiudi anteprima allegato');await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')==='Anteprima '+name,{timeout:dialogTimeout},name);
    }
    await page.type('#assistant-prompt','Confronta i tre allegati sintetici. Verifica la coerenza delle cifre, calcola residui e percentuali di pagamento per biblioteca e parco, poi il totale e la percentuale complessiva ponderata. Cita i file e segnala cosa manca nel Word. Non consultare dataset ufficiali per questi dati inventati.');
    const bounds=await page.evaluate(()=>{
      const main=document.querySelector('main[aria-label="Assistente sui dati pubblici"]');
      const footer=main.querySelector('footer').getBoundingClientRect(),suggestions=main.querySelector('[aria-label="Domande di esempio"]').getBoundingClientRect(),composer=main.querySelector('form').getBoundingClientRect();
      return{footerTop:footer.top,suggestionsBottom:suggestions.bottom,composerBottom:composer.bottom,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
    });
    assert.ok(bounds.footerTop>=bounds.suggestionsBottom,`${width}: footer overlaps suggestions`);assert.ok(bounds.footerTop>=bounds.composerBottom);assert.ok(bounds.overflow<=1);
    assert.deepEqual(await page.$$eval('[aria-label="Allegati da inviare"] li',els=>els.map(el=>el.dataset.format)),['pdf','word','sheet','text','code','text','code','text']);
    await page.screenshot({path:`artifacts/browser/assistant-attachments-${width}-documents.png`,fullPage:true});
    await click('Invia domanda');await page.waitForSelector('dialog[open]',{timeout:dialogTimeout});assert.equal(requests.length,0);
    await page.select('#assistant-reasoning','medium');await page.type('#assistant-api-key','test-only-attachment-key');await page.click('dialog input[type="checkbox"]');await page.click('button[type="submit"]::-p-text(Usa in questa scheda)');
    await click('Invia domanda');await complete(1);
    assert.equal(requests[0].reasoning,"medium");assert.equal(requests[0].messages[0].attachments.length,8);assert.ok(requests[0].messages[0].attachments.every(f=>f.kind==='text'));assert.equal(await page.$$eval('[aria-label="Allegati da inviare"]',els=>els.length),0);
    assert.ok(await page.$eval('[aria-label="Allegati del messaggio"]',el=>el.firstElementChild.getBoundingClientRect().left>=el.getBoundingClientRect().left), 'the first sent attachment remains reachable when the strip overflows');
    // The composer slides over the reply for 240 ms after the first question: a click would land on it.
    await settled();
    const activity=await page.$('[data-assistant-activity] > button');assert.equal(await activity.evaluate(el=>el.getAttribute('aria-expanded')),'false');await activity.click();
    await page.waitForFunction(()=>!!document.querySelector('[aria-label="Conversazione di questa pagina"] [aria-expanded="true"]'));await settled();
    await page.screenshot({path:`artifacts/browser/assistant-attachments-${width}-answer.png`,fullPage:true});
    assert.ok(await page.$eval('body',el=>el.scrollWidth<=document.documentElement.clientWidth));
    await click('Rigenera risposta');await complete(2);assert.deepEqual(requests[1].messages[0].attachments,requests[0].messages[0].attachments);
    // The regenerated reply animates in like the first one: wait before clicking.
    await settled();await click('Modifica domanda');await page.waitForSelector('[id^="edit-message-"]');await page.$eval('[id^="edit-message-"]',el=>{el.focus();el.select();});await page.keyboard.press('Backspace');await page.type('[id^="edit-message-"]','Confronta soltanto la biblioteca nei file.');await page.click('button::-p-text(Invia modifica)');await complete(3);assert.deepEqual(requests[2].messages[0].attachments,requests[0].messages[0].attachments);
    await upload(['grafico.png','nota.txt','criteri.md'].map(fixture));await ready(3);
    await click('Anteprima grafico.png');await page.waitForSelector('dialog[open] img',{timeout:dialogTimeout});assert.equal(await page.$eval('dialog img',el=>el.naturalWidth),1000);await click('Chiudi anteprima allegato');
    await page.screenshot({path:`artifacts/browser/assistant-attachments-${width}-image-text.png`,fullPage:true});
    await page.type('#assistant-prompt','Leggi questi nuovi allegati.');await click('Invia domanda');await page.waitForFunction(()=>document.querySelectorAll('[data-assistant-reply] table').length===2&&!document.querySelector('button[aria-label="Interrompi ricerca"]'));
    assert.ok(await page.$eval('main',el=>el.innerText.includes('i file dei messaggi più vecchi non sono inclusi')));
    const latest=requests.at(-1).messages;assert.equal(latest.length,1,'older file-bearing pairs are dropped when the attachment budget is exceeded');assert.equal(latest[0].attachments[0].kind,'image');assert.ok(latest[0].attachments[0].data.startsWith('/9j/'));
    await click('Nuova chat');await page.waitForFunction(()=>!document.querySelector('[aria-label="Allegati del messaggio"]'));
    await upload([resolve('artifacts/assistant-fixtures/corrotto.pdf'),resolve('artifacts/assistant-fixtures/lungo.txt')]);await page.waitForFunction(()=>document.querySelectorAll('[aria-label="Allegati da inviare"] li[data-error="true"]').length===2);
    await page.type('#assistant-prompt','Non inviare file non leggibili');assert.equal(await page.$eval('button[aria-label="Invia domanda"]',el=>el.disabled),true);await click('Rimuovi corrotto.pdf');await click('Rimuovi lungo.txt');await page.waitForFunction(()=>!document.querySelector('[aria-label="Allegati da inviare"]'));
    await upload(Array.from({length:9},()=>fixture('nota.txt')));await page.waitForFunction(()=>document.body.innerText.includes('fino a 8 file per messaggio'));assert.equal(await page.$$eval('[aria-label="Allegati da inviare"] li',els=>els.length),0);
    // Long paste becomes a removable text file; typing keeps all characters and bounds the editor.
    await page.$eval('#assistant-prompt',el=>{el.focus();el.select();});await page.keyboard.press('Backspace');
    const pasted='Testo sintetico da conservare. '.repeat(400);
    await page.$eval('#assistant-prompt',(el,text)=>{const data=new DataTransfer();data.setData('text/plain',text);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},pasted);
    await ready(1);await click('Anteprima testo-incollato-1.txt');
    assert.equal(await page.$eval('dialog pre',el=>el.textContent),pasted.trim());await click('Chiudi anteprima allegato');
    assert.equal(await page.$eval('#assistant-prompt',el=>el.value),'Analizza il testo allegato.');
    await click('Rimuovi testo-incollato-1.txt');
    await page.$eval('#assistant-prompt',el=>{el.focus();el.select();});await page.keyboard.press('Backspace');
    await page.keyboard.sendCharacter('Domanda lunga\n'.repeat(650));
    const longDraft=await page.$eval('#assistant-prompt',el=>({length:el.value.length,height:el.getBoundingClientRect().height,scroll:el.scrollHeight,invalid:el.getAttribute('aria-invalid')}));
    assert.equal(longDraft.length,9100);assert.ok(longDraft.height<=181);assert.ok(longDraft.scroll>longDraft.height);assert.equal(longDraft.invalid,'true');
    assert.equal(await page.$eval('button[aria-label="Invia domanda"]',el=>el.disabled),true);
    assert.ok(await page.$eval('body',el=>el.scrollWidth<=document.documentElement.clientWidth));
    await page.screenshot({path:`artifacts/browser/assistant-attachments-${width}-long-text.png`,fullPage:true});
    assert.equal(await page.$('button[aria-label="Nuova chat"]'),null,'without a conversation there is nothing to reset');
    await upload([fixture('riepilogo.pdf')]);await ready(1);await click('Rimuovi riepilogo.pdf');await page.waitForFunction(()=>!document.querySelector('[aria-label="Allegati da inviare"]'));
    const observed=await page.evaluate(()=>window.__progress);assert.ok(observed.some(p=>p>=0&&p<100),'real preparation progress observed');
    assert.deepEqual(errors,[]);await page.close();console.log(`PASS attachments ${width}px: actual PDF/DOCX/XLSX/PNG/TXT/MD extraction, preview, format identity, layout, message retention, budget, invalid files and cancellation`);
  }
}catch(error){
  console.error(`Attachment browser check failed at ${activeWidth}px:`, error);
  if(activePage&&!activePage.isClosed()){
    await activePage.screenshot({path:`artifacts/browser/assistant-attachments-${activeWidth}-failure.png`,fullPage:true}).catch(()=>{});
  }
  throw error;
}finally{await closeBrowser(browser);}
