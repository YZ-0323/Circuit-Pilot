// Serialized by chrome.scripting into the isolated world. No page internals.
export function observeDOM() {
  const width = innerWidth, height = innerHeight;
  const visible = el => {
    const r=el.getBoundingClientRect(), s=getComputedStyle(el);
    return r.width>0 && r.height>0 && r.bottom>0 && r.right>0 && r.top<height && r.left<width && s.visibility!=='hidden' && s.display!=='none';
  };
  const box = el => {
    const r=el.getBoundingClientRect();
    return {x:Math.max(0,Math.min(1,(r.x+r.width/2)/width)),y:Math.max(0,Math.min(1,(r.y+r.height/2)/height)),width:r.width/width,height:r.height/height};
  };
  const selectors='button,input,textarea,select,[role="button"],[role="textbox"],[role="menuitem"],[contenteditable="true"],[aria-label],[data-pin-name],svg title';
  const elements = [...document.querySelectorAll(selectors)].filter(el=>el.type!=='password' && el.type!=='hidden' && visible(el)).slice(0,220).map(el=>({
    tag:el.tagName.toLowerCase(),role:el.getAttribute('role')||'',
    label:(el.getAttribute('aria-label')||el.getAttribute('title')||el.getAttribute('placeholder')||el.getAttribute('data-pin-name')||el.innerText||el.textContent||'').trim().slice(0,180),
    ...box(el)
  }));
  const focus=document.activeElement;
  const editable=!!focus && !focus.disabled && !focus.readOnly && (focus.isContentEditable || ['TEXTAREA','INPUT'].includes(focus.tagName));
  const sensitive=!!focus && (focus.type==='password' || /password|one-time-code|cc-number/.test(focus.autocomplete||''));
  return {
    url:location.href,title:document.title,viewport:{width,height,dpr:devicePixelRatio,scrollX,scrollY},elements,
    visibleText:(document.body?.innerText||'').slice(0,14000),
    canvasCount:document.querySelectorAll('canvas,svg').length,
    focus:{editable:editable&&!sensitive,tag:focus?.tagName||'',label:focus?.getAttribute('aria-label')||''}
  };
}
