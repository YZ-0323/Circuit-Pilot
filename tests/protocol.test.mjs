import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEndpoint,isEditorUrl,parseObject,validatePlan,validateAction,validateDecision,repeatedAction} from '../extension/lib/protocol.js';
import {searchKnowledge} from '../extension/lib/knowledge.js';

test('normalizes base and full Chat Completions URLs without doubling /v1',()=>{
  for(const url of ['http://localhost:11434','http://localhost:11434/','http://localhost:11434/v1/','http://localhost:11434/v1/chat/completions'])
    assert.equal(normalizeEndpoint(url).chat,'http://localhost:11434/v1/chat/completions');
  assert.equal(normalizeEndpoint('https://example.com/api/v2/chat/completions').base,'https://example.com/api/v2');
  assert.equal(normalizeEndpoint('http://127.0.0.1:1234/v1').origin,'http://127.0.0.1:1234/*');
});
test('rejects credentials, queries, non-HTTP schemes and remote cleartext endpoints',()=>{
  for(const url of ['javascript:alert(1)','file:///tmp/test','https://user:key@example.com/v1','https://example.com/v1?key=x','https://example.com/v1#x','http://remote.example/v1','http://10.evil.test/v1','http://172.20.evil.test/v1','http://192.168.evil.test/v1'])assert.throws(()=>normalizeEndpoint(url));
  assert.doesNotThrow(()=>normalizeEndpoint('http://192.168.1.10:1234/v1'));
});
test('accepts only actual Tinkercad circuit editor route',()=>{
  assert.ok(isEditorUrl('https://www.tinkercad.com/things/abc-my-circuit/editel?returnTo=x'));
  for(const url of ['https://evil.tinkercad.com/things/x/editel','https://tinkercad.com.evil.test/things/x/editel','https://www.tinkercad.com/things/x/edit','https://www.tinkercad.com/login','http://www.tinkercad.com/things/x/editel'])assert.equal(isEditorUrl(url),false);
});
test('parses pure and fenced JSON, rejecting prose and non-objects',()=>{
  assert.deepEqual(parseObject('```json\n{"ok":true}\n```'),{ok:true});
  for(const s of ['Here is {"ok":true}','[1]','null','{x:1}',''])assert.throws(()=>parseObject(s));
});
const sample=()=>({title:'LED',summary:'A series circuit',parts:[{id:'R1',name:'Resistor'},{id:'L1',name:'LED'}],wires:[{from:{part:'R1',pin:'1'},to:{part:'L1',pin:'A'}}],steps:['Connect'],checks:['Check current'],code:''});
test('validates plan references and rejects missing, duplicate and self-connected pins',()=>{
  assert.equal(validatePlan(sample()).parts.length,2);
  const missing=sample();missing.wires[0].to.part='MISSING';assert.throws(()=>validatePlan(missing));
  const duplicate=sample();duplicate.parts[1].id='R1';assert.throws(()=>validatePlan(duplicate));
  const self=sample();self.wires[0].to={...self.wires[0].from};assert.throws(()=>validatePlan(self));
  const checks=sample();checks.checks=[];assert.throws(()=>validatePlan(checks));
});
test('action allowlist rejects code, navigation and invalid coordinates',()=>{
  for(const action of [{type:'eval',code:'alert(1)'},{type:'navigate',url:'https://example.com'},{type:'click',x:2,y:.5},{type:'drag',from:{x:.5,y:.5},to:{x:NaN,y:1}},{type:'key',key:'Control+L'},{type:'wait',ms:30000},{type:'type',text:''}])assert.throws(()=>validateAction(action));
  assert.doesNotThrow(()=>validateAction({type:'drag',from:{x:0,y:0},to:{x:1,y:1}}));
  assert.doesNotThrow(()=>validateAction({type:'type',text:'void setup() {}'}));
});
test('completion needs evidence and repeat detector limits loops',()=>{
  assert.throws(()=>validateDecision({status:'done',note:'finished'}));
  assert.doesNotThrow(()=>validateDecision({status:'done',note:'finished',evidence:['Visible LED on']}));
  const action={type:'click',x:.5,y:.5};
  assert.ok(repeatedAction([{action},{action},{action}],action));
  assert.equal(repeatedAction([{action},{action}],action),false);
});
test('English and Chinese component lookup find the correct static reference',()=>{
  assert.equal(searchKnowledge('potentiometer')[0].id,'pot');
  assert.equal(searchKnowledge('motor')[0].id,'motor');
  assert.equal(searchKnowledge('电位器')[0].id,'pot');
  assert.equal(searchKnowledge('电机')[0].id,'motor');
  assert.ok(searchKnowledge('').length>=5);
  assert.equal(searchKnowledge('no_such_part_9981').length,0);
});
