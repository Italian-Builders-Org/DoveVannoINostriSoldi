// node sheet.mjs <dir> <prefix> <outPrefix> <cols> <tileW> <cropH> <perSheet>
import { readdirSync, writeFileSync } from 'node:fs';
import { launchBrowser } from '/Users/francescogiannicola/Documents/ChatGPT/dvns-ui-unificazione/scripts/browser/harness.mjs';
const [dir,prefix,outPrefix,cols='2',tileW='640',cropH='900',per='8',srcW='1280']=process.argv.slice(2);
const files=readdirSync(dir).filter(f=>f.startsWith(prefix)&&f.endsWith('.png')).sort();
const b=await launchBrowser();const p=await b.newPage();
const scale=Number(tileW)/Number(srcW);
for(let i=0;i<files.length;i+=Number(per)){
  const chunk=files.slice(i,i+Number(per));
  const html=`<body style="margin:0;background:#888;font:600 13px system-ui"><div style="display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:6px;padding:6px">${chunk.map(f=>`<div><div style="background:#000;color:#fff;padding:2px 6px">${f.replace(prefix,'').replace('.png','')}</div><div style="width:${tileW}px;height:${Number(cropH)*scale}px;overflow:hidden;background:#fff"><img src="file://${dir}/${f}" style="width:${tileW}px;display:block"></div></div>`).join('')}</div></body>`;
  writeFileSync(`${dir}/_sheet.html`,html);
  await p.setViewport({width:Number(cols)*(Number(tileW)+6)+6,height:400});
  await p.goto(`file://${dir}/_sheet.html`,{waitUntil:'load'});
  await p.screenshot({path:`${outPrefix}-${String(i/Number(per)+1).padStart(2,'0')}.png`,fullPage:true});
}
await b.close();
