import {isEditorUrl, validateAction} from './protocol.js';
import {observeDOM} from './observer.js';

const sleep = ms => new Promise(r=>setTimeout(r,ms));
export function createDriver(api, {delay=sleep, now=Date.now}={}) {
  let session=null;
  const cancelled = () => new Error('Automation stopped. Start again to continue.');
  const raw = (s,method,params={})=>api.debugger.sendCommand({tabId:s.tabId},method,params);
  async function guard(s) {
    if (session!==s || s.cancelled) throw cancelled();
    const tab=await api.tabs.get(s.tabId);
    const win=await api.windows.get(tab.windowId);
    if (!tab.active || !win.focused || tab.url!==s.url || !isEditorUrl(tab.url)) throw new Error('The page, tab, or window changed. Operation cancelled.');
    if (session!==s || s.cancelled) throw cancelled();
  }
  async function command(s, method, params={}) { await guard(s); return raw(s,method,params); }
  async function dom(s) {
    await guard(s);
    const results=await api.scripting.executeScript({target:{tabId:s.tabId},func:observeDOM});
    await guard(s);
    const info=results[0]?.result;
    if (!info || info.url!==s.url || info.viewport.width<100 || info.viewport.height<100) throw new Error('Could not read the current editor viewport.');
    return info;
  }
  async function release(s) {
    if (s.mouseDown) {
      try { await raw(s,'Input.dispatchMouseEvent',{type:'mouseReleased',x:s.mouse?.x||0,y:s.mouse?.y||0,button:'left',buttons:0,clickCount:1}); } catch {}
      s.mouseDown=false;
    }
    for (const key of s.heldKeys || []) {
      try { await raw(s,'Input.dispatchKeyEvent',{type:'keyUp',...key,modifiers:0}); } catch {}
    }
    s.heldKeys=[];
  }
  async function stop() {
    const s=session;
    if (!s) return;
    s.cancelled=true; session=null;
    await release(s);
    try { await api.debugger.detach({tabId:s.tabId}); } catch {}
  }
  async function begin(tabId) {
    await stop();
    const tab=await api.tabs.get(tabId);
    if (!isEditorUrl(tab.url)) throw new Error('Open a Tinkercad circuit editor page with a URL ending in /editel.');
    const s={id:crypto.randomUUID(),tabId,url:tab.url,sequence:0,heldKeys:[],mouseDown:false,cancelled:false};
    session=s;
    try {
      await guard(s);
      await api.debugger.attach({tabId},'1.3');
      s.attached=true;
      await guard(s);
      return {id:s.id,tabId,url:s.url};
    } catch(e) {
      if (session===s) await stop();
      else if (s.attached) { try { await api.debugger.detach({tabId}); } catch {} }
      throw new Error(e.message.includes('Another debugger') ? 'Debugger connection is in use. Close DevTools for this tab and retry.' : e.message);
    }
  }
  function get(id) { if (!session || session.id!==id) throw cancelled(); return session; }
  async function observe(id) {
    const s=get(id), info=await dom(s);
    const shot=await command(s,'Page.captureScreenshot',{format:'jpeg',quality:85,fromSurface:true,captureBeyondViewport:false});
    const after=await dom(s);
    if (info.viewport.width!==after.viewport.width || info.viewport.height!==after.viewport.height) throw new Error('Window size changed during capture. Observe again.');
    const observationId=`${s.id}:${++s.sequence}`;
    s.last={id:observationId,time:now(),viewport:info.viewport};
    return {observationId,image:`data:image/jpeg;base64,${shot.data}`,info};
  }
  async function act(id, observationId, input) {
    const s=get(id), a=validateAction(input);
    if (s.busy) throw new Error('The previous action is still running.');
    if (!s.last || s.last.id!==observationId || now()-s.last.time>300000) throw new Error('Observation expired. Capture the viewport again.');
    const view=s.last.viewport; s.last=null; s.busy=true;
    const pixel = p => ({x:Math.min(view.width-1,Math.round(p.x*view.width)),y:Math.min(view.height-1,Math.round(p.y*view.height))});
    const mouse = async (type,p,extra={}) => {
      s.mouse=p;
      if(type==='mousePressed')s.mouseDown=true;
      const result=await command(s,'Input.dispatchMouseEvent',{type,...p,...extra});
      if(type==='mouseReleased')s.mouseDown=false;
      return result;
    };
    try {
      const current=await dom(s);
      if (current.viewport.width!==view.width || current.viewport.height!==view.height || current.viewport.scrollX!==view.scrollX || current.viewport.scrollY!==view.scrollY) throw new Error('Viewport layout changed. Observe again.');
      if (a.type==='click' || a.type==='double_click') {
        const p=pixel(a);
        await mouse('mouseMoved',p);
        for(let n=1;n<=(a.type==='double_click'?2:1);n++) {
          await mouse('mousePressed',p,{button:'left',buttons:1,clickCount:n});
          await mouse('mouseReleased',p,{button:'left',buttons:0,clickCount:n});
        }
      } else if(a.type==='hover') await mouse('mouseMoved',pixel(a));
      else if(a.type==='drag') {
        const from=pixel(a.from),to=pixel(a.to);
        await mouse('mouseMoved',from);
        await mouse('mousePressed',from,{button:'left',buttons:1,clickCount:1});
        for(let i=1;i<=18;i++) {
          await delay(25);
          await mouse('mouseMoved',{x:from.x+(to.x-from.x)*i/18,y:from.y+(to.y-from.y)*i/18},{button:'left',buttons:1});
        }
        await mouse('mouseReleased',to,{button:'left',buttons:0,clickCount:1});
      } else if(a.type==='type') {
        if (!current.focus.editable) throw new Error('No editable text field is focused. Text input refused.');
        await command(s,'Input.insertText',{text:a.text});
      } else if(a.type==='key') {
        const tokens=a.key.split('+'),key=tokens.pop();
        const modifierDefs={Control:{key:'Control',code:'ControlLeft',windowsVirtualKeyCode:17,bit:2},Shift:{key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,bit:8}};
        const keyMap={Enter:13,Escape:27,Tab:9,Backspace:8,Delete:46,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40};
        let modifiers=0;
        for(const name of tokens) {
          const {bit,...def}=modifierDefs[name]; modifiers|=bit; s.heldKeys.push(def);
          await command(s,'Input.dispatchKeyEvent',{type:'rawKeyDown',...def,modifiers});
        }
        const def={key:key.length===1?key.toLowerCase():key,code:key.length===1?'Key'+key.toUpperCase():key,windowsVirtualKeyCode:keyMap[key]||key.toUpperCase().charCodeAt(0)};
        s.heldKeys.push(def);
        const text=key.length===1 && !tokens.length ? key : key==='Enter' && !tokens.length ? '\r' : undefined;
        await command(s,'Input.dispatchKeyEvent',{type:text?'keyDown':'rawKeyDown',...def,modifiers,...(text?{text,unmodifiedText:text}:{})});
        await command(s,'Input.dispatchKeyEvent',{type:'keyUp',...def,modifiers});
        s.heldKeys.pop();
        for(const name of tokens.reverse()) {
          const {bit,...def}=modifierDefs[name];modifiers&=~bit;
          await command(s,'Input.dispatchKeyEvent',{type:'keyUp',...def,modifiers});s.heldKeys.pop();
        }
      } else if(a.type==='scroll') await mouse('mouseWheel',pixel(a),{deltaX:0,deltaY:a.dy});
      else if(a.type==='wait') await delay(a.ms);
      await delay(a.type==='hover'?650:450);
      await guard(s);
      return {performed:true};
    } catch(e) { await release(s); throw e; }
    finally {s.busy=false;}
  }
  function detached(tabId) { if(session?.tabId===tabId) {session.cancelled=true;session=null;} }
  return {begin,observe,act,stop,detached,get current(){return session?{tabId:session.tabId,id:session.id,url:session.url}:null;}};
}
