import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const {readProviderStream}=await import('../src/lib/assistant/provider-stream.ts');
const {readChatStream}=await import('../src/lib/assistant/chat-stream.ts');
const {completeProviderText}=await import('../src/lib/assistant/provider-client.ts');
const connection={provider:'openrouter',model:'openai/gpt-5.6-luna',apiKey:'test-only-stream-key-123'};
const frame=value=>`data: ${typeof value==='string'?value:JSON.stringify(value)}\r\n\r\n`;
function response(text, size=7) {
  const bytes=new TextEncoder().encode(text);
  let offset=0;
  return new Response(new ReadableStream({pull(controller){if(offset>=bytes.length){controller.close();return;}controller.enqueue(bytes.slice(offset,offset+size));offset+=size;}}),{headers:{'content-type':'text/event-stream'}});
}
const signal=()=>new AbortController().signal;
const router=delta=>({choices:[{delta:{content:delta},finish_reason:null}]});
const stop=()=>({choices:[{delta:{},finish_reason:'stop'}]});

test('provider streaming delivers real partial text across UTF-8 chunks and ignores heartbeat/usage frames',async()=>{
  const deltas=[];
  const body=': heartbeat\r\n\r\n'+frame(router('Il totale è '))+frame(router('1.234 €'))+frame(stop())+frame({...stop(),usage:{prompt_tokens:20}})+frame('[DONE]');
  const result=await readProviderStream(response(body,1),connection,signal(),chunk=>deltas.push(chunk));
  assert.equal(result,'Il totale è 1.234 €');assert.deepEqual(deltas,['Il totale è ','1.234 €']);
});

test('provider streaming redacts credentials split over multiple chunks',async()=>{
  const deltas=[];
  const body=frame(router('Test '+connection.apiKey.slice(0,12)))+frame(router(connection.apiKey.slice(12)))+frame(router(' fine'))+frame(stop())+frame('[DONE]');
  const result=await readProviderStream(response(body),connection,signal(),delta=>deltas.push(delta));
  assert.equal(result,'Test [chiave rimossa] fine');
  assert.equal(deltas.join(''),result);assert.ok(!deltas.join('').includes(connection.apiKey.slice(0,12)));
});

for(const body of [frame(router('Parziale')),frame({error:{message:'private provider details'}}),frame({choices:[{delta:{content:'Parziale'},finish_reason:'length'}]})+frame('[DONE]'),frame(router('x'.repeat(8001))),frame(router('Parziale'))+frame('[DONE]')]) {
  test('provider streaming fails closed on truncated, oversized or failed generation',async()=>{
    await assert.rejects(readProviderStream(response(body),connection,signal(),()=>{}),error=>!error.message.includes('private provider'));
  });
}

for(const provider of ['openai','anthropic']) {
  test(`${provider} streaming recognizes text and terminal events`,async()=>{
    const body=provider==='openai'
      ? frame({type:'response.output_text.delta',delta:'Ciao'})+frame({type:'response.completed',response:{status:'completed'}})
      : frame({type:'content_block_delta',delta:{type:'text_delta',text:'Ciao'}})+frame({type:'message_delta',delta:{stop_reason:'end_turn'}})+frame({type:'message_stop'});
    const chunks=[];
    assert.equal(await completeProviderText({...connection,provider},'System',[{role:'user',content:'Ciao'}],{signal:signal(),onDelta:delta=>chunks.push(delta),fetcher:async(url,init)=>{
      assert.equal(JSON.parse(init.body).stream,true);return response(body);
    }}),'Ciao');
    assert.deepEqual(chunks,['Ciao']);
  });
}

test('stream abort cancels its reader and does not accept partial data as completion',async()=>{
  const controller=new AbortController();let cancelled=false;
  const source=new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode(frame(router('Parziale'))));},cancel(){cancelled=true;}}),{headers:{'content-type':'text/event-stream'}});
  const pending=readProviderStream(source,connection,controller.signal,()=>controller.abort());
  await assert.rejects(pending);assert.equal(cancelled,true);
});

const answer={ok:true,kind:'ai_answer',provider:'openrouter',model:connection.model,text:'Totale',evidence:[]};
const appFrame=event=>`data: ${JSON.stringify(event)}\n\n`;
test('browser protocol exposes partial text before accepting the final answer',async()=>{
  const updates=[];
  const value=await readChatStream(response(appFrame({type:'delta',text:'To'})+appFrame({type:'delta',text:'tale'})+appFrame({type:'done',response:answer})),signal(),text=>updates.push(text));
  assert.deepEqual(updates,['To','Totale']);assert.deepEqual(value,answer);
});

