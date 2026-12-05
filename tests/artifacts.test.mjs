import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWokwiDiagram,artifactFiles,wiringSvg,partsCsv,wiringCsv,zipFiles,diagramWarnings} from '../extension/lib/artifacts.js';
import {validatePlan,editorPlatform} from '../extension/lib/protocol.js';
import {ledPlan} from './fixtures/plans.mjs';

test('Wokwi exports preserve all components, pin endpoints, values and wire routes',()=>{
  const p=ledPlan(),d=buildWokwiDiagram(p);
  assert.deepEqual({version:d.version,editor:d.editor},{version:1,editor:'wokwi'});
  assert.equal(d.parts.length,3);assert.equal(d.parts[1].attrs.value,'330');assert.equal(d.parts[1].rotate,90);
  assert.deepEqual(d.connections,[['U1:13','R1:1','blue',['v-20','h100']],['R1:2','L1:A','blue',[]],['L1:C','U1:GND.1','black',[]]]);
  assert.deepEqual(diagramWarnings(p),[]);
});
test('both platforms export the same shared artifacts; Wokwi additionally exports diagram',()=>{
  for(const platform of ['tinkercad','wokwi']){
    const p=ledPlan(platform),files=artifactFiles(p,'my task');
    assert.deepEqual(files.map(f=>f.name),['circuit-plan.json','wiring.svg','parts.csv','wiring.csv','instructions.md','sketch.ino',...(platform==='wokwi'?['diagram.json']:[])]);
    assert.equal(files.find(f=>f.name==='sketch.ino').content,p.code);
    assert.equal(JSON.parse(files[0].content).task,'my task');
    for(const [i,w]of p.wires.entries()){
      assert.ok(files[1].content.includes('id="W'+(i+1)+'"'));
      assert.ok(files[1].content.includes(w.from.pin));assert.ok(files[1].content.includes(w.to.pin));
      assert.ok(files[3].content.includes('"'+w.from.part+'","'+w.from.pin+'","'+w.to.part+'","'+w.to.pin+'"'));
    }
  }
});
test('Wokwi rejects incomplete, contradictory or invalid mappings before any export',()=>{
  const mutations=[p=>delete p.parts[0].wokwi,p=>p.parts[0].wokwi.type='invented',p=>p.parts[1].wokwi.attrs.value=330,p=>p.parts[0].wokwi.top=Infinity,p=>delete p.wires[0].from.wokwiPin,p=>p.wires[0].from.wokwiPin='D13',p=>p.wires[1].to.wokwiPin='missing',p=>p.wires[0].route=['bad'],p=>p.wires[0].route=['*','*'],p=>p.wires.push({...p.wires[0]}),p=>p.wires[0].to={part:'U1',pin:'alias',wokwiPin:'13'}];
  for(const mutate of mutations){const p=ledPlan();mutate(p);assert.throws(()=>artifactFiles(p));}
  assert.throws(()=>buildWokwiDiagram(ledPlan('tinkercad')),/Wokwi/);
});
test('generic model data is bounded and cannot become markup or CSV formulas',()=>{
  const p=ledPlan();p.title='<script>alert(1)</script>';p.parts[1].name='=HYPERLINK("https://invalid")';p.wires[0].note='<img src=x onerror=alert(1)> & "';
  const svg=wiringSvg(p);assert.ok(!svg.includes('<script>'));assert.ok(!svg.includes('<img'));assert.ok(svg.includes('&lt;img'));assert.ok(svg.includes('&amp;'));
  assert.ok(partsCsv(p).includes("\"'=HYPERLINK"));assert.ok(wiringCsv(p).startsWith('\uFEFF'));
  for(const mutate of [p=>p.codeFilename='../secret.ino',p=>p.parts[0].id='U1:13',p=>p.wires[0].color='url(https://invalid)',p=>p.wires[0].color='transparent',p=>p.libraries=['lib\nother'],p=>p.parts[0]=null]){const x=ledPlan();mutate(x);assert.throws(()=>validatePlan(x));}
});
test('other Wokwi part types carry explicit pin verification warnings',()=>{
  const p=ledPlan();p.parts[2].wokwi.type='wokwi-rgb-led';
  assert.match(diagramWarnings(p)[0],/wokwi-rgb-led/);
});
test('library files and non-Arduino code filenames are preserved; passive circuits omit code',()=>{
  const p=ledPlan();p.codeFilename='main.py';p.code='print("hello")';p.libraries=['Example Library@1.0.0'];
  let files=artifactFiles(p);assert.ok(files.some(f=>f.name==='main.py'));assert.equal(files.find(f=>f.name==='libraries.txt').content,'Example Library@1.0.0\n');
  p.code='';p.wires=[];files=artifactFiles(p);assert.ok(!files.some(f=>f.name==='main.py'));assert.match(wiringSvg(p),/无需外部导线/);
});
test('ZIP local records, directory, CRC and UTF-8 payloads agree with every exported file',async()=>{
  const files=artifactFiles(ledPlan()),bytes=new Uint8Array(await zipFiles(files).arrayBuffer()),view=new DataView(bytes.buffer),decoder=new TextDecoder();
  let pos=0;const offsets=[];
  for(const f of files){
    offsets.push(pos);assert.equal(view.getUint32(pos,true),0x04034b50);assert.equal(view.getUint16(pos+6,true),0x800);
    const size=view.getUint32(pos+18,true),len=view.getUint16(pos+26,true),data=bytes.slice(pos+30+len,pos+30+len+size);
    assert.equal(decoder.decode(bytes.slice(pos+30,pos+30+len)),f.name);assert.equal(decoder.decode(data),f.content.replace(/^\uFEFF/,''));
    // Independent table-based CRC32 verification of the stored payload.
    const table=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
    let crc=0xffffffff;for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);
    assert.equal(view.getUint32(pos+14,true),(crc^0xffffffff)>>>0);pos+=30+len+size;
  }
  const centralStart=pos;
  for(const [i,f]of files.entries()){assert.equal(view.getUint32(pos,true),0x02014b50);assert.equal(view.getUint32(pos+42,true),offsets[i]);const len=view.getUint16(pos+28,true);assert.equal(decoder.decode(bytes.slice(pos+46,pos+46+len)),f.name);pos+=46+len;}
  assert.equal(view.getUint32(pos,true),0x06054b50);assert.equal(view.getUint16(pos+10,true),files.length);assert.equal(view.getUint32(pos+16,true),centralStart);assert.equal(pos+22,bytes.length);
});
test('recognizes both editors and rejects spoofed, non-editor and non-HTTPS Wokwi URLs',()=>{
  assert.equal(editorPlatform('https://wokwi.com/projects/123456?x=y'),'wokwi');
  assert.equal(editorPlatform('https://wokwi.com/projects/new/arduino-uno'),'wokwi');
  assert.equal(editorPlatform('https://www.tinkercad.com/things/test/editel'),'tinkercad');
  for(const url of ['http://wokwi.com/projects/123','https://wokwi.com.evil.test/projects/123','https://evil.wokwi.com/projects/123','https://wokwi.com/projects','https://wokwi.com/login','https://wokwi.com/projects/123/settings','https://user:pass@wokwi.com/projects/123','https://wokwi.com:8443/projects/123'])assert.equal(editorPlatform(url),null);
});
