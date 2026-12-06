import {normalizeEndpoint,isEditorUrl,editorPlatform,parseObject,validatePlan,validateDecision,repeatedAction} from './lib/protocol.js';
import {requestModel,listModels,userMessage} from './lib/model.js';
import {searchKnowledge} from './lib/knowledge.js';
import {PLAN,ANALYZE,QUERY,ACT} from './lib/prompts.js';
import {artifactFiles,buildWokwiDiagram,diagramWarnings,endpointLabel,zipFiles} from './lib/artifacts.js';

const $ = id => document.getElementById(id);
const platformName = id => id === 'wokwi' ? 'Wokwi' : 'Tinkercad';
const defaults = {baseUrl:'http://localhost:11434/v1',model:'',apiKey:'',vision:true,rememberKey:false,jsonMode:false,timeout:180};
const fields = Object.keys(defaults);
const taskButtons = ['makePlan','analyze','ask','start','singleStep','saveSettings','testModel','listModels'];
const exportButtons = ['exportBundle','exportDiagram','exportCode','exportWiringSvg','exportParts','exportWires','exportPlan'];
let config={...defaults},plan=null,planTask='',files=[],history=[],logs=[],busy=false,controller=null,session=null,reference=null,monitorTimer=null,previewUrl=null,view='workspace';
const port = chrome.runtime.connect({name:'pilot-panel'});
const el = (tag,text,cls) => {const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};

