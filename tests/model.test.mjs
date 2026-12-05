import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {requestModel,listModels,userMessage} from '../extension/lib/model.js';

test('actual local HTTP round-trip supports auth, images, JSON mode, model discovery',async()=>{
  const requests=[];
  const server=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;requests.push({url:req.url,auth:req.headers.authorization,body:raw?JSON.parse(raw):null});res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url==='/v1/models'?{data:[{id:'local-vision'}]}:{choices:[{message:{content:'{"ok":true}'},finish_reason:'stop'}]}));});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const config={baseUrl:`http://127.0.0.1:${server.address().port}/v1`,model:'local-vision',apiKey:'fake-test-key',jsonMode:true};
    const result=await requestModel(config,[userMessage('Inspect','data:image/jpeg;base64,AAAA')]);assert.equal(result,'{"ok":true}');
    assert.deepEqual(await listModels(config),['local-vision']);
    assert.equal(requests[0].auth,'Bearer fake-test-key');assert.equal(requests[0].url,'/v1/chat/completions');
    assert.equal(requests[0].body.messages[0].content[1].type,'image_url');assert.equal(requests[0].body.response_format.type,'json_object');
    assert.equal('temperature' in requests[0].body,false);assert.equal('max_tokens' in requests[0].body,false);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('does not send Authorization for local models without a key',async()=>{
  await requestModel({baseUrl:'http://localhost:11434',model:'test'},[userMessage('Hi')],{fetchImpl:async(url,opts)=>{assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');return Response.json({choices:[{message:{content:'OK'}}]});}});
});

test('third-party HTTPS full endpoint sends bearer auth and accepts text content arrays',async()=>{
  const config={baseUrl:'https://gateway.example/api/v3/chat/completions',model:'provider/vision-model',apiKey:' test-token '};
  const result=await requestModel(config,[userMessage('Generate Wokwi plan')],{fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://gateway.example/api/v3/chat/completions');
    assert.equal(opts.headers.Authorization,'Bearer test-token');
    const body=JSON.parse(opts.body);assert.equal(body.model,'provider/vision-model');assert.equal(body.response_format,undefined);
    return Response.json({choices:[{message:{content:[{type:'text',text:'{"ok":true}'}]}}]});
  }});assert.equal(result,'{"ok":true}');
});

test('LM Studio model discovery uses its compatible URL and optional authentication',async()=>{
  assert.deepEqual(await listModels({baseUrl:'http://localhost:1234/v1',apiKey:'local-token'},{fetchImpl:async(url,opts)=>{
    assert.equal(url,'http://localhost:1234/v1/models');assert.equal(opts.headers.Authorization,'Bearer local-token');
    return Response.json({data:[{id:'local-model'}]});
  }}),['local-model']);
});
test('HTTP errors never surface server text containing secrets',async()=>{
  await assert.rejects(requestModel({baseUrl:'https://example.com/v1',model:'x'},[],{fetchImpl:async()=>new Response('secret=DO_NOT_LEAK',{status:401})}),e=>e.message.includes('401')&&!e.message.includes('DO_NOT_LEAK'));
});
test('rejects empty and truncated responses',async()=>{
  for(const body of [{choices:[{message:{content:''}}]},{choices:[{message:{content:'{"ok":'},finish_reason:'length'}]}])await assert.rejects(requestModel({baseUrl:'http://localhost:11434',model:'x'},[],{fetchImpl:async()=>Response.json(body)}));
});
test('abort cancels outstanding model request',async()=>{
  const controller=new AbortController();
  const promise=requestModel({baseUrl:'http://localhost:11434',model:'x'},[],{signal:controller.signal,fetchImpl:async(url,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))))});
  controller.abort();await assert.rejects(promise,/Stopped/);
});
test('network errors show actionable local endpoint guidance',async()=>{
  await assert.rejects(requestModel({baseUrl:'http://localhost:11434',model:'x'},[],{fetchImpl:async()=>{throw new TypeError('fetch failed');}}),/local network/);
});
