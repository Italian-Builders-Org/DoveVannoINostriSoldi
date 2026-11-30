// Screenshot the end of a page (last 1500px) to review the section ending block.
import { mkdirSync } from 'node:fs';
import { launchBrowser } from '/Users/francescogiannicola/Documents/ChatGPT/dvns-ui-unificazione/scripts/browser/harness.mjs';
const [base,out,routes='/debito,/spese,/territori,/studi']=process.argv.slice(2);mkdirSync(out,{recursive:true});
const b=await launchBrowser();
for(const theme of ['light','dark'])for(const [w,h,l] of [[1280,900,'desktop'],[390,844,'mobile']])for(const r of routes.split(',')){
 const p=await b.newPage();await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'reduce'}]);
 await p.setViewport({width:w,height:h,deviceScaleFactor:l==='mobile'?2:1,hasTouch:l==='mobile',isMobile:l==='mobile'});
 await p.goto(new URL(r,base).href,{waitUntil:'networkidle0'});await p.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
 const top=await p.evaluate(()=>{const n=document.querySelector('[data-section-continue]');return n?Math.max(0,n.getBoundingClientRect().top+scrollY-300):document.documentElement.scrollHeight-1500;});
 const H=await p.evaluate(()=>document.documentElement.scrollHeight);
 await p.screenshot({path:`${out}/${theme}-${l}-end-${r.replace(/\W+/g,'_').replace(/^_/,'')}.png`,clip:{x:0,y:top,width:w,height:Math.min(1500,H-top)}});await p.close();}
await b.close();