function status(text,kind='') {$('status').textContent=text;$('status').className='status '+kind;}
function log(text) {logs.push({time:new Date().toISOString(),text});if(logs.length>500)logs.shift();renderLogs();}
function renderLogs() {
  $('logs').replaceChildren(...logs.map(item=>{const li=el('li'),t=el('time',new Date(item.time).toLocaleTimeString());li.append(t,document.createTextNode(item.text));return li;}));
  $('logCount').textContent=logs.length;$('logs').scrollTop=$('logs').scrollHeight;
}
function showView(next) {
  view=next;
  for (const id of ['workspace','settings']) $(id).hidden=id!==next;
  $('activity').hidden=next!=='workspace';
  document.querySelectorAll('[data-view]').forEach(b=>{const selected=b.dataset.view===next;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});
}
function syncExports() {
  for (const id of exportButtons) $(id).disabled=busy || !plan;
  $('exportDiagram').hidden=plan?.platform!=='wokwi';
  $('exportCode').disabled=busy || !plan?.code?.trim();
}
function setBusy(value) {
  busy=value;
  for (const id of [...taskButtons,...fields,'platform','task','includeCurrent','reference','removeReference','stepLimit']) $(id).disabled=value;
  document.querySelectorAll('[data-preset],[data-example]').forEach(b=>b.disabled=value);
  $('stop').hidden=!value;syncExports();
}
function renderSettings() {
  for(const k of fields){const node=$(k);if(node.type==='checkbox')node.checked=!!config[k];else node.value=config[k]??'';}
  $('modelBadge').textContent=config.model || 'Not configured · Open settings';
  $('settingsState').textContent=config.model?'Saved':'Not configured';
}
function dirtySettings() {$('settingsState').textContent='Unsaved';}
function readSettings() {
  const c={};
  for (const k of fields) {const node=$(k);c[k]=node.type==='checkbox'?node.checked:node.value.trim();}
  c.timeout=Number(c.timeout);
  if(!Number.isInteger(c.timeout)||c.timeout<20||c.timeout>600)throw new Error('Timeout must be an integer from 20 to 600 seconds.');
  normalizeEndpoint(c.baseUrl);return c;
}
async function persist(c) {
  const stored={...c};delete stored.apiKey;
  await chrome.storage.local.set({settings:stored,...(c.rememberKey?{savedKey:c.apiKey}:{})});
  if(!c.rememberKey)await chrome.storage.local.remove('savedKey');
  await chrome.storage.session.set({sessionKey:c.apiKey});
  config={...c};renderSettings();
  if(!config.vision)$('includeCurrent').checked=false;
}
async function permissionFor(c) {
  const {origin}=normalizeEndpoint(c.baseUrl);
  if(!await chrome.permissions.request({origins:[origin]}))throw new Error('Access to this API endpoint was not granted.');
}
async function configured() {
  if(!config.model){showView('settings');throw new Error('Enter and save your AI settings first.');}
  const {origin}=normalizeEndpoint(config.baseUrl);
  if(!await chrome.permissions.contains({origins:[origin]})){showView('settings');throw new Error('Click Save settings to authorize this API endpoint.');}
  return {...config};
}
async function rpc(type,data={}) {
  const result=await chrome.runtime.sendMessage({type,...data});
  if(!result?.ok)throw new Error(result?.error||'The extension background service is not responding. Reload the extension.');
  return result.data;
}
async function activeTab() {const [tab]=await chrome.tabs.query({active:true,currentWindow:true});return tab;}
async function pageStatus() {
  try {const platform=editorPlatform((await activeTab())?.url);$('pageStatus').textContent=platform?platformName(platform)+' editor connected':'No editor connected · Planning available';$('led').classList.toggle('on',!!platform);}
  catch {$('pageStatus').textContent='Cannot read the current tab';}
}
async function begin(expected) {
  if(controller)ensureAlive(controller.signal);
  const tab=await activeTab(),platform=editorPlatform(tab?.url);
  if(controller)ensureAlive(controller.signal);
  if(!platform)throw new Error('Open a Tinkercad or Wokwi circuit editor in the foreground.');
  if(expected && platform!==expected)throw new Error('This plan targets '+platformName(expected)+'. Open the matching editor.');
  session=await rpc('BEGIN',{tabId:tab.id});
  if(controller)ensureAlive(controller.signal);
  return session;
}
async function observe(expected) {
  if(controller)ensureAlive(controller.signal);
  if(!session)await begin(expected);
  if(controller)ensureAlive(controller.signal);
  const s=await rpc('OBSERVE',{sessionId:session.id});
  if(controller)ensureAlive(controller.signal);
  $('observation').hidden=false;$('screenshot').src=s.image;
  $('observationMeta').textContent=s.info.viewport.width+' × '+s.info.viewport.height+' · '+new Date().toLocaleTimeString();
  return s;
}
async function disconnect() {session=null;await rpc('STOP').catch(()=>{});}
async function job(label,fn) {
  if(busy)return;
  controller=new AbortController();setBusy(true);status(label,'busy');
  try {await fn(controller.signal);}
  catch(e) {const text=controller.signal.aborted?'Stopped. Completed edits are preserved.':e.message;status(text,controller.signal.aborted?'':'error');log(text);}
  finally {await disconnect();setBusy(false);controller=null;}
}
async function stop(reason='Stopped.') {controller?.abort();await disconnect();status(reason);}
function ensureAlive(signal) {if(signal.aborted)throw new Error('Stopped.');}
async function askModel(c,prompt,text,signal,image,extraImages=[]) {
  const message=userMessage(text,image);
  if(extraImages.length){if(typeof message.content==='string')message.content=[{type:'text',text:message.content}];message.content.push(...extraImages.map(url=>({type:'image_url',image_url:{url}})));}
  return parseObject(await requestModel(c,[{role:'system',content:prompt},message],{signal}));
}
function paragraph(target,text) {target.append(el('p',text,'prose'));}
function list(target,title,values) {
  if(!Array.isArray(values)||!values.length)return;
  target.append(el('h3',title));const ul=el('ul');
  for(const v of values)ul.append(el('li',typeof v==='string'?v:JSON.stringify(v)));target.append(ul);
}
function table(target,head,rows) {
  const wrap=el('div',undefined,'table-wrap'),t=el('table'),hr=el('tr');
  head.forEach(h=>{const th=el('th',h);th.scope='col';hr.append(th);});
  const thead=el('thead');thead.append(hr);t.append(thead);const body=el('tbody');
  rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));body.append(tr);});t.append(body);wrap.append(t);target.append(wrap);
}
function resultSection(out,title,open=false) {const d=el('details',undefined,'result-section');d.open=open;d.append(el('summary',title));out.append(d);return d;}
function renderPlan() {
  const out=$('planOutput');out.replaceChildren(el('h2',plan.title));
  out.append(el('p',platformName(plan.platform)+' · '+plan.parts.length+' parts · '+plan.wires.length+' wires','result-meta'));
  const wiring=resultSection(out,'Wiring and connections',true);
  if(previewUrl)URL.revokeObjectURL(previewUrl);
  previewUrl=URL.createObjectURL(new Blob([files.find(f=>f.name==='wiring.svg').content],{type:'image/svg+xml'}));
  const img=el('img',undefined,'wire-preview');img.src=previewUrl;img.alt='Wire-by-wire diagram showing the components and pins at both ends';
  const link=el('a',undefined,'diagram-link');link.href=previewUrl;link.target='_blank';link.rel='noopener';link.append(img,el('span','Open full wiring diagram ↗'));wiring.append(link);
  table(wiring,['Wire','From → To','Color'],plan.wires.map((w,i)=>['W'+(i+1),endpointLabel(w.from)+' → '+endpointLabel(w.to),w.color||'blue']));
  if(!plan.wires.length)paragraph(wiring,'No external wires needed.');
  const parts=resultSection(out,'Parts');
  table(parts,['ID','Component','Value'],plan.parts.map(p=>[p.id,p.name,p.value||'—']));
  const code=resultSection(out,'Code'+(plan.code?.trim()?' · '+(plan.codeFilename||'sketch.ino'):' · No code required'));
  if(plan.code?.trim())code.append(el('pre',plan.code));
  if(plan.libraries?.length)paragraph(code,'Libraries: '+plan.libraries.join(', '));
  const details=resultSection(out,'Steps and checks');paragraph(details,plan.summary);list(details,'Build steps',plan.steps);list(details,'Checks',plan.checks);
  for(const warning of diagramWarnings(plan))out.append(el('p',warning,'hint'));
  $('planCard').hidden=false;$('controls').hidden=false;$('controls').open=false;
  $('runLabel').textContent='Build in '+platformName(plan.platform);
  syncExports();
}
function clearPlan() {
  plan=null;planTask='';files=[];history=[];
  $('planCard').hidden=true;$('controls').hidden=true;$('planOutput').replaceChildren();
  if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;syncExports();
}
function updatePlatformHint() {$('platformHint').textContent=($('platform').value==='wokwi'?'diagram.json · ':'')+'Wiring diagram · Parts · Connections · Code';}
function renderAnalysis(data) {
  const out=$('analysisOutput');out.hidden=false;out.replaceChildren(el('h2','Inspection results'));
  paragraph(out,data.summary||'The model returned no summary.');list(out,'Components',data.components);list(out,'Confirmed connections',data.connections);list(out,'Issues',data.issues);list(out,'Uncertain',data.uncertain);list(out,'Next steps',data.next);
}
function showKnowledge() {
  const out=$('knowledgeCards');out.replaceChildren();const items=searchKnowledge($('knowledgeSearch').value);
  if(!items.length){paragraph(out,'No matching reference. Ask the AI directly.');return;}
  for(const item of items){const d=el('details',undefined,'knowledge-card');d.append(el('summary',item.title));paragraph(d,item.summary);paragraph(d,item.detail);for(const [title,url]of item.sources){const a=el('a',title,'source');a.href=url;a.target='_blank';a.rel='noopener noreferrer';d.append(a);}out.append(d);}
}
function download(name,data,type='application/json') {
  const blob=data instanceof Blob?data:new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type});
  const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
