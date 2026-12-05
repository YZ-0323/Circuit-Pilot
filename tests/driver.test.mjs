import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriver} from '../extension/lib/driver.js';

function fixture(options={}){
  const tab={id:7,windowId:1,active:true,url:'https://www.tinkercad.com/things/test/editel'};
  const view={width:1000,height:700,dpr:2,scrollX:0,scrollY:0},calls=[];
  let focused=true,editable=true;
  const api={tabs:{get:async()=>({...tab})},windows:{get:async()=>({focused})},scripting:{executeScript:async()=>[{result:{url:tab.url,viewport:{...view},focus:{editable},elements:[],visibleText:'fixture'}}]},debugger:{attach:async()=>calls.push({method:'attach'}),detach:async()=>calls.push({method:'detach'}),sendCommand:async(target,method,params)=>{calls.push({target,method,params});return method==='Page.captureScreenshot'?{data:'fixture-base64'}:{};}}};
  const driver=createDriver(api,{delay:async()=>{},...options});
  return {driver,tab,view,calls,setFocused:v=>focused=v,setEditable:v=>editable=v};
}
async function ready(f){const s=await f.driver.begin(7);const o=await f.driver.observe(s.id);return {s,o};}
test('driver captures current viewport and transforms normalized coordinates using CSS pixels',async()=>{
  const f=fixture(),{s,o}=await ready(f);assert.match(o.image,/^data:image\/jpeg;base64,/);
  await f.driver.act(s.id,o.observationId,{type:'click',x:.25,y:.5});
  const press=f.calls.find(c=>c.params?.type==='mousePressed');assert.equal(press.params.x,250);assert.equal(press.params.y,350);
  assert.equal(f.calls.find(c=>c.method==='Page.captureScreenshot').params.captureBeyondViewport,false);
});

test('Wokwi uses the same observation and input guards and stops after navigation',async()=>{
  const f=fixture();f.tab.url='https://wokwi.com/projects/123456';const {s,o}=await ready(f);
  await f.driver.act(s.id,o.observationId,{type:'click',x:.25,y:.5});
  assert.equal(f.calls.find(c=>c.params?.type==='mousePressed').params.x,250);
  const next=await f.driver.observe(s.id);f.tab.url='https://wokwi.com/login';
  await assert.rejects(f.driver.act(s.id,next.observationId,{type:'click',x:.5,y:.5}),/changed/);
});
test('each observation can authorize only one action',async()=>{
  const f=fixture(),{s,o}=await ready(f);await f.driver.act(s.id,o.observationId,{type:'click',x:0,y:0});
  await assert.rejects(f.driver.act(s.id,o.observationId,{type:'click',x:0,y:0}),/expired/);
});
test('rejects snapshot after resize or scroll before any mouse press',async()=>{
  for(const key of ['width','scrollY']){const f=fixture(),{s,o}=await ready(f);f.view[key]+=10;await assert.rejects(f.driver.act(s.id,o.observationId,{type:'click',x:.5,y:.5}),/layout/);assert.equal(f.calls.some(c=>c.params?.type==='mousePressed'),false);}
});
test('navigation, tab switch, and loss of window focus stop input',async()=>{
  for(const change of [f=>f.tab.url='https://www.tinkercad.com/login',f=>f.tab.active=false,f=>f.setFocused(false)]){const f=fixture(),{s,o}=await ready(f);change(f);await assert.rejects(f.driver.act(s.id,o.observationId,{type:'click',x:.5,y:.5}),/changed/);assert.equal(f.calls.some(c=>c.params?.type==='mousePressed'),false);}
});
test('type is allowed only inside an editable nonsensitive field',async()=>{
  const f=fixture(),{s,o}=await ready(f);f.setEditable(false);await assert.rejects(f.driver.act(s.id,o.observationId,{type:'type',text:'hello'}),/text field/);assert.equal(f.calls.some(c=>c.method==='Input.insertText'),false);
  f.setEditable(true);const next=await f.driver.observe(s.id);await f.driver.act(s.id,next.observationId,{type:'type',text:'void setup() {}'});assert.equal(f.calls.at(-1).method,'Input.insertText');
});
test('drag emits ordered trusted input with held mouse button and final release',async()=>{
  const f=fixture(),{s,o}=await ready(f);await f.driver.act(s.id,o.observationId,{type:'drag',from:{x:.9,y:.2},to:{x:.4,y:.6}});
  const input=f.calls.filter(c=>c.method==='Input.dispatchMouseEvent');assert.equal(input[1].params.type,'mousePressed');assert.equal(input.at(-1).params.type,'mouseReleased');assert.equal(input.at(-1).params.x,400);assert.equal(input.at(-1).params.y,420);assert.equal(input.filter(c=>c.params.type==='mouseMoved'&&c.params.buttons===1).length,18);
});
test('stop during drag releases the mouse and prevents remaining input',async()=>{
  let f,paused=false;
  f=fixture({delay:async()=>{if(!paused){paused=true;await f.driver.stop();}}});const {s,o}=await ready(f);
  await assert.rejects(f.driver.act(s.id,o.observationId,{type:'drag',from:{x:.1,y:.1},to:{x:.9,y:.9}}),/stopped/);
  assert.equal(f.calls.filter(c=>c.params?.type==='mousePressed').length,1);assert.ok(f.calls.some(c=>c.params?.type==='mouseReleased'));assert.equal(f.driver.current,null);
});
test('keyboard chord includes modifier down/up and printable rotation key',async()=>{
  const f=fixture(),{s,o}=await ready(f);await f.driver.act(s.id,o.observationId,{type:'key',key:'Control+A'});
  const keys=f.calls.filter(c=>c.method==='Input.dispatchKeyEvent');assert.deepEqual(keys.map(c=>[c.params.type,c.params.key]),[['rawKeyDown','Control'],['rawKeyDown','a'],['keyUp','a'],['keyUp','Control']]);assert.equal(keys[1].params.modifiers,2);
  const next=await f.driver.observe(s.id);await f.driver.act(s.id,next.observationId,{type:'key',key:'r'});assert.equal(f.calls.at(-2).params.text,'r');
});
test('invalid session, expired observation and debugger detach reject further input',async()=>{
  let now=0;const f=fixture({now:()=>now}),{s,o}=await ready(f);now=300001;await assert.rejects(f.driver.act(s.id,o.observationId,{type:'click',x:0,y:0}),/expired/);
  f.driver.detached(7);await assert.rejects(f.driver.observe(s.id),/stopped/);
});
test('rejects unsupported pages before attaching debugger',async()=>{
  const f=fixture();f.tab.url='https://www.tinkercad.com/';await assert.rejects(f.driver.begin(7),/editor page/);assert.equal(f.calls.length,0);
});