test('browser protocol rejects interrupted or forged stream events',async()=>{
  for(const events of [[{type:'delta',text:'Incomplete'}],[{type:'done',response:{...answer,evidence:[{dataset:'x',title:'x',sources:[{name:'x',url:'javascript:alert(1)'}]}]}}],[{type:'done',response:answer},{type:'delta',text:'Late'}],[{type:'done',response:answer},{type:'reset'}]]) {
    await assert.rejects(readChatStream(response(events.map(appFrame).join('')),signal(),()=>{}));
  }
});

test('browser protocol clears the partial text on reset and rebuilds it cumulatively',async()=>{
  const updates=[];
  const value=await readChatStream(response(appFrame({type:'delta',text:'Vecchio '})+appFrame({type:'delta',text:'testo'})+appFrame({type:'reset'})+appFrame({type:'delta',text:'Nuova '})+appFrame({type:'delta',text:'risposta'})+appFrame({type:'done',response:answer})),signal(),text=>updates.push(text));
  assert.deepEqual(updates,['Vecchio ','Vecchio testo','','Nuova ','Nuova risposta']);
  assert.deepEqual(value,answer);
});

test('browser protocol delivers the partial text and then the failure without discarding the text',async()=>{
  const updates=[];
  const failure={ok:false,kind:'ai_error',code:'interrupted',message:'La risposta si è interrotta.'};
  const value=await readChatStream(response(appFrame({type:'delta',text:'Metà '})+appFrame({type:'delta',text:'risposta'})+appFrame({type:'error',response:failure})),signal(),text=>updates.push(text));
  assert.deepEqual(updates,['Metà ','Metà risposta']);
  assert.deepEqual(value,failure);
});

test('client failure copy is specific per code and reads optional refund and retry fields defensively',async()=>{
  const {failureMessage,failureQuotaRefunded,failureRetryAfterMs}=await import('../src/components/assistant-error.ts');
  const failure=extra=>({ok:false,kind:'ai_error',code:'timeout',message:'gomma',...extra});
  assert.match(failureMessage(failure({code:'timeout'})),/tempo/);
  assert.match(failureMessage(failure({code:'provider'})),/raggiungere|servizio/);
  assert.match(failureMessage(failure({code:'interrupted'})),/interrotta/);
  assert.match(failureMessage(failure({code:'free_busy'})),/richiesta in corso/);
  assert.match(failureMessage(failure({code:'free_limit'})),/domande gratuite/);
  assert.match(failureMessage(failure({code:'empty_prompt'})),/Scrivi una domanda/);
  assert.match(failureMessage(failure({code:'data_unavailable'})),/raggiungere il servizio/);
  assert.equal(failureMessage({ok:false,kind:'ai_error',code:'authentication',message:'Chiave non valida.'}),'Chiave non valida.','unknown codes keep the server message');
  assert.equal(failureQuotaRefunded(failure({quotaRefunded:true})),true);
  assert.equal(failureQuotaRefunded(failure({})),false);
  assert.equal(failureRetryAfterMs(failure({code:'free_busy',retryAfterMs:1500}),null),1500);
  assert.equal(failureRetryAfterMs(failure({code:'free_busy'}),'2'),2000);
  assert.equal(failureRetryAfterMs(failure({code:'free_busy'}),null),null,'no structured field and no header means no auto-retry');
  assert.equal(failureRetryAfterMs(failure({code:'free_busy',retryAfterMs:99_999}),null),null,'an out-of-contract delay is ignored');
});

test('Regolo streams Unicode content, hides reasoning and credentials, and requires terminal completion',async()=>{
 const regolo={...connection,provider:'regolo',model:'glm5.2'},chunks=[];
 const body=frame({choices:[{delta:{reasoning_content:'private reasoning'},finish_reason:null}]})+frame(router('Il totale è 1.234 €. '+connection.apiKey.slice(0,10)))+frame(router(connection.apiKey.slice(10)))+frame(stop())+frame('[DONE]');
 const result=await completeProviderText(regolo,'System',[{role:'user',content:'Totale?'}],{signal:signal(),onDelta:text=>chunks.push(text),fetcher:async(url,init)=>{
  assert.equal(url,'https://api.regolo.ai/v1/chat/completions');const payload=JSON.parse(init.body);assert.equal(payload.stream,true);assert.equal(payload.reasoning_effort,'none');assert.equal(payload.provider,undefined);return response(body,1);
 }});
 assert.equal(result,'Il totale è 1.234 €. [chiave rimossa]');assert.equal(chunks.join(''),result);assert.ok(!chunks.join('').includes('private reasoning'));
 for(const incomplete of [frame(router('Incomplete')),frame(router('Incomplete'))+frame('[DONE]'),frame(router('Incomplete'))+frame({choices:[{delta:{},finish_reason:'length'}]})+frame('[DONE]')])await assert.rejects(readProviderStream(response(incomplete),regolo,signal(),()=>{}));
});
