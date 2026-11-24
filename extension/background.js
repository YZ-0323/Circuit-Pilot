import {createDriver} from './lib/driver.js';
const driver=createDriver(chrome);
chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(()=>{});

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (sender.id!==chrome.runtime.id || sender.url!==chrome.runtime.getURL('panel.html')) return;
  const route=async()=>{
    switch(message.type) {
      case 'BEGIN': return driver.begin(message.tabId);
      case 'OBSERVE': return driver.observe(message.sessionId);
      case 'ACT': return driver.act(message.sessionId,message.observationId,message.action);
      case 'STOP': await driver.stop(); return {stopped:true};
      default: throw new Error('Unknown request.');
    }
  };
  route().then(data=>respond({ok:true,data}),e=>respond({ok:false,error:e.message}));
  return true;
});
const notify=reason=>chrome.runtime.sendMessage({type:'PILOT_STOPPED',reason}).catch(()=>{});
chrome.debugger.onDetach.addListener(source=>{if(driver.current?.tabId===source.tabId){driver.detached(source.tabId);notify('Debugger disconnected.');}});
chrome.tabs.onRemoved.addListener(tabId=>{if(driver.current?.tabId===tabId) {driver.detached(tabId);notify('Circuit tab closed.');}});
chrome.tabs.onUpdated.addListener((tabId,change)=>{
  const s=driver.current;
  if(s?.tabId===tabId && (change.status==='loading' || (change.url && change.url!==s.url))) {driver.stop();notify('Automation stopped because the page navigated.');}
});
chrome.tabs.onActivated.addListener(info=>{if(driver.current && driver.current.tabId!==info.tabId) {driver.stop();notify('Automation stopped because the active tab changed.');}});
chrome.windows.onFocusChanged.addListener(windowId=>{if(windowId===chrome.windows.WINDOW_ID_NONE && driver.current) {driver.stop();notify('Automation stopped because the browser lost focus.');}});
chrome.commands.onCommand.addListener(name=>{if(name==='stop-pilot'){driver.stop();notify('Stopped by keyboard shortcut.');}});
chrome.runtime.onConnect.addListener(port=>{
  if(port.name==='pilot-panel') port.onDisconnect.addListener(()=>{driver.stop();});
});
