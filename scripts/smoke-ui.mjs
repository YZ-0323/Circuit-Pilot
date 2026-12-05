// Optional real-browser integration check. No runtime dependencies are added to the extension.
// node scripts/smoke-ui.mjs <path-to-playwright/index.mjs> <path-to-chrome-or-edge>
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {ledPlan} from '../tests/fixtures/plans.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'outputs','ui');await mkdir(output,{recursive:true});
const {chromium}=await import(process.argv[2]?pathToFileURL(path.resolve(process.argv[2])).href:'playwright');
const requests=[];let invalidNext=false;
const server=http.createServer(async(req,res)=>{
  try {
    if(req.url==='/v1/models'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'fixture-model'}]}));return;}
    if(req.url==='/v1/chat/completions'){
      let raw='';for await(const chunk of req)raw+=chunk;
      const body=JSON.parse(raw);requests.push(body);const user=body.messages.at(-1).content;
      let context;try{context=JSON.parse(typeof user==='string'?user:user[0].text);}catch{}
      let result={ok:true};
      if(context?.task && !context.plan){result=ledPlan(context.platform);if(invalidNext){delete result.parts[0].wokwi;invalidNext=false;}}
      else if(context?.plan)result={status:'done',note:'fixture completion',evidence:['fixture evidence']};
      else if(context?.question)result={answer:'通过限流电阻连接 LED。',steps:['连接 D13 与电阻。'],checks:['核对电阻阻值。']};
      else if(context?.viewport)result={summary:'fixture inspection',components:['Uno'],connections:[],issues:[],uncertain:[],next:[]};
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)},finish_reason:'stop'}]}));return;
    }
    const relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'');
    if(!/^(?:panel\.(?:html|js|css)|lib\/[a-z]+\.js)$/.test(relative)){res.writeHead(404);res.end();return;}
    const type=relative.endsWith('.js')?'text/javascript':relative.endsWith('.css')?'text/css':'text/html';
    res.setHeader('Content-Type',type+'; charset=utf-8');res.end(await readFile(path.join(root,'extension',relative)));
  }catch(e){res.writeHead(500);res.end(e.message);}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.argv[3]?{executablePath:process.argv[3]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:900},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({origin})=>{
    const event={addListener(){}};
    const state={settings:{baseUrl:origin+'/v1',model:'fixture-model',vision:true,rememberKey:false,jsonMode:false,timeout:180},targetPlatform:'wokwi'};
    const temporary={sessionKey:''};
    window.fixture={state,temporary,tabUrl:'https://wokwi.com/projects/123456',messages:[],allowed:true};
    const storage=data=>({get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).filter(k=>k in data).map(k=>[k,data[k]])),set:async values=>Object.assign(data,values),remove:async key=>{delete data[key];}});
    window.chrome={
      storage:{local:storage(state),session:storage(temporary)},permissions:{request:async()=>fixture.allowed,contains:async()=>fixture.allowed},
      tabs:{query:async()=>[{id:7,url:fixture.tabUrl}],onActivated:event,onUpdated:event},
      runtime:{connect:()=>({disconnect(){}}),onMessage:event,sendMessage:async message=>{
        fixture.messages.push(message);
        const info={url:fixture.tabUrl,viewport:{width:1000,height:700},visibleText:'fixture'};
        return {ok:true,data:message.type==='BEGIN'?{id:'session',url:fixture.tabUrl}:message.type==='OBSERVE'?{observationId:'obs',info,image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII='}:{stopped:true}};
      }},
    };
  },{origin});
  const waitIdle=()=>page.waitForFunction(()=>!document.getElementById('makePlan').disabled);
  const generate=async()=>{await page.locator('#makePlan').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('方案已生成'));await waitIdle();};
  const download=async(id,name)=>{const pending=page.waitForEvent('download');await page.locator('#'+id).click();const file=await pending;assert.equal(file.suggestedFilename(),name);await file.saveAs(path.join(output,name));};
  await page.goto(origin+'/panel.html');await page.waitForFunction(()=>document.getElementById('modelBadge').textContent==='fixture-model');
  assert.equal(await page.locator('#settings').isVisible(),false);
  await page.screenshot({path:path.join(output,'workspace.png'),fullPage:true});
  await page.locator('[data-view=settings]').click();
  assert.equal(await page.locator('#workspace').isVisible(),false);
  await page.locator('#model').fill('draft-model');await page.locator('#testModel').click();await waitIdle();
  assert.equal(await page.evaluate(()=>fixture.state.settings.model),'fixture-model');
  assert.equal(await page.locator('#modelBadge').textContent(),'fixture-model');
  await page.screenshot({path:path.join(output,'settings.png'),fullPage:true});
  await page.locator('[data-view=workspace]').click();await page.locator('[data-example=led]').click();await generate();
  assert.equal(requests.at(-1).model,'fixture-model');
  await page.locator('.downloads summary').click();
  await download('exportDiagram','diagram.json');await download('exportCode','sketch.ino');await download('exportBundle','circuit-pilot-wokwi.zip');await download('exportWiringSvg','wiring.svg');
  const drawing=await browser.newPage({viewport:{width:960,height:560}});
  const svgData=await readFile(path.join(output,'wiring.svg'));
  await drawing.setContent('<html><body style="margin:0"><img width="960" src="data:image/svg+xml;base64,'+svgData.toString('base64')+'"></body></html>');
  await drawing.waitForFunction(()=>document.querySelector('img').naturalWidth===960);
  await drawing.screenshot({path:path.join(output,'wiring-detail.png'),fullPage:true});await drawing.close();
  assert.equal(JSON.parse(await readFile(path.join(output,'diagram.json'),'utf8')).connections[0][0],'U1:13');
  assert.equal(await page.locator('#planOutput table').first().locator('tbody tr').count(),3);
  await page.screenshot({path:path.join(output,'wokwi-plan.png'),fullPage:true});
  await page.locator('#platform').selectOption('tinkercad');assert.equal(await page.locator('#planCard').isVisible(),false);
  await generate();assert.equal(await page.locator('#exportDiagram').isVisible(),false);
  await download('exportBundle','circuit-pilot-tinkercad.zip');
  // A Tinkercad plan must never execute against the active Wokwi project.
  await page.locator('#controls summary').click();await page.locator('#singleStep').click();await waitIdle();
  assert.match(await page.locator('#status').textContent(),/对应编辑器/);
  assert.equal(await page.evaluate(()=>fixture.messages.filter(m=>m.type==='BEGIN').length),0);
  await page.locator('#platform').selectOption('wokwi');invalidNext=true;await page.locator('#makePlan').click();await waitIdle();
  assert.match(await page.locator('#status').textContent(),/缺少有效/);assert.equal(await page.locator('#planCard').isVisible(),false);
  await generate();await page.locator('#controls summary').click();await page.locator('#singleStep').click();await waitIdle();
  assert.match(await page.locator('#status').textContent(),/模型报告完成/);
  await page.locator('[data-tab=inspect]').click();await page.locator('#analyze').click();await waitIdle();assert.match(await page.locator('#analysisOutput').textContent(),/fixture inspection/);
  await page.locator('[data-tab=wiring]').click();await page.locator('#question').fill('如何连接 LED？');await page.locator('#ask').click();await waitIdle();assert.match(await page.locator('#answerOutput').textContent(),/限流电阻/);
  await page.locator('[data-view=settings]').click();await page.locator('#saveSettings').click();await waitIdle();assert.equal(await page.evaluate(()=>fixture.state.settings.model),'draft-model');
  // Test persistence, key removal, and text-only planning without a simulator tab.
  await page.locator('#apiKey').fill('fixture-key');await page.locator('.advanced summary').click();await page.locator('#rememberKey').check();await page.locator('#saveSettings').click();await waitIdle();
  assert.equal(await page.evaluate(()=>fixture.state.savedKey),'fixture-key');
  await page.locator('#rememberKey').uncheck();await page.locator('#vision').uncheck();await page.locator('#saveSettings').click();await waitIdle();
  assert.equal(await page.evaluate(()=>fixture.state.savedKey),undefined);
  await page.evaluate(()=>{fixture.tabUrl='https://example.com/';});
  await page.locator('[data-view=workspace]').click();await page.locator('[data-tab=build]').click();await generate();
  assert.equal(requests.at(-1).model,'draft-model');assert.equal(typeof requests.at(-1).messages.at(-1).content,'string');
  await page.locator('#includeCurrent').check();await page.locator('#makePlan').click();await waitIdle();assert.match(await page.locator('#status').textContent(),/图片能力/);
  for(const width of [300,390,600]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal page overflow at '+width);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: browser layout, settings isolation, explicit save, key storage, both platform exports, invalid mappings, platform guards, inspection, Q&A, and text-only planning.');
  console.log('Screenshots and downloads: '+output);
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
