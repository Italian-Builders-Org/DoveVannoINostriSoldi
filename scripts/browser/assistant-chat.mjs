import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launchBrowser, closeBrowser, createPage, defaultBaseUrl } from './harness.mjs';

const browser=await launchBrowser();
const base=defaultBaseUrl();
mkdirSync('artifacts/browser',{recursive:true});
try {
  for(const width of (process.env.DVNS_WIDTHS??'320,390,768,1280').split(',').map(Number)) {
    const page=await createPage(browser,{width});
    const errors=[],requests=[];
    let hold=false,held;
    page.on('pageerror',error=>errors.push(error.message));
    // Keep the harness input mode: below 1100px the page is a touch screen (no hover), as on CI and real tablets/phones.
    await page.setViewport({width,height:width<600?844:900,hasTouch:width<1100});
    await page.setRequestInterception(true);
    const answer={ok:true,kind:'ai_answer',provider:'openai',model:'gpt-4.1-mini',text:'## Totale\n\n**Risposta di prova**: <b>testo semplice</b>\n\n**Limiti da considerare:**\n- Periodo 2025\n- Fonte ufficiale\n\nEcco i dati:\n| Anno | Totale |\n|---|---:|\n| 2025 | 4,65 mld |\n\nApri [i Comuni](/comuni), non [pagina non citata](/non-citata) né [sito esterno](https://example.com/).',evidence:[{dataset:'siope_comuni',title:'Pagamenti dei Comuni',href:'/territori',sources:[{name:'SIOPE',url:'https://www.siope.it/',period:'2025'}],caveat:'Pagamenti di cassa: non coincidono con gli impegni di bilancio.'}],siteLinks:[{href:'/spese/panoramica',title:'Spesa pubblica'},{href:'/territori',title:'Territori'},{href:'/comuni',title:'Comuni',description:'Pagamenti, entrate e confronti per ogni Comune'}]};
    const sse=events=>request=>request.respond({status:200,contentType:'text/event-stream',body:events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join('')});
    const fulfill=sse([{type:'delta',text:answer.text.slice(0,16)},{type:'delta',text:answer.text.slice(16)},{type:'done',response:answer}]);
    // The chat response is swappable per case: the base answer, an interrupted stream, a reset, a busy handshake.
    let respond=fulfill;
    page.on('request',request=>{
      if(new URL(request.url()).pathname!=='/api/assistant/chat'){void request.continue();return;}
      requests.push({headers:request.headers(),body:JSON.parse(request.postData())});
      if(hold){held=request;return;}
      void respond(request);
    });
    await page.goto(new URL('/assistente/anteprima',base).href,{waitUntil:'networkidle0'});
    assert.equal(new URL(page.url()).pathname,'/assistente');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__copiedText=text;}}}));
    const field='#assistant-prompt';
    const click=label=>page.click(`button[aria-label="${label}"]`);
    const replace=async(selector,value)=>{await page.$eval(selector,el=>{el.focus();el.select();});await page.keyboard.press('Backspace');await page.type(selector,value);};
    const complete=async count=>{await page.waitForFunction(count=>document.querySelectorAll('[data-assistant-reply] a[href="https://www.siope.it/"]').length===count && !document.querySelector('button[aria-label="Interrompi ricerca"]'),{},count);await page.waitForFunction(()=>!document.getAnimations().some(animation=>animation.playState==='running' && animation.effect?.getComputedTiming?.().iterations!==Infinity));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
    await page.waitForSelector(field);
    assert.ok(await page.$eval('body',el=>el.scrollWidth<=document.documentElement.clientWidth),`${width}: overflow`);
    // The send button keeps one inset from the composer edge in both composer shapes (empty and docked).
    const sendInset=()=>page.$eval('button[aria-label="Invia domanda"]',button=>{const send=button.getBoundingClientRect(),box=button.closest('[class*="inputSurface"]').getBoundingClientRect();return{right:Math.round(box.right-send.right),top:Math.round(send.top-box.top),bottom:Math.round(box.bottom-send.bottom)};});
    const emptyInset=await sendInset();
    // The initial prompt, attachment picker, microphone and send button share one row.
    const controls = await page.$eval(field, textarea => {
      const surface = textarea.closest('form');
      return [surface.querySelector('button[aria-label="Aggiungi allegati e fonti"]'), textarea,
        surface.querySelector('button[aria-label="Detta la domanda"]'), surface.querySelector('button[type="submit"]')]
        .map(el => {
          const { left, right, top, height } = el.getBoundingClientRect();
          return { left, right, center: top + height / 2, height };
        });
    });
    for (const [index, control] of controls.entries()) {
      assert.ok(control.height >= 44 && Math.abs(control.center - controls[0].center) <= 2,
        `${width}: initial controls must share one row ${JSON.stringify(controls)}`);
      if (index) assert.ok(control.left >= controls[index - 1].right, `${width}: overlapping composer controls`);
    }
    // The «+» glyph stays the same distance from the composer edge when it docks.
    const plusEdge=()=>page.$eval('button[aria-label="Aggiungi allegati e fonti"] svg',svg=>{const box=svg.getBoundingClientRect(),drawn=svg.getBBox();return Math.round(box.left+drawn.x*box.width/svg.viewBox.baseVal.width-svg.closest('[class*="inputSurface"]').getBoundingClientRect().left);});
    const emptyPlusEdge=await plusEdge();
    const themeLabel=process.env.DVNS_COLOR_SCHEME==='dark'?'Passa al tema chiaro':'Passa al tema scuro';
    assert.equal(await page.$$eval(`button[aria-label="${themeLabel}"]`,els=>els.length),1);
    await page.screenshot({path:`artifacts/browser/assistant-chat-${width}-${process.env.DVNS_COLOR_SCHEME ?? "light"}.png`,fullPage:true});
    // A suggestion shows the whole question it writes: clicking fills the field, without sending, and keeps typing there.
    const suggestion=await page.$eval('[aria-label="Domande di esempio"] button',el=>el.innerText.trim());
    await page.click('[aria-label="Domande di esempio"] button');
    assert.equal(await page.$eval(field,el=>el.value),suggestion);assert.match(suggestion,/\?$/);
    await page.waitForFunction(()=>document.activeElement?.id==='assistant-prompt');assert.equal(requests.length,0);
    await replace(field,'');
    await page.type(field,'@');await page.waitForSelector('[role="listbox"]');
    await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    assert.match(await page.$eval(field,el=>el.value),/debito pubblico/);assert.equal(requests.length,0);
    await page.keyboard.press('Enter');await page.waitForSelector('dialog[open]');
    assert.equal(requests.length,0,'no key, no provider call');
    const selectGeometry=await page.$eval('#assistant-provider',el=>{const field=el.getBoundingClientRect(),icon=el.parentElement.querySelector('svg').getBoundingClientRect();return{center:Math.abs(field.top+field.height/2-icon.top-icon.height/2),right:field.right-icon.right,padding:parseFloat(getComputedStyle(el).paddingRight)};});
    assert.ok(selectGeometry.center<1 && selectGeometry.right>=12 && selectGeometry.right<=16 && selectGeometry.padding>=40,JSON.stringify(selectGeometry));
    await page.type('#assistant-api-key','test-only-router-key-123');
    await page.select('#assistant-provider','openai');
    assert.equal(await page.$eval('#assistant-api-key',el=>el.value),'');
    assert.equal(await page.$eval('#assistant-model',el=>el.value),'gpt-4.1-mini');
    await page.type('#assistant-api-key','test-only-openai-key-123');
    await page.click('button[type="submit"]::-p-text(Usa in questa scheda)');
    await page.waitForSelector('dialog [role="alert"]');assert.equal(requests.length,0);
    await page.click('dialog input[type="checkbox"]');
    const geometry=await page.$eval('dialog[open]',el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right,width:innerWidth,overflow:el.scrollWidth-el.clientWidth};});
    assert.ok(geometry.left>=0&&geometry.right<=geometry.width&&geometry.overflow<=1);
    await page.screenshot({path:`artifacts/browser/assistant-chat-${width}-settings.png`,fullPage:true});
    await page.click('button[type="submit"]::-p-text(Usa in questa scheda)');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')?.startsWith('Impostazioni AI:'));
    assert.equal(requests.length,0,'saving must not call provider');
    await replace(field,'Quanto hanno speso i Comuni nel 2025?');await page.keyboard.press('Enter');await complete(1);
    assert.equal(requests[0].headers.authorization,'Bearer test-only-openai-key-123');
    assert.equal(requests[0].headers.accept,'text/event-stream');
    assert.equal(JSON.stringify(requests[0].body).includes('test-only-openai-key-123'),false);
    assert.equal(requests[0].body.consent,true);
    assert.equal(await page.$$eval('[data-assistant-reply] b',els=>els.length),0);
    assert.equal(await page.$$eval('[data-assistant-reply] strong',els=>els.length),4,'2 bold runs + 1 site link title + the data-limit label');
    const reply=await page.$eval('[data-assistant-reply]',el=>({
      list:[...el.querySelectorAll('ul li')].some(li=>li.textContent==='Periodo 2025'),
      dash:/(^|\n)- /.test(el.innerText),
      inline:[...el.querySelectorAll('p a')].map(a=>({href:a.getAttribute('href'),target:a.target,text:a.firstChild.textContent})),
      text:el.innerText,
      site:[...el.querySelectorAll('[data-site-links] a')].map(a=>({href:a.getAttribute('href'),target:a.target})),
      external:[...el.querySelectorAll('section:not([data-site-links]) a[href^="http"]')].map(a=>({href:a.getAttribute('href'),target:a.target})),
      dataset:[...el.querySelectorAll('section:not([data-site-links]) a[href^="/"]')].map(a=>({href:a.getAttribute('href'),target:a.target,text:a.firstChild.textContent})),
      landmarks:el.querySelectorAll('nav').length,
      table:[...el.querySelectorAll('table th')].map(th=>th.textContent),
      pipes:/\|/.test(el.innerText),
      hints:el.querySelectorAll('[data-site-links] p').length,
      overflow:document.body.scrollWidth-document.documentElement.clientWidth,
    }));
    assert.ok(reply.list&&!reply.dash,'label + list lines render a real list');
    assert.deepEqual(reply.inline,[{href:'/comuni',target:'_blank',text:'i Comuni'}],'only allow-listed internal links are anchors');
    assert.ok(reply.text.includes('pagina non citata')&&reply.text.includes('sito esterno')&&reply.text.split('example.com').length===1,'rejected links keep only their label');
    assert.deepEqual(reply.site,[{href:'/spese/panoramica',target:'_blank'}],'site links open in a new tab so the in-memory chat survives; a page already linked in the text is not listed again');
    assert.equal(reply.landmarks,0,'site pages are a labelled section, not one nav landmark per answer');
    assert.deepEqual(reply.table,['Anno','Totale']);assert.equal(reply.pipes,false,'a label line before a table must not leave raw pipes');
    assert.equal(reply.hints,0,'the ↗ icon and screen-reader text already say pages open in a new tab');
    assert.doesNotMatch(reply.text,/generata con AI|Verifica numeri|Citata nella risposta/,'one AI notice lives under the composer: answers repeat no labels or verification notes');
    assert.deepEqual(reply.external,[{href:'https://www.siope.it/',target:'_blank'}],'official sources open in a new tab');
    assert.deepEqual(reply.dataset,[{href:'/territori',target:'_blank',text:'Pagamenti dei Comuni'}],'the dataset name opens its DVNS page, and that page is not listed again under Approfondisci');
    assert.ok(reply.overflow<=1,`${width}: answer overflow`);
    if(width<600){
      // On phones every standalone control is a 44px target; links inside a sentence are exempt (inline text).
      const small=await page.evaluate(()=>[...document.querySelectorAll('[data-assistant-reply] section:not([data-site-links]) a, [data-assistant-reply] button, main [class*="activitySummary"], main footer button, main footer a')].filter(el=>el.getClientRects().length).map(el=>({label:(el.getAttribute('aria-label')||el.textContent).trim().slice(0,32),height:Math.round(el.getBoundingClientRect().height)})).filter(target=>target.height<44));
      assert.deepEqual(small,[],`${width}: touch targets under 44px`);
      // Taller targets must not break the rhythm: every section heading sits the same step above its content,
      // and the sources stay closer to their dataset than to the limits box below.
      const rhythm=await page.$eval('[data-assistant-reply]',reply=>{const section=reply.querySelector('section:not([data-site-links])'),pages=reply.querySelector('section[data-site-links]');
        const text=el=>{const range=document.createRange();range.selectNodeContents(el);const rects=[...range.getClientRects()].filter(r=>r.height>0);return{top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom))};};
        const heading=text(section.querySelector('h2')),dataset=text(section.querySelector('a[href^="/"]').firstChild),source=text(section.querySelector('a[href^="http"]').firstChild);
        const limits=section.querySelector('a[href^="http"]').closest('ul').nextElementSibling.getBoundingClientRect();
        const pagesHeading=text(pages.querySelector('h2'));
        return{headingToDataset:dataset.top-heading.bottom,headingToPages:pages.querySelector('a').getBoundingClientRect().top-pagesHeading.bottom,datasetToSources:source.top-dataset.bottom,sourcesToLimits:limits.top-source.bottom};
      });
      assert.ok(Math.abs(rhythm.headingToDataset-rhythm.headingToPages)<=2,`${width}: «Fonti» and «Approfondisci» headings sit at different steps ${JSON.stringify(rhythm)}`);
      assert.ok(rhythm.sourcesToLimits>rhythm.datasetToSources,`${width}: sources sit closer to the limits than to their dataset ${JSON.stringify(rhythm)}`);
    }
    // One colophon grammar: the dataset is as dark as the answer, datasets, limits and pages share one left edge,
    // the table sits on the prose edge, and labels start on the line of their content when they sit beside it.
    const grammar=await page.$eval('[data-assistant-reply]',reply=>{
      const glyphs=el=>{const range=document.createRange();range.selectNodeContents(el);const rects=[...range.getClientRects()].filter(r=>r.height>0);return{top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom)),left:Math.min(...rects.map(r=>r.left))};};
      const sources=reply.querySelector('section:not([data-site-links])'),pages=reply.querySelector('section[data-site-links]');
      const prose=[...sources.previousElementSibling.querySelectorAll('p')].at(-1),limits=sources.querySelector('a[href^="http"]').closest('ul').nextElementSibling;
      const dataset=sources.querySelector('a[href^="/"]'),title=pages.querySelector('a strong'),labels=[sources,pages].map(section=>section.querySelector('h2'));
      return{
        datasetColour:getComputedStyle(dataset).color===getComputedStyle(prose).color,
        edges:[dataset,limits,title].map(el=>Math.round(glyphs(el).left-glyphs(dataset).left)),
        labelLeft:Math.round(glyphs(labels[0]).left-glyphs(prose).left),labelLines:[glyphs(labels[0]).top-glyphs(dataset).top,glyphs(labels[1]).top-glyphs(title).top].map(Math.round),
        aboveSources:glyphs(labels[0]).top-glyphs(prose).bottom,abovePages:glyphs(labels[1]).top-limits.getBoundingClientRect().bottom,
        tableEdge:Math.round(glyphs(reply.querySelector('td')).left-glyphs(prose).left),
      };
    });
    assert.ok(grammar.datasetColour,`${width}: the dataset link is paler than the answer`);
    assert.deepEqual(grammar.edges,[0,0,0],`${width}: dataset, limits and pages leave their shared edge ${JSON.stringify(grammar)}`);
    assert.equal(grammar.labelLeft,0,`${width}: «Fonti» leaves the prose edge ${JSON.stringify(grammar)}`);
    if(width>600)assert.ok(grammar.labelLines.every(step=>Math.abs(step)<=2),`${width}: a label is off the line of its content ${JSON.stringify(grammar)}`);
    assert.ok(grammar.aboveSources>=grammar.abovePages&&grammar.abovePages>=16,`${width}: the colophon is not set apart from the answer ${JSON.stringify(grammar)}`);
    assert.ok(Math.abs(grammar.tableEdge)<=1,`${width}: table text leaves the prose edge ${JSON.stringify(grammar)}`);
    const dockedInset=await sendInset();
    assert.equal(await plusEdge(),emptyPlusEdge,`${width}: the «+» moves when the composer docks`);
    assert.equal(dockedInset.right,emptyInset.right,`${width}: send button inset changes with the composer shape ${JSON.stringify({emptyInset,dockedInset})}`);
    assert.equal(dockedInset.bottom,dockedInset.right,`${width}: docked send button sits closer to one edge ${JSON.stringify(dockedInset)}`);
    // Focus rings (2px + 3px offset) must fit inside the horizontally clipping scroller.
    const ringRoom=await page.$eval('[data-assistant-reply]',el=>{const scroller=el.closest('[role="log"]');const box=scroller.getBoundingClientRect();return Math.min(...[...el.querySelectorAll('a, summary, button, [tabindex="0"]')].map(node=>{node.focus({focusVisible:true});const style=getComputedStyle(node);const ring=parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset);const rect=node.getBoundingClientRect();node.blur();return Math.min(rect.left-box.left,box.right-rect.right)-ring;}));});
    assert.ok(ringRoom>=0,`${width}: a focus ring is clipped by ${-ringRoom}px at the scroller edge`);
    const order=await page.$eval('[data-assistant-reply]',el=>{const sections=[...el.querySelectorAll('section')];return{sources:sections.findIndex(section=>!section.hasAttribute('data-site-links')),pages:sections.findIndex(section=>section.hasAttribute('data-site-links')),limit:el.querySelector('section:not([data-site-links]) li p:last-child')?.innerText??''};});
    assert.ok(order.sources>=0&&order.sources<order.pages,'official sources come before the DVNS pages');
    assert.match(order.limit,/^Limiti del dato:\s+Pagamenti di cassa/,'the data limit is visible without a click');
    await page.screenshot({path:`artifacts/browser/assistant-chat-${width}-answer-${process.env.DVNS_COLOR_SCHEME ?? "light"}.png`,fullPage:true});
    await click('Copia risposta');
    await page.waitForFunction(()=>typeof window.__copiedText==='string');
    const copiedAnswer=await page.evaluate(()=>window.__copiedText);
    assert.equal(copiedAnswer.split('\n').at(-1),'SIOPE: https://www.siope.it/');
    assert.ok(copiedAnswer.includes('Apri i Comuni,')&&copiedAnswer.includes(`Comuni: ${new URL('/comuni',base).href}`),'copy flattens links and lists site pages');
    // Touch screens copy the question by long press: the button would only take room beside the bubble.
    if(await page.evaluate(()=>matchMedia('(hover: hover)').matches)){
      await click('Copia domanda');
      assert.equal(await page.evaluate(()=>window.__copiedText),'Quanto hanno speso i Comuni nel 2025?');
    }
    await page.type(field,'E nel 2024?');await page.keyboard.press('Enter');await complete(2);
    assert.deepEqual(requests[1].body.messages.map(message=>message.role),['user','assistant','user']);
    assert.equal(await page.$('main[data-toolbar-hidden="true"]'),null,'streaming and programmatic scrolls never hide the toolbar');
    // The new question is at the top and its answer starts right below it: nobody lands on the sources.
    // Smooth scrolling needs a moment to settle.
    await page.waitForFunction(()=>{const log=document.querySelector('[role="log"]').getBoundingClientRect(),top=[...document.querySelectorAll('[data-assistant-reply]')].at(-1).previousElementSibling.getBoundingClientRect().top-log.top;return top>=0&&top<=90;});
    const placed=await page.evaluate(()=>{const log=document.querySelector('[role="log"]').getBoundingClientRect(),reply=[...document.querySelectorAll('[data-assistant-reply]')].at(-1),question=reply.previousElementSibling.getBoundingClientRect(),first=reply.querySelector('h3,p').getBoundingClientRect();return{question:question.top-log.top,answer:first.top-question.bottom,visible:first.bottom<log.bottom};});
    assert.ok(placed.question>=0&&placed.question<=90&&placed.answer>=8&&placed.answer<=90&&placed.visible,`${width}: the new turn is not anchored at the top ${JSON.stringify(placed)}`);
    if(width<=600){
      // On phones the toolbar slides away only when the reader scrolls down, and returns on scroll up.
      await page.$eval('[role="log"]',el=>{el.scrollTop=0;});await page.waitForFunction(()=>!document.querySelector('main[data-toolbar-hidden="true"]'));
      const box=await page.$eval('[role="log"]',el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.mouse.move(box.x,box.y);await page.mouse.wheel({deltaY:240});
      await page.waitForFunction(()=>document.querySelector('main[data-toolbar-hidden="true"]'));
      await page.mouse.wheel({deltaY:-120});
      await page.waitForFunction(()=>!document.querySelector('main[data-toolbar-hidden="true"]'));
    }
    await (await page.$$('button[aria-label="Rigenera risposta"]')).at(-1).click();await complete(2);
    assert.equal(requests.length,3);assert.equal(requests[2].body.messages.at(-1).content,'E nel 2024?');
    // With a mouse every question can be edited (actions appear on hover); on touch screens copy and edit
    // stay only on the latest question, so there the latest one is edited and its old answer is replaced.
    const touch=await page.evaluate(()=>matchMedia('(hover: none)').matches);
    const editable=await page.$$eval('button[aria-label="Modifica domanda"]',els=>els.map(el=>el.getClientRects().length>0));
    assert.deepEqual(editable,touch?[false,true]:[true,true],`${width}: editable questions (touch: ${touch})`);
    const turns=touch?2:1;
    await (await page.$$('button[aria-label="Modifica domanda"]'))[turns-1].click();
    await replace('[id^="edit-message-"]','Quanto hanno speso i Comuni nel 2024?');
    await page.click('button::-p-text(Invia modifica)');await complete(turns);
    assert.equal(requests.length,4);
    assert.deepEqual(requests[3].body.messages.map(message=>message.role),touch?['user','assistant','user']:['user'],'an edit sends only the conversation before the edited question');
    assert.equal(requests[3].body.messages.at(-1).content,'Quanto hanno speso i Comuni nel 2024?');
    assert.equal(await page.$$eval('[data-assistant-reply]',els=>els.length),turns,'edit removes downstream conversation');
    await (await page.$$('button[aria-label="Modifica domanda"]')).at(-1).click();await page.click('button::-p-text(Annulla modifica)');
    assert.equal(requests.length,4);
    hold=true;await page.type(field,'Domanda da interrompere');await page.keyboard.press('Enter');
    await page.waitForSelector('button[aria-label="Interrompi ricerca"]');await click('Interrompi ricerca');
    hold=false;if(held)await fulfill(held).catch(()=>{});
    await page.waitForFunction(()=>document.body.innerText.includes('Ricerca interrotta.'));
    assert.equal(await page.$$eval('[data-assistant-reply] a[href="https://www.siope.it/"]',els=>els.length),turns);
    await page.screenshot({path:`artifacts/browser/assistant-chat-${width}-conversation.png`,fullPage:true});
    const composer=await page.$eval(field,el=>{const r=el.closest('form').getBoundingClientRect();return{bottom:r.bottom,viewport:innerHeight,overflow:document.body.scrollWidth-document.documentElement.clientWidth};});
    assert.ok(composer.bottom<=composer.viewport&&composer.viewport-composer.bottom<130,`${width}: composer not docked`);
    assert.ok(composer.overflow<=1);
    assert.equal(await page.$('main[data-toolbar-hidden="true"]'),null,`${width}: the toolbar is hidden after a stop`);await click('Nuova chat');assert.equal(await page.$$eval('[data-assistant-reply]',els=>els.length),0);
    // Hold the last frame until the first paragraph is visible. Collapsing the
    // activity log here used to move a short answer up by more than 100px.
    await page.evaluate(() => {
      const fetch = window.fetch;
      window.fetch = (url, options) => {
        if (url !== '/api/assistant/chat') return fetch(url, options);
        window.fetch = fetch;
        const stream = new ReadableStream({
          start(controller) {
            window.sendChatFrame = event => {
              controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(event) + '\n\n'));
              if (event.type === 'done') controller.close();
            };
          },
        });
        return Promise.resolve(new Response(stream, {headers: {'Content-Type': 'text/event-stream'}}));
      };
    });
    await replace(field,'Cosa misura SIOPE?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!window.sendChatFrame);
    const sendFrame = event => page.evaluate(frame => window.sendChatFrame(frame), event);
    const query = {id:'query-0', resources:['Pagamenti dei Comuni']};
    await sendFrame({type:'activity', activity:{...query, label:'Consulto il dataset', status:'running'}});
    const activity = '[data-assistant-activity] button';
    await page.waitForSelector(activity);
    assert.match(await page.$eval(activity, el => el.innerText), /Pagamenti dei Comuni/);
    await sendFrame({type:'activity', activity:{...query, label:'Dataset consultato', status:'done'}});
    await sendFrame({type:'activity', activity:{id:'answer', label:'Preparo la risposta', status:'running'}});
    const text = 'SIOPE registra i pagamenti.';
    await sendFrame({type:'delta', text});
    const paragraph = '[data-assistant-reply] p';
    await page.waitForSelector(paragraph);
    const firstLine = () => page.$eval(paragraph, async el => {
      const reply = el.closest('[data-assistant-reply]');
      await Promise.allSettled(reply.getAnimations({subtree:true})
        .filter(animation => animation.effect.getTiming().iterations !== Infinity)
        .map(animation => animation.finished));
      return el.getBoundingClientRect().top - reply.getBoundingClientRect().top;
    });
    const streamingTop = await firstLine();
    await sendFrame({type:'activity', activity:{id:'answer', label:'Risposta completata', status:'done'}});
    await sendFrame({type:'done', response:{...answer, text, siteLinks:[]}});
    await complete(1);
    const finalTop = await firstLine();
    assert.ok(Math.abs(streamingTop-finalTop) < 1, `${width}: answer moved from ${streamingTop} to ${finalTop}`);
    await page.focus(activity);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-assistant-activity] button[aria-expanded="true"]');
    assert.match(await page.$eval('[data-assistant-activity] ol', el => el.innerText), /Pagamenti dei Comuni/);
    await click('Nuova chat');
    // Suggested questions are sent as they are and leave the draft alone; they belong to the latest answer only.
    respond=request=>sse([{type:'delta',text:'Una riga.'},{type:'done',response:{...answer,text:'Una riga.',siteLinks:[],followUps:['E nel 2023?','Quanto ha speso la Calabria nel 2025?']}}])(request);
    await replace(field,'Domanda con seguito');await page.keyboard.press('Enter');await complete(1);
    await page.waitForSelector('[data-follow-ups] button');
    await page.type(field,'bozza mia');
    const before=requests.length;
    await page.click('[data-follow-ups] button');await complete(2);
    assert.equal(requests.length,before+1);assert.equal(requests.at(-1).body.messages.at(-1).content,'E nel 2023?');
    assert.equal(await page.$eval(field,el=>el.value),'bozza mia','a suggested question must not erase the draft');
    assert.equal(await page.$$eval('[data-follow-ups]',els=>els.length),1,'only the latest answer offers next questions');
    // Keyboard: Up in an empty field reopens the last question; Escape stops a running search.
    await replace(field,'x');await page.keyboard.press('Backspace');await page.keyboard.press('ArrowUp');
    await page.waitForSelector('[id^="edit-message-"]');assert.equal(await page.$eval('[id^="edit-message-"]',el=>el.value),'E nel 2023?');
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[id^="edit-message-"]'));
    hold=true;await replace(field,'Domanda fermata da tastiera');await page.keyboard.press('Enter');
    await page.waitForSelector('button[aria-label="Interrompi ricerca"]');await page.focus(field);await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.body.innerText.includes('Ricerca interrotta.')&&!document.querySelector('button[aria-label="Interrompi ricerca"]'));
    hold=false;if(held)await fulfill(held).catch(()=>{});
    // Offline: the message names the cause.
    await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{configurable:true,value:false}));
    respond=request=>request.abort('internetdisconnected');
    await replace(field,'Domanda senza rete');await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('[data-assistant-error]')?.innerText.includes('offline'));
    await page.evaluate(()=>{delete navigator.onLine;});
    await click('Nuova chat');
    // Client robustness, on the same connection (the key stays, the thread was just reset).
    // 1) An error after partial text keeps that text on screen and offers a retry.
    respond=fulfill;
    await replace(field,'Prima domanda');await page.keyboard.press('Enter');await complete(1);
    const interrupted={ok:false,kind:'ai_error',code:'interrupted',message:'La risposta si è interrotta.'};
    respond=sse([{type:'delta',text:'Parziale che non entra nella cronologia.'},{type:'error',response:interrupted}]);
    await replace(field,'Seconda domanda interrotta');await page.keyboard.press('Enter');
    await page.waitForSelector('[data-assistant-error]');
    const broken=await page.$eval('[data-assistant-error]',el=>({text:el.innerText,reply:el.closest('[data-assistant-reply]').innerText}));
    assert.match(broken.reply,/Parziale che non entra nella cronologia\./,'partial text survives the error');
    assert.match(broken.text,/La risposta si è interrotta\./,'the failure reads one human sentence');
    if(width<600){
      // The error must end up in view above the docked composer, not hidden behind it.
      await page.waitForFunction(()=>document.querySelector('[data-assistant-error]').getBoundingClientRect().bottom<=document.querySelector('#assistant-prompt').closest('form').getBoundingClientRect().top+1).catch(()=>{});
      const view=await page.evaluate(()=>{const node=document.querySelector('[data-assistant-error]'),box=node.getBoundingClientRect(),composer=document.querySelector('#assistant-prompt').closest('form').getBoundingClientRect(),scroller=node.closest('[role="log"]').getBoundingClientRect();return{bottom:box.bottom,composerTop:composer.top,scrollerBottom:scroller.bottom};});
      assert.ok(view.bottom<=view.composerTop+1,`${width}: the error stays covered by the composer ${JSON.stringify(view)}`);
      assert.ok(view.bottom<=view.scrollerBottom+1,`${width}: the error sits outside the message viewport ${JSON.stringify(view)}`);
    }
    // 2) A failed turn (question and partial answer) never reaches the history sent to the model.
    respond=fulfill;
    await replace(field,'Terza domanda');await page.keyboard.press('Enter');await complete(2);
    const sent=requests.at(-1).body.messages;
    assert.deepEqual(sent.map(message=>message.role),['user','assistant','user'],'a failed turn contributes nothing to the model history');
    assert.ok(!sent.some(message=>message.content.includes('Parziale che non entra')),'the partial text never enters the model history');
    // 3) Once the conversation moves on, the older failure keeps its message but loses "Riprova":
    // retrying it would silently replace the later turns (edit and "Rigenera" say so explicitly).
    assert.equal(await page.$$eval('[data-assistant-error]',els=>els.length),1,'the older failure stays readable');
    assert.equal(await page.$$eval('[data-assistant-error] button',els=>els.length),0,'only the latest turn offers a retry');
    // 4) reset: the text the server discarded is gone from the answer.
    respond=sse([{type:'delta',text:'Testo vecchio che il server scarta.'},{type:'reset'},{type:'delta',text:answer.text.slice(0,16)},{type:'delta',text:answer.text.slice(16)},{type:'done',response:answer}]);
    await replace(field,'Domanda con reset');await page.keyboard.press('Enter');await complete(3);
    assert.ok(!(await page.$$eval('[data-assistant-reply]',els=>els.map(el=>el.innerText))).at(-1).includes('Testo vecchio'),'reset cleared the discarded text');
    // 5) free_busy waits the suggested interval and retries by itself.
    let busyCalls=0;
    respond=request=>{busyCalls+=1;return busyCalls<=1?request.respond({status:429,contentType:'application/json',headers:{'Retry-After':'1'},body:JSON.stringify({ok:false,kind:'ai_error',code:'free_busy',message:'Una richiesta è già in corso.',retryAfterMs:600})}):fulfill(request);};
    await replace(field,'Domanda in attesa');await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.body.innerText.includes('Attendo la chiusura della richiesta precedente'));
    await complete(4);
    assert.ok(busyCalls>=2,`${width}: free_busy was not retried automatically`);
    // 6) Exhausting the retries ends in the normal error block; a refunded question says it was not counted.
    respond=request=>request.respond({status:429,contentType:'application/json',body:JSON.stringify({ok:false,kind:'ai_error',code:'free_busy',message:'Una richiesta è già in corso.',retryAfterMs:20})});
    await replace(field,'Domanda sempre occupata');await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelectorAll('[data-assistant-error]').length===2);
    assert.match(await page.$$eval('[data-assistant-error]',els=>els.at(-1).innerText),/già in corso/,'an exhausted free_busy falls back to the normal error');
    assert.equal(await page.$$eval('[data-assistant-error] button',els=>els.length),1,'one retry, on the latest failure');
    respond=sse([{type:'error',response:{ok:false,kind:'ai_error',code:'timeout',message:'La risposta ha superato il tempo disponibile.',quotaRefunded:true}}]);
    await page.click('[data-assistant-error] button::-p-text(Riprova)');
    await page.waitForFunction(()=>document.body.innerText.includes('Questa domanda non è stata conteggiata.'));
    // 7) A server-side empty_prompt gets its own single line.
    respond=request=>request.respond({status:400,contentType:'application/json',body:JSON.stringify({ok:false,kind:'ai_error',code:'empty_prompt',message:'Scrivi una domanda prima di inviare.'})});
    await replace(field,'Domanda vuota lato server');await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.body.innerText.includes('Scrivi una domanda prima di inviare.'));
    assert.equal((await page.evaluate(()=>document.body.innerText)).split('Scrivi una domanda prima di inviare.').length-1,1,'the empty_prompt message is not duplicated');
    respond=fulfill;
    assert.ok(await page.$('button[aria-label^="Impostazioni AI:"]'));
    await page.click('button[aria-label^="Impostazioni AI:"]');await page.waitForSelector('dialog[open]');await page.click('button::-p-text(Scollega e rimuovi chiave)');
    await page.waitForSelector('button[aria-label="Usa la tua chiave AI"]');
    await click('Usa la tua chiave AI');await page.waitForSelector('#assistant-api-key');assert.equal(await page.$eval('#assistant-api-key',el=>el.value),'');
    await page.select('#assistant-provider','anthropic');await page.type('#assistant-api-key','test-only-anthropic-key-123');
    await page.click('dialog input[type="checkbox"]');await page.click('button[type="submit"]::-p-text(Usa in questa scheda)');
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await page.waitForSelector('button[aria-label="Usa la tua chiave AI"]');await click('Usa la tua chiave AI');await page.waitForSelector('#assistant-api-key');
    assert.equal(await page.$eval('#assistant-api-key',el=>el.value),'');
    await page.type('#assistant-api-key','test-only-unsaved-key-123');await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await page.waitForFunction(()=>!document.querySelector('dialog[open]'));await page.reload({waitUntil:'networkidle0'});
    await click('Usa la tua chiave AI');await page.waitForSelector('#assistant-api-key');assert.equal(await page.$eval('#assistant-api-key',el=>el.value),'');
    assert.equal(await page.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(value=>value.includes('test-only-'))),false);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Usa la tua chiave AI');
    assert.deepEqual(errors,[]);await page.close();
    console.log(`PASS assistant ${width}px: key consent, markdown lists, site links allow-list, sources, streaming protocol, copy, edit, regenerate, stop, context, docked composer, new chat, disconnect, pagehide, reload`);
  }
} finally {await closeBrowser(browser);}