function exportFile(name) {const file=files.find(f=>f.name===name);if(file)download(file.name,file.content,file.type);}

document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
$('openSettings').onclick=()=>showView('settings');
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('[data-tab]').forEach(b=>{const selected=b===button;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));$(b.dataset.tab).hidden=!selected;});
}));
for(const id of fields)$(id).addEventListener('input',dirtySettings);
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>{
  const urls={custom:'https://api.example.com/v1',ollama:'http://localhost:11434/v1',lmstudio:'http://localhost:1234/v1'};
  $('baseUrl').value=urls[b.dataset.preset];$('apiKey').value='';$('model').value='';$('models').replaceChildren();dirtySettings();status('Enter a model ID, then save.');
}));
const examples={
  led:'Use an Arduino Uno to blink an external LED every second. Connect D13 through a 330-ohm resistor to the LED anode, and connect the cathode to GND. Generate all wiring and code.',
  pot:'Use an Arduino Uno and a 10k-ohm potentiometer to dim an LED. Connect the wiper to A0 and the outer terminals to 5V/GND. Connect D9 through a 330-ohm resistor to the LED anode, and the cathode to GND. Generate all wiring and code.',
  plant:'Use an Arduino Uno to simulate watering control. A potentiometer on A0 represents humidity from 0 to 100. Select cactus or rose mode with a code constant: cactus starts below 10 and stops at 40; rose starts below 30 and stops at 90. Keep the current state between thresholds. Adjust the potentiometer manually to simulate humidity recovery. '
};
document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{
  $('task').value=examples[b.dataset.example];
  if(b.dataset.example==='plant')$('task').value+=$('platform').value==='wokwi'?'In Wokwi, use an LED and a current-limiting resistor to represent pump state. State clearly that this does not simulate motor electrical behavior.':'In Tinkercad, use a DC motor as the pump with a driver transistor and flyback diode. Never power the motor directly from GPIO.';
}));
$('platform').onchange=()=>{
  clearPlan();updatePlatformHint();chrome.storage.local.set({targetPlatform:$('platform').value}).catch(()=>status('Could not save the platform preference. It still applies to this session.','error'));
  status('Switched to '+platformName($('platform').value)+'. Generate a new plan.');
};
$('saveSettings').onclick=()=>{
  if(busy)return;let c;
  try {c=readSettings();if(!c.model)throw new Error('Enter a model ID.');}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('Saving settings…',async signal=>{await permission;ensureAlive(signal);await persist(c);status('Settings saved. Return to the workspace to begin.');});
};
$('testModel').onclick=()=>{
  if(busy)return;let c;try{c=readSettings();if(!c.model)throw new Error('Enter a model ID.');}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('Testing connection…',async signal=>{
    await permission;ensureAlive(signal);
    const answer=await requestModel(c,[{role:'user',content:'Return exactly a JSON object: {"ok":true}'}],{signal});
    ensureAlive(signal);if(parseObject(answer).ok!==true)throw new Error('The service responded, but the model returned an unexpected format.');
    status('Text connection works. Testing does not save settings; image support is checked during inspection.');
  });
};
$('listModels').onclick=()=>{
  if(busy)return;let c;try{c=readSettings();}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('Loading models…',async signal=>{
    await permission;ensureAlive(signal);const ids=await listModels(c,{signal});ensureAlive(signal);
    $('models').replaceChildren(...ids.map(id=>{const o=el('option');o.value=id;return o;}));
    if(!$('model').value)$('model').value=ids[0];dirtySettings();status('Loaded '+ids.length+' models. Choose one and save.');
  });
};
$('makePlan').onclick=()=>job('Generating plan…',async signal=>{
  const c=await configured(),task=$('task').value.trim(),platform=$('platform').value;
  if(!task)throw new Error('Describe your circuit first.');
  let snapshot=null;
  if($('includeCurrent').checked){if(!c.vision)throw new Error('Using the current circuit requires image support. Uncheck it or choose another model.');snapshot=await observe(platform);}
  if(reference&&!c.vision)throw new Error('Reference images require a model with image support.');
  const taskContext={platform,task,current:snapshot?.info||null,assumption:snapshot?'Modify the circuit in the current viewport':'Start with a blank circuit; existing design was not read',referenceImage:!!reference};
  const result=await askModel(c,PLAN,JSON.stringify(taskContext),signal,snapshot?.image,reference?[reference.data]:[]);ensureAlive(signal);
  if(result.platform && result.platform!==platform)throw new Error('The model returned the wrong platform. Generate a new plan.');
  const candidate=validatePlan({...result,platform});
  if(platform==='wokwi')buildWokwiDiagram(candidate);
  const generated=artifactFiles(candidate,task);
  plan=candidate;files=generated;planTask=task;history=[];renderPlan();
  status('Plan generated. Review the wiring or download the files.');log('Generated '+platformName(platform)+' plan: '+plan.title);
});
async function inspect() {
  await job('Inspecting circuit…',async signal=>{
    const c=await configured();if(!c.vision)throw new Error('Circuit inspection requires a model with image support.');
    const snapshot=await observe();const data=await askModel(c,ANALYZE,JSON.stringify(snapshot.info),signal,snapshot.image);
    ensureAlive(signal);renderAnalysis(data);status('Inspection complete.');log('Viewport inspection completed.');
  });
}
$('analyze').onclick=inspect;
$('ask').onclick=()=>job('Preparing answer…',async signal=>{
  const c=await configured(),question=$('question').value.trim();if(!question)throw new Error('Enter a wiring question.');
  const data=await askModel(c,QUERY,JSON.stringify({platform:$('platform').value,question}),signal);ensureAlive(signal);
  const out=$('answerOutput');out.hidden=false;out.replaceChildren(el('h2','Wiring explanation'));paragraph(out,data.answer||'No answer returned.');list(out,'Wiring steps',data.steps);list(out,'Checks',data.checks);status('Answer generated.');
});
async function run(single) {
  await job(single?'Preparing one step…':'Preparing to build…',async signal=>{
    const c=await configured();if(!c.vision)throw new Error('Automatic building requires a model with image support.');if(!plan)throw new Error('Generate a plan first.');
    const limit=single?1:Number($('stepLimit').value);if(!Number.isInteger(limit)||limit<1||limit>200)throw new Error('The action limit must be an integer from 1 to 200.');
    await begin(plan.platform);
    for(let i=0;i<limit;i++){
      ensureAlive(signal);status('Observing and choosing action '+(i+1)+'/'+limit+'…','busy');const snapshot=await observe();
      const d=validateDecision(await askModel(c,ACT,JSON.stringify({platform:plan.platform,task:planTask,plan,history:history.slice(-35),current:snapshot.info}),signal,snapshot.image));ensureAlive(signal);
      if(d.status==='blocked'){log('Needs attention: '+d.note);status('Paused: '+d.note,'error');return;}
      if(d.status==='done'){log('Model reports completion: '+d.note+'\nEvidence: '+d.evidence.join('; '));status('Model reports completion: '+d.note+' Verify the actual simulation.');return;}
      if(repeatedAction(history,d.action))throw new Error('Stopped after repeated actions. Inspect the viewport before continuing.');
      status(d.note,'busy');await rpc('ACT',{sessionId:session.id,observationId:snapshot.observationId,action:d.action});ensureAlive(signal);
      history.push({action:d.action,note:d.note});log(history.length+'. '+d.note+' ['+d.action.type+']');
    }
    await observe();status(single?'One step completed.':'Completed '+limit+' actions and paused. Review before continuing.');
  });
}
$('start').onclick=()=>run(false);$('singleStep').onclick=()=>run(true);
function clearMonitor(){clearInterval(monitorTimer);monitorTimer=null;$('monitor').checked=false;}
$('stop').onclick=()=>{clearMonitor();stop();};
$('monitor').onchange=()=>{
  clearInterval(monitorTimer);
  if(!$('monitor').checked){clearMonitor();return;}
  monitorTimer=setInterval(async()=>{
    try{if(!busy&&view==='workspace'&&isEditorUrl((await activeTab())?.url))await inspect();}catch(e){clearMonitor();status(e.message,'error');}
  },60000);
  status('Inspection runs every 60 seconds and pauses in AI settings.');
};
$('reference').onchange=async()=>{
  const file=$('reference').files[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>6*1024*1024){$('reference').value='';status('Choose a PNG, JPG, or WebP image no larger than 6 MB.','error');return;}
  const reader=new FileReader();
  reader.onload=()=>{reference={name:file.name,data:reader.result};$('referenceName').textContent=file.name;$('referenceInfo').hidden=false;};
  reader.onerror=()=>status('Could not read the image.','error');reader.readAsDataURL(file);
};
$('removeReference').onclick=()=>{reference=null;$('reference').value='';$('referenceInfo').hidden=true;};
$('knowledgeSearch').oninput=showKnowledge;$('refresh').onclick=pageStatus;
$('exportBundle').onclick=()=>{if(plan)download('circuit-pilot-'+plan.platform+'.zip',zipFiles(files));};
$('exportDiagram').onclick=()=>exportFile('diagram.json');
$('exportCode').onclick=()=>exportFile(plan?.codeFilename||'sketch.ino');
$('exportWiringSvg').onclick=()=>exportFile('wiring.svg');
$('exportParts').onclick=()=>exportFile('parts.csv');
$('exportWires').onclick=()=>exportFile('wiring.csv');
$('exportPlan').onclick=()=>exportFile('circuit-plan.json');
$('exportLog').onclick=()=>download('circuit-pilot-log.json',{version:2,logs});
$('clearLog').onclick=()=>{logs=[];renderLogs();};
chrome.runtime.onMessage.addListener(message=>{if(message.type==='PILOT_STOPPED'&&busy&&session){controller?.abort();session=null;status(message.reason);}});
chrome.tabs.onActivated.addListener(pageStatus);
chrome.tabs.onUpdated.addListener((id,change)=>{if(change.url||change.status==='complete')pageStatus();});
window.addEventListener('pagehide',()=>{controller?.abort();port.disconnect();clearMonitor();if(previewUrl)URL.revokeObjectURL(previewUrl);rpc('STOP').catch(()=>{});});
try {
  const stored=await chrome.storage.local.get(['settings','savedKey','targetPlatform']),temporary=await chrome.storage.session.get('sessionKey');
  config={...defaults,...stored.settings,apiKey:temporary.sessionKey??stored.savedKey??''};
  const detected=editorPlatform((await activeTab())?.url);
  $('platform').value=['tinkercad','wokwi'].includes(stored.targetPlatform)?stored.targetPlatform:detected||'tinkercad';
  renderSettings();updatePlatformHint();showKnowledge();syncExports();pageStatus();
} catch(e) {status('Could not load settings: '+e.message,'error');}
