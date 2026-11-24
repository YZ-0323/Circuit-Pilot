import {normalizeEndpoint,isEditorUrl,parseObject,validatePlan,validateDecision,repeatedAction} from './lib/protocol.js';
import {requestModel,listModels,userMessage} from './lib/model.js';
import {searchKnowledge} from './lib/knowledge.js';
import {PLAN,ANALYZE,QUERY,ACT} from './lib/prompts.js';

const $=id=>document.getElementById(id);
const defaults={baseUrl:'http://localhost:11434/v1',model:'',apiKey:'',vision:true,rememberKey:false,jsonMode:false,timeout:180};
let config={...defaults},plan=null,planTask='',history=[],logs=[],busy=false,controller=null,session=null,reference=null,monitorTimer=null;
const port=chrome.runtime.connect({name:'pilot-panel'});
const fields=['baseUrl','model','apiKey','vision','rememberKey','jsonMode','timeout'];
const taskButtons=['makePlan','analyze','ask','start','singleStep','saveSettings','testModel','listModels','exportPlan'];
function status(text,kind=''){ $('status').textContent=text;$('status').className='status '+kind; }
function log(text){ const time=new Date().toISOString();logs.push({time,text});if(logs.length>500)logs.shift();renderLogs(); }
function renderLogs(){ $('logs').replaceChildren(...logs.map(item=>{const li=document.createElement('li'),t=document.createElement('time');t.textContent=new Date(item.time).toLocaleTimeString();li.append(t,document.createTextNode(item.text));return li;}));$('logCount').textContent=logs.length;$('logs').scrollTop=$('logs').scrollHeight; }
function setBusy(value){ busy=value;for(const id of taskButtons)$(id).disabled=value;$('stop').hidden=!value;document.querySelectorAll('[data-preset]').forEach(b=>b.disabled=value);for(const id of fields)$(id).disabled=value; }
function renderSettings(){for(const k of fields){const el=$(k);if(el.type==='checkbox')el.checked=!!config[k];else el.value=config[k]??'';} $('modelBadge').textContent=config.model||'Not configured';}
function readSettings(){const c={};for(const k of fields){const el=$(k);c[k]=el.type==='checkbox'?el.checked:el.value.trim();}c.timeout=Number(c.timeout);if(!Number.isInteger(c.timeout)||c.timeout<20||c.timeout>600)throw new Error('Timeout must be an integer from 20 to 600 seconds.');normalizeEndpoint(c.baseUrl);return c;}
async function persist(c){const stored={...c};delete stored.apiKey;await chrome.storage.local.set({settings:stored,...(c.rememberKey?{savedKey:c.apiKey}:{})});if(!c.rememberKey)await chrome.storage.local.remove('savedKey');await chrome.storage.session.set({sessionKey:c.apiKey});config=c;$('modelBadge').textContent=c.model||'Not configured';}
async function permissionFor(c){const {origin}=normalizeEndpoint(c.baseUrl);const accepted=await chrome.permissions.request({origins:[origin]});if(!accepted)throw new Error('Access to this API endpoint was not granted.');}
async function configured(){if(!config.model){$('settings').open=true;throw new Error('Enter and save a model ID.');}const {origin}=normalizeEndpoint(config.baseUrl);if(!await chrome.permissions.contains({origins:[origin]})){$('settings').open=true;throw new Error('Click Save connection to authorize the API endpoint.');}return {...config};}
async function rpc(type,data={}){const result=await chrome.runtime.sendMessage({type,...data});if(!result?.ok)throw new Error(result?.error||'Extension background service is not responding. Reload the extension.');return result.data;}
async function activeTab(){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});return tab;}
async function pageStatus(){try{const tab=await activeTab(),ready=isEditorUrl(tab?.url);$('pageStatus').textContent=ready?'Tinkercad circuit editor found':'Open a Tinkercad circuit editor';$('led').classList.toggle('on',ready);}catch{$('pageStatus').textContent='Cannot read the current tab';}}
async function begin(){if(controller)ensureAlive(controller.signal);const tab=await activeTab();if(controller)ensureAlive(controller.signal);if(!isEditorUrl(tab?.url))throw new Error('Sign in to Tinkercad and keep the circuit editor in the foreground.');session=await rpc('BEGIN',{tabId:tab.id});if(controller)ensureAlive(controller.signal);return session;}
async function observe(){if(controller)ensureAlive(controller.signal);if(!session)await begin();if(controller)ensureAlive(controller.signal);const s=await rpc('OBSERVE',{sessionId:session.id});if(controller)ensureAlive(controller.signal);$('observation').hidden=false;$('screenshot').src=s.image;$('observationMeta').textContent=`${s.info.viewport.width} x ${s.info.viewport.height} CSS px | ${new Date().toLocaleTimeString()} | current viewport only`;
  return s;
}
async function disconnect(){session=null;await rpc('STOP').catch(()=>{});}
async function job(label,fn){if(busy)return;controller=new AbortController();setBusy(true);status(label,'busy');try{await fn(controller.signal);}catch(e){const text=controller.signal.aborted?'Stopped. Changes already made to the page are preserved.':e.message;status(text,controller.signal.aborted?'':'error');log(text);}finally{await disconnect();setBusy(false);controller=null;}}
async function stop(reason='Stopped manually.'){if(controller)controller.abort();await disconnect();status(reason);}
function ensureAlive(signal){if(signal.aborted)throw new Error('Stopped.');}
async function askModel(c,prompt,text,signal,image,extraImages=[]){const message=userMessage(text,image);if(extraImages.length){if(typeof message.content==='string')message.content=[{type:'text',text:message.content}];message.content.push(...extraImages.map(url=>({type:'image_url',image_url:{url}})));}return parseObject(await requestModel(c,[{role:'system',content:prompt},message],{signal}));}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
function paragraph(target,text){target.append(el('p',text,'prose'));}
function list(target,title,values){if(!Array.isArray(values)||!values.length)return;target.append(el('h3',title));const ul=el('ul');for(const v of values)ul.append(el('li',typeof v==='string'?v:JSON.stringify(v)));target.append(ul);}
function table(target,head,rows){const wrap=el('div',undefined,'table-wrap'),t=el('table'),hr=el('tr');head.forEach(h=>hr.append(el('th',h)));const thead=el('thead');thead.append(hr);t.append(thead);const body=el('tbody');rows.forEach(row=>{const tr=el('tr');row.forEach(v=>tr.append(el('td',v)));body.append(tr);});t.append(body);wrap.append(t);target.append(wrap);}
function renderPlan(){const out=$('planOutput');out.replaceChildren(el('h2',plan.title));paragraph(out,plan.summary);out.append(el('h3','Components'));table(out,['ID','Component','Value'],plan.parts.map(p=>[p.id,p.name,p.value||'-']));out.append(el('h3','Wiring'));table(out,['From','To','Color'],plan.wires.map(w=>[w.from.part+' | '+w.from.pin,w.to.part+' | '+w.to.pin,w.color||'-']));list(out,'Build steps',plan.steps);list(out,'Verification checks',plan.checks);if(plan.code){const d=el('details');d.append(el('summary','Arduino code'),el('pre',plan.code));out.append(d);}$('planCard').hidden=false;$('controls').hidden=false;}
function renderAnalysis(data){const out=$('analysisOutput');out.hidden=false;out.replaceChildren(el('h2','Circuit inspection'));paragraph(out,data.summary||'The model returned no summary.');list(out,'Visible components',data.components);list(out,'Confirmed connections',data.connections);list(out,'Issues found',data.issues);list(out,'Uncertain',data.uncertain);list(out,'Next checks',data.next);}
function showKnowledge(){const out=$('knowledgeCards');out.replaceChildren();const items=searchKnowledge($('knowledgeSearch').value);if(!items.length){paragraph(out,'No matching built-in reference. Ask the model below.');return;}for(const item of items){const d=el('details',undefined,'knowledge-card');d.append(el('summary',item.title));paragraph(d,item.summary);paragraph(d,item.detail);for(const [title,url]of item.sources){const a=el('a',title+'','source');a.href=url;a.target='_blank';a.rel='noopener noreferrer';d.append(a);}out.append(d);}}
function download(name,data,type='application/json'){const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);}

