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
  $('modelBadge').textContent=config.model || '未配置，点击设置';
  $('settingsState').textContent=config.model?'已保存':'未配置';
}
function dirtySettings() {$('settingsState').textContent='未保存';}
function readSettings() {
  const c={};
  for (const k of fields) {const node=$(k);c[k]=node.type==='checkbox'?node.checked:node.value.trim();}
  c.timeout=Number(c.timeout);
  if(!Number.isInteger(c.timeout)||c.timeout<20||c.timeout>600)throw new Error('超时需为 20–600 秒的整数。');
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
  if(!await chrome.permissions.request({origins:[origin]}))throw new Error('未获得此 API 地址的访问权限。');
}
async function configured() {
  if(!config.model){showView('settings');throw new Error('请先填写并保存 AI 配置。');}
  const {origin}=normalizeEndpoint(config.baseUrl);
  if(!await chrome.permissions.contains({origins:[origin]})){showView('settings');throw new Error('请点击“保存配置”授权此 API 地址。');}
  return {...config};
}
async function rpc(type,data={}) {
  const result=await chrome.runtime.sendMessage({type,...data});
  if(!result?.ok)throw new Error(result?.error||'扩展后台无响应，请重新加载扩展。');
  return result.data;
}
async function activeTab() {const [tab]=await chrome.tabs.query({active:true,currentWindow:true});return tab;}
async function pageStatus() {
  try {const platform=editorPlatform((await activeTab())?.url);$('pageStatus').textContent=platform?platformName(platform)+' 编辑器已连接':'未连接编辑器 · 仍可生成方案';$('led').classList.toggle('on',!!platform);}
  catch {$('pageStatus').textContent='无法读取当前标签页';}
}
async function begin(expected) {
  if(controller)ensureAlive(controller.signal);
  const tab=await activeTab(),platform=editorPlatform(tab?.url);
  if(controller)ensureAlive(controller.signal);
  if(!platform)throw new Error('请在前台打开 Tinkercad 或 Wokwi 电路编辑器。');
  if(expected && platform!==expected)throw new Error('当前方案面向 '+platformName(expected)+'，请打开对应编辑器。');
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
  catch(e) {const text=controller.signal.aborted?'已停止，已完成的编辑保留。':e.message;status(text,controller.signal.aborted?'':'error');log(text);}
  finally {await disconnect();setBusy(false);controller=null;}
}
async function stop(reason='已停止。') {controller?.abort();await disconnect();status(reason);}
function ensureAlive(signal) {if(signal.aborted)throw new Error('已停止。');}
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
  out.append(el('p',platformName(plan.platform)+' · '+plan.parts.length+' 个元件 · '+plan.wires.length+' 条导线','result-meta'));
  const wiring=resultSection(out,'接线图与首尾',true);
  if(previewUrl)URL.revokeObjectURL(previewUrl);
  previewUrl=URL.createObjectURL(new Blob([files.find(f=>f.name==='wiring.svg').content],{type:'image/svg+xml'}));
  const img=el('img',undefined,'wire-preview');img.src=previewUrl;img.alt='逐线接线图，标明每条导线的元件与引脚';
  const link=el('a',undefined,'diagram-link');link.href=previewUrl;link.target='_blank';link.rel='noopener';link.append(img,el('span','查看完整接线图 ↗'));wiring.append(link);
  table(wiring,['导线','起点 → 终点','颜色'],plan.wires.map((w,i)=>['W'+(i+1),endpointLabel(w.from)+' → '+endpointLabel(w.to),w.color||'blue']));
  if(!plan.wires.length)paragraph(wiring,'此方案无需外部导线。');
  const parts=resultSection(out,'所需元件');
  table(parts,['ID','元件','规格'],plan.parts.map(p=>[p.id,p.name,p.value||'—']));
  const code=resultSection(out,'代码'+(plan.code?.trim()?' · '+(plan.codeFilename||'sketch.ino'):' · 无需代码'));
  if(plan.code?.trim())code.append(el('pre',plan.code));
  if(plan.libraries?.length)paragraph(code,'依赖库：'+plan.libraries.join('、'));
  const details=resultSection(out,'步骤与检查');paragraph(details,plan.summary);list(details,'搭建步骤',plan.steps);list(details,'验证',plan.checks);
  for(const warning of diagramWarnings(plan))out.append(el('p',warning,'hint'));
  $('planCard').hidden=false;$('controls').hidden=false;$('controls').open=false;
  $('runLabel').textContent='在 '+platformName(plan.platform)+' 中自动搭建';
  syncExports();
}
function clearPlan() {
  plan=null;planTask='';files=[];history=[];
  $('planCard').hidden=true;$('controls').hidden=true;$('planOutput').replaceChildren();
  if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;syncExports();
}
function updatePlatformHint() {$('platformHint').textContent=($('platform').value==='wokwi'?'diagram.json · ':'')+'接线图 · 元件清单 · 接线首尾 · 代码';}
function renderAnalysis(data) {
  const out=$('analysisOutput');out.hidden=false;out.replaceChildren(el('h2','检查结果'));
  paragraph(out,data.summary||'模型未返回摘要。');list(out,'元件',data.components);list(out,'确认的连接',data.connections);list(out,'问题',data.issues);list(out,'待确认',data.uncertain);list(out,'下一步',data.next);
}
function showKnowledge() {
  const out=$('knowledgeCards');out.replaceChildren();const items=searchKnowledge($('knowledgeSearch').value);
  if(!items.length){paragraph(out,'未找到内置参考，可直接询问 AI。');return;}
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
  $('baseUrl').value=urls[b.dataset.preset];$('apiKey').value='';$('model').value='';$('models').replaceChildren();dirtySettings();status('填写模型 ID 后保存。');
}));
const examples={
  led:'使用 Arduino Uno，让外接 LED 每秒闪烁。D13 经 330Ω 电阻连接 LED 阳极，阴极接 GND。生成完整接线和代码。',
  pot:'使用 Arduino Uno 和 10kΩ 电位器调节 LED 亮度。滑动端接 A0，两端接 5V/GND；D9 经 330Ω 电阻连接 LED 阳极，阴极接 GND。生成完整接线和代码。',
  plant:'使用 Arduino Uno 模拟浇水控制。A0 上的电位器代表 0–100 的湿度。代码常量选择仙人掌或玫瑰：仙人掌低于 10 开启、达到 40 关闭；玫瑰低于 30 开启、达到 90 关闭；区间内保持状态。手动调节电位器模拟湿度回升。'
};
document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{
  $('task').value=examples[b.dataset.example];
  if(b.dataset.example==='plant')$('task').value+=$('platform').value==='wokwi'?'Wokwi 中用 LED 和限流电阻表示水泵开关，明确这只是状态演示，不模拟电机电气特性。':'Tinkercad 中用直流电机表示水泵，包含驱动晶体管和续流二极管，不允许 GPIO 直接驱动电机。';
}));
$('platform').onchange=()=>{
  clearPlan();updatePlatformHint();chrome.storage.local.set({targetPlatform:$('platform').value}).catch(()=>status('平台偏好保存失败，本次仍可使用。','error'));
  status('已切换至 '+platformName($('platform').value)+'，请生成新方案。');
};
$('saveSettings').onclick=()=>{
  if(busy)return;let c;
  try {c=readSettings();if(!c.model)throw new Error('请填写模型 ID。');}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('保存配置…',async signal=>{await permission;ensureAlive(signal);await persist(c);status('配置已保存，可回到工作台。');});
};
$('testModel').onclick=()=>{
  if(busy)return;let c;try{c=readSettings();if(!c.model)throw new Error('请填写模型 ID。');}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('测试连接…',async signal=>{
    await permission;ensureAlive(signal);
    const answer=await requestModel(c,[{role:'user',content:'Return exactly a JSON object: {"ok":true}'}],{signal});
    ensureAlive(signal);if(parseObject(answer).ok!==true)throw new Error('服务已响应，但模型未返回预期格式。');
    status('文字连接正常。测试不保存配置；图片能力在检查电路时验证。');
  });
};
$('listModels').onclick=()=>{
  if(busy)return;let c;try{c=readSettings();}catch(e){status(e.message,'error');return;}
  const permission=permissionFor(c);
  job('获取模型列表…',async signal=>{
    await permission;ensureAlive(signal);const ids=await listModels(c,{signal});ensureAlive(signal);
    $('models').replaceChildren(...ids.map(id=>{const o=el('option');o.value=id;return o;}));
    if(!$('model').value)$('model').value=ids[0];dirtySettings();status('已获取 '+ids.length+' 个模型，选择后保存。');
  });
};
$('makePlan').onclick=()=>job('正在生成方案…',async signal=>{
  const c=await configured(),task=$('task').value.trim(),platform=$('platform').value;
  if(!task)throw new Error('请先描述电路需求。');
  let snapshot=null;
  if($('includeCurrent').checked){if(!c.vision)throw new Error('参考当前电路需要图片能力，请取消勾选或更换模型。');snapshot=await observe(platform);}
  if(reference&&!c.vision)throw new Error('参考图片需要支持图片输入的模型。');
  const taskContext={platform,task,current:snapshot?.info||null,assumption:snapshot?'Modify the circuit in the current viewport':'Start with a blank circuit; existing design was not read',referenceImage:!!reference};
  const result=await askModel(c,PLAN,JSON.stringify(taskContext),signal,snapshot?.image,reference?[reference.data]:[]);ensureAlive(signal);
  if(result.platform && result.platform!==platform)throw new Error('模型返回了错误的平台，请重新生成。');
  const candidate=validatePlan({...result,platform});
  if(platform==='wokwi')buildWokwiDiagram(candidate);
  const generated=artifactFiles(candidate,task);
  plan=candidate;files=generated;planTask=task;history=[];renderPlan();
  status('方案已生成，可查看接线或下载文件。');log('生成 '+platformName(platform)+' 方案：'+plan.title);
});
async function inspect() {
  await job('正在检查电路…',async signal=>{
    const c=await configured();if(!c.vision)throw new Error('检查电路需要支持图片输入的模型。');
    const snapshot=await observe();const data=await askModel(c,ANALYZE,JSON.stringify(snapshot.info),signal,snapshot.image);
    ensureAlive(signal);renderAnalysis(data);status('检查完成。');log('完成当前画面检查。');
  });
}
$('analyze').onclick=inspect;
$('ask').onclick=()=>job('正在回答…',async signal=>{
  const c=await configured(),question=$('question').value.trim();if(!question)throw new Error('请输入接线问题。');
  const data=await askModel(c,QUERY,JSON.stringify({platform:$('platform').value,question}),signal);ensureAlive(signal);
  const out=$('answerOutput');out.hidden=false;out.replaceChildren(el('h2','接线说明'));paragraph(out,data.answer||'未返回答案。');list(out,'接线步骤',data.steps);list(out,'检查',data.checks);status('回答已生成。');
});
async function run(single) {
  await job(single?'准备执行一步…':'准备自动搭建…',async signal=>{
    const c=await configured();if(!c.vision)throw new Error('自动搭建需要支持图片输入的模型。');if(!plan)throw new Error('请先生成方案。');
    const limit=single?1:Number($('stepLimit').value);if(!Number.isInteger(limit)||limit<1||limit>200)throw new Error('操作上限需为 1–200 的整数。');
    await begin(plan.platform);
    for(let i=0;i<limit;i++){
      ensureAlive(signal);status('观察并选择操作 '+(i+1)+'/'+limit+'…','busy');const snapshot=await observe();
      const d=validateDecision(await askModel(c,ACT,JSON.stringify({platform:plan.platform,task:planTask,plan,history:history.slice(-35),current:snapshot.info}),signal,snapshot.image));ensureAlive(signal);
      if(d.status==='blocked'){log('需要处理：'+d.note);status('已暂停：'+d.note,'error');return;}
      if(d.status==='done'){log('模型报告完成：'+d.note+'\n依据：'+d.evidence.join('；'));status('模型报告完成：'+d.note+' 请核对实际仿真。');return;}
      if(repeatedAction(history,d.action))throw new Error('重复操作过多，已停止。请检查画面后再继续。');
      status(d.note,'busy');await rpc('ACT',{sessionId:session.id,observationId:snapshot.observationId,action:d.action});ensureAlive(signal);
      history.push({action:d.action,note:d.note});log(history.length+'. '+d.note+' ['+d.action.type+']');
    }
    await observe();status(single?'已执行一步。':'已执行 '+limit+' 步并暂停，请检查后继续。');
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
  status('每 60 秒检查一次；切换到 AI 设置时暂停。');
};
$('reference').onchange=async()=>{
  const file=$('reference').files[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>6*1024*1024){$('reference').value='';status('请选择不超过 6 MB 的 PNG、JPG 或 WebP 图片。','error');return;}
  const reader=new FileReader();
  reader.onload=()=>{reference={name:file.name,data:reader.result};$('referenceName').textContent=file.name;$('referenceInfo').hidden=false;};
  reader.onerror=()=>status('图片读取失败。','error');reader.readAsDataURL(file);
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
} catch(e) {status('配置读取失败：'+e.message,'error');}
