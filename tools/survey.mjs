// Usage: node survey.mjs <baseUrl> <outDir> [theme=light] [routes comma list]
import { mkdirSync } from 'node:fs';
import { launchBrowser } from '/Users/francescogiannicola/Documents/ChatGPT/dvns-ui-unificazione/scripts/browser/harness.mjs';
const [base,out,theme='light',list]=process.argv.slice(2);
const routes=(list||'/,/spese,/entrate,/comuni,/territori,/regioni,/parlamento,/governi,/appalti,/debito,/busta-paga,/studi,/studi/patrimoniale,/dati,/fonti,/confronti,/controlli,/metodologia,/mcp,/pnrr,/istruzione,/politici,/economia,/cerca?q=scuola').split(',');
mkdirSync(out,{recursive:true});
const browser=await launchBrowser();
const results=[];
for(const [vw,vh,label] of [[1280,900,'desktop'],[390,844,'mobile']]){
  for(const route of routes){
    const page=await browser.newPage();
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'reduce'}]);
    await page.setViewport({width:vw,height:vh,deviceScaleFactor:label==='mobile'?2:1,hasTouch:label==='mobile',isMobile:label==='mobile'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto(new URL(route,base).href,{waitUntil:'networkidle0',timeout:60000});
      await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
      await new Promise(r=>setTimeout(r,1200));
      const h=await page.evaluate(()=>document.documentElement.scrollHeight);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      const name=(route==='/'?'home':route.replace(/^\//,'').replace(/[\/?=&]/g,'_'));
      await page.screenshot({path:`${out}/${theme}-${label}-${name}.png`,clip:{x:0,y:0,width:vw,height:Math.min(h,label==='mobile'?2400:2600)}});
      results.push({route,label,height:h,overflow,errors:errors.length});
    }catch(e){results.push({route,label,error:e.message.slice(0,80)});}
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify(results.filter(r=>r.error||r.overflow>1||r.errors)));