document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-tab]').forEach(b=>{const selected=b===button;b.classList.toggle('selected',selected);b.setAttribute('aria-selected',String(selected));$(b.dataset.tab).hidden=!selected;});}));
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>{const urls={custom:'https://api.example.com/v1',ollama:'http://localhost:11434/v1',lmstudio:'http://localhost:1234/v1'};$('baseUrl').value=urls[b.dataset.preset];$('apiKey').value='';$('model').value='';status('Enter a model ID, then save the connection.');}));
const examples={led:'Build an Arduino Uno circuit with an external blinking LED in the current Tinkercad design. Connect D13 through a 330 ohm resistor to the LED anode and the cathode to GND. Toggle every second. Generate the complete sketch and run the simulation.',pot:'Build an Arduino Uno LED dimmer with a 10k ohm potentiometer in the current circuit. Connect the wiper to A0 and outer terminals to 5V/GND. Connect D9 through a 330 ohm resistor to the LED anode and the cathode to GND. Use analogRead and analogWrite, then run the simulation.',plant:'Build a Tinkercad watering simulation with Arduino Uno. A potentiometer on A0 represents humidity from 0 (dry) to 100 (wet). A DC motor represents the pump and requires a suitable driver transistor and flyback diode; do not power it from GPIO. Use a code constant to select cactus or rose mode: cactus starts below 10 and stops at 40 or above; rose starts below 30 and stops at 90 or above. Keep the state between thresholds. I will adjust the potentiometer manually to simulate rising humidity. Generate wiring and code, then inspect the simulation.'};
document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{$('task').value=examples[b.dataset.example];}));
$('saveSettings').onclick=()=>{let c;try{c=readSettings();}catch(e){status(e.message,'error');return;}const p=permissionFor(c);job('Saving model connection...',async()=>{await p;await persist(c);status('Connection saved. Test it or generate a plan.');});};
$('testModel').onclick=()=>{let c;try{c=readSettings();}catch(e){status(e.message,'error');return;}const p=permissionFor(c);job('Testing the text API...',async signal=>{await p;await persist(c);const answer=await requestModel(c,[{role:'user',content:'Return exactly a JSON object: {"ok":true}'}],{signal});ensureAlive(signal);if(parseObject(answer).ok!==true)throw new Error('The API responded, but the model returned an unexpected format. Check the model.');status('Text API connected. Image support will be checked during inspection.');});};
$('listModels').onclick=()=>{let c;try{c=readSettings();}catch(e){status(e.message,'error');return;}const p=permissionFor(c);job('Loading available models...',async signal=>{await p;const ids=await listModels(c,{signal});$('models').replaceChildren(...ids.map(id=>{const o=el('option');o.value=id;return o;}));if(!$('model').value)$('model').value=ids[0];status(`Loaded ${ids.length} models. Select one and click Save connection.`);});};
$('makePlan').onclick=()=>job('Generating a wiring plan...',async signal=>{
  const c=await configured(),task=$('task').value.trim();if(!task)throw new Error('Describe the circuit to build first.');
  let snapshot=null;
  if($('includeCurrent').checked){if(!c.vision)throw new Error('Using the current circuit requires image support. For text-only models, uncheck Use current circuit.');snapshot=await observe();}
  if(reference&&!c.vision)throw new Error('Reference images require a model with image input support.');
  const taskContext={task,current:snapshot?.info||null,assumption:snapshot?'Modify the circuit in the current viewport':'Start with a blank circuit; the existing design was not read',referenceImage:!!reference};
  const result=await askModel(c,PLAN,JSON.stringify(taskContext),signal,snapshot?.image,reference?[reference.data]:[]);ensureAlive(signal);
  plan=validatePlan(result);planTask=task;history=[];renderPlan();status('Plan generated. Review it, then start automatic building or run one step.');log('Generated plan: '+plan.title);
});
async function inspect(){await job('Inspecting the current circuit...',async signal=>{const c=await configured();if(!c.vision)throw new Error('Inspection requires a model with image input support.');const snapshot=await observe();const data=await askModel(c,ANALYZE,JSON.stringify(snapshot.info),signal,snapshot.image);ensureAlive(signal);renderAnalysis(data);status('Inspection complete. Unconfirmed connections are listed separately.');log('Viewport inspection completed.');});}
$('analyze').onclick=inspect;
$('ask').onclick=()=>job('Looking up wiring...',async signal=>{const c=await configured(),q=$('question').value.trim();if(!q)throw new Error('Enter a wiring question.');const data=await askModel(c,QUERY,q,signal);ensureAlive(signal);const out=$('answerOutput');out.hidden=false;out.replaceChildren(el('h2','Wiring explanation'));paragraph(out,data.answer||'No answer returned.');list(out,'Wiring steps',data.steps);list(out,'Checks',data.checks);status('Wiring explanation generated.');});
async function run(single){await job(single?'Preparing one step...':'Starting automatic building...',async signal=>{
  const c=await configured();if(!c.vision)throw new Error('Automatic building requires a vision model with image input support.');if(!plan)throw new Error('Generate a plan first.');
  const limit=single?1:Number($('stepLimit').value);if(!Number.isInteger(limit)||limit<1||limit>200)throw new Error('The action limit must be an integer from 1 to 200.');
  await begin();
  for(let i=0;i<limit;i++){
    ensureAlive(signal);status(`Observing and choosing action ${i+1}/${limit}...`,'busy');const snapshot=await observe();
    const d=validateDecision(await askModel(c,ACT,JSON.stringify({task:planTask,plan,history:history.slice(-35),current:snapshot.info}),signal,snapshot.image));ensureAlive(signal);
    if(d.status==='blocked'){log('Needs attention: '+d.note);status('Paused: '+d.note,'error');return;}
    if(d.status==='done'){log('Model reports completion: '+d.note+'\nEvidence: '+d.evidence.join('; '));status('Model reports completion: '+d.note+' Verify the circuit and simulation results.');return;}
    if(repeatedAction(history,d.action))throw new Error('Stopped after repeated identical actions. Inspect the viewport before continuing.');
    status(d.note,'busy');await rpc('ACT',{sessionId:session.id,observationId:snapshot.observationId,action:d.action});ensureAlive(signal);
    history.push({action:d.action,note:d.note});log(`${history.length}. ${d.note} [${d.action.type}]`);
  }
  await observe();status(single?'One step completed. Continue step by step or start automatic building.':`Completed ${limit} actions and paused at the limit. Review the viewport before continuing.`);
});}
$('start').onclick=()=>run(false);$('singleStep').onclick=()=>run(true);$('stop').onclick=()=>{clearMonitor();stop();};
function clearMonitor(){clearInterval(monitorTimer);monitorTimer=null;$('monitor').checked=false;}
$('monitor').onchange=()=>{if(!$('monitor').checked){clearMonitor();return;}monitorTimer=setInterval(async()=>{if(!busy&&isEditorUrl((await activeTab())?.url))inspect();},60000);status('Inspection enabled every 60 seconds. Each check sends the current viewport to the model.');};
$('reference').onchange=async()=>{const file=$('reference').files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>6*1024*1024){status('Choose a PNG, JPG, or WebP image no larger than 6 MB.','error');return;}const reader=new FileReader();reader.onload=()=>{reference={name:file.name,data:reader.result};$('referenceName').textContent=file.name;$('referenceInfo').hidden=false;};reader.onerror=()=>status('Cannot read the image.','error');reader.readAsDataURL(file);};
$('removeReference').onclick=()=>{reference=null;$('reference').value='';$('referenceInfo').hidden=true;};
$('knowledgeSearch').oninput=showKnowledge;$('refresh').onclick=pageStatus;
$('exportPlan').onclick=()=>{if(plan)download('circuit-plan.json',{version:1,task:planTask,plan});};
$('exportLog').onclick=()=>download('circuit-pilot-log.json',{version:1,logs});$('clearLog').onclick=()=>{logs=[];renderLogs();};
chrome.runtime.onMessage.addListener(message=>{if(message.type==='PILOT_STOPPED'&&busy&&session){controller?.abort();session=null;status(message.reason);}});
chrome.tabs.onActivated.addListener(pageStatus);chrome.tabs.onUpdated.addListener((id,change)=>{if(change.url||change.status==='complete')pageStatus();});
window.addEventListener('pagehide',()=>{controller?.abort();port.disconnect();clearMonitor();rpc('STOP').catch(()=>{});});
const stored=await chrome.storage.local.get(['settings','savedKey']),temporary=await chrome.storage.session.get('sessionKey');config={...defaults,...stored.settings,apiKey:temporary.sessionKey??stored.savedKey??''};renderSettings();if(!config.model)$('settings').open=true;showKnowledge();pageStatus();
