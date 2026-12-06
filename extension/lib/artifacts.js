import {validatePlan} from './protocol.js';

export const WOKWI_PINS = {
  'wokwi-arduino-uno': [...Array.from({length:14},(_,i)=>String(i)), ...Array.from({length:6},(_,i)=>`A${i}`), 'GND.1','GND.2','GND.3','5V','VIN','3.3V','IOREF','AREF','RESET'],
  'wokwi-led': ['A','C'],
  'wokwi-resistor': ['1','2'],
  'wokwi-potentiometer': ['VCC','SIG','GND'],
  'wokwi-slide-potentiometer': ['VCC','SIG','GND'],
  'wokwi-pushbutton': ['1.l','1.r','2.l','2.r'],
};
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const xml = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const color = wire => wire.color || '#149cdb';
export const endpointLabel = endpoint => `${endpoint.part} · ${endpoint.pin}`;

export function buildWokwiDiagram(plan) {
  validatePlan(plan);
  if (plan.platform !== 'wokwi') throw new Error('Generate a Wokwi plan before exporting diagram.json.');
  const parts = plan.parts.map((part,i)=>{
    const w = part.wokwi;
    if (!record(w) || !/^(?:wokwi|board)-[a-z0-9-]+$/.test(w.type || '')) throw new Error(`${part.id} is missing a valid Wokwi part type. Generate a new plan.`);
    if (!record(w.attrs) || Object.entries(w.attrs).some(([k,v])=> !/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(k) || typeof v !== 'string' || v.length > 500)) throw new Error(`${part.id} has invalid Wokwi attributes.`);
    for (const key of ['left','top','rotate']) if (w[key] !== undefined && (!Number.isFinite(w[key]) || Math.abs(w[key]) > 20000)) throw new Error(`${part.id} has invalid layout coordinates.`);
    return {id:part.id,type:w.type,left:w.left ?? (i%4)*220,top:w.top ?? Math.floor(i/4)*240,rotate:w.rotate ?? 0,attrs:{...w.attrs}};
  });
  const byId = new Map(parts.map(p=>[p.id,p]));
  const seen = new Set();
  const connections = plan.wires.map(w=>{
    const pins = [w.from,w.to].map(e=>{
      if (typeof e.wokwiPin !== 'string' || !/^[A-Za-z0-9_.+-]{1,80}$/.test(e.wokwiPin)) throw new Error(`${endpointLabel(e)} is missing a Wokwi pin mapping.`);
      const known = WOKWI_PINS[byId.get(e.part).type];
      if (known && !known.includes(e.wokwiPin)) throw new Error(`${e.part}:${e.wokwiPin} is not a valid Wokwi pin.`);
      return `${e.part}:${e.wokwiPin}`;
    });
    const signature = [...pins].sort().join('|');
    if (pins[0] === pins[1] || seen.has(signature)) throw new Error('Wokwi connections contain duplicate or self-connected pins.');
    seen.add(signature);
    if (w.route !== undefined && (!Array.isArray(w.route) || w.route.length > 30 || w.route.filter(s=>s==='*').length > 1 || w.route.some(s=>typeof s !== 'string' || !/^(?:\*|[vh]-?\d{1,5}(?:\.\d{1,3})?)$/.test(s)))) throw new Error('Invalid Wokwi wire route.');
    return [...pins,color(w),w.route || []];
  });
  return {version:1,author:'Circuit Pilot',editor:'wokwi',parts,connections};
}

export function diagramWarnings(plan) {
  if (plan.platform !== 'wokwi') return [];
  const unknown = [...new Set(plan.parts.map(p=>p.wokwi?.type).filter(type=>!WOKWI_PINS[type]))];
  return unknown.length ? [`Verify pins in Wokwi for these part types: ${unknown.join(', ')}`] : [];
}

function csv(rows) {
  return '\uFEFF' + rows.map(row=>row.map(value=>{
    let s = String(value ?? '');
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g,'""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
export function partsCsv(plan) {
  validatePlan(plan);
  return csv([['Part ID','Component','Value','Quantity','Wokwi type'],...plan.parts.map(p=>[p.id,p.name,p.value || '',1,p.wokwi?.type || ''])]);
}
export function wiringCsv(plan) {
  validatePlan(plan);
  return csv([['Wire','Source part','Source pin','Target part','Target pin','Color','Notes','Wokwi source','Wokwi target'],...plan.wires.map((w,i)=>[`W${i+1}`,w.from.part,w.from.pin,w.to.part,w.to.pin,color(w),w.note || '',w.from.wokwiPin || '',w.to.wokwiPin || ''])]);
}

function lines(value, limit=25) {
  const result=[]; let line='',width=0;
  for (const c of String(value)) {
    const n = c.charCodeAt(0)>255 ? 2 : 1;
    if (width+n>limit) {result.push(line);line='';width=0;}
    line+=c;width+=n;
  }
  if (line) result.push(line);
  return result;
}
function svgText(text,x,y,fill='#133a64',size=15,limit=32) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}">${lines(text,limit).map((line,i)=>`<tspan x="${x}" dy="${i?21:0}">${xml(line)}</tspan>`).join('')}</text>`;
}
export function wiringSvg(plan) {
  validatePlan(plan);
  const byId = new Map(plan.parts.map(p=>[p.id,p]));
  let y=112;
  const rows=plan.wires.map((wire,i)=>{
    const from=byId.get(wire.from.part),to=byId.get(wire.to.part);
    const a=`${from.id} · ${from.name}`,b=`${to.id} · ${to.name}`;
    const nameHeight=Math.max(lines(a,32).length,lines(b,32).length)*21;
    const pinHeight=Math.max(lines(wire.from.pin,32).length,lines(wire.to.pin,32).length)*21;
    const noteHeight=wire.note?lines(wire.note,108).length*21+12:0;
    const height=Math.max(108,nameHeight+pinHeight+34)+noteHeight;
    const center=y+Math.floor((height-noteHeight)/2),end=y+height;
    const row=`<g id="W${i+1}"><rect x="24" y="${y}" width="912" height="${height}" rx="12" fill="#fff" stroke="#d7e8f5"/>
      ${svgText(a,44,y+28)}${svgText(b,660,y+28)}
      ${svgText(wire.from.pin,44,y+nameHeight+36,'#176bb5',15)}${svgText(wire.to.pin,660,y+nameHeight+36,'#176bb5',15)}
      <path d="M320 ${center} H640" stroke="#c7d7e6" stroke-width="7" fill="none"/><path d="M320 ${center} H640" stroke="${xml(color(wire))}" stroke-width="4" fill="none"/>
      <circle cx="320" cy="${center}" r="6" fill="#fff" stroke="#133a64" stroke-width="2"/><circle cx="640" cy="${center}" r="6" fill="#fff" stroke="#133a64" stroke-width="2"/>
      ${svgText(`W${i+1}`,456,center-16,'#133a64',16)}${svgText(color(wire),442,center+29,'#536c86',13)}
      ${wire.note?svgText(wire.note,44,end-noteHeight+16,'#536c86',13,108):''}</g>`;
    y=end+12;return row;
  });
  if (!rows.length) {rows.push(svgText('No external wires needed.',36,y+30));y+=70;}
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${y+24}" viewBox="0 0 960 ${y+24}" role="img" aria-labelledby="title desc"><title id="title">${xml(plan.title)} · Wiring diagram</title><desc id="desc">Each wire shows its components and pins. Numbers match the connections table. Matching pin names identify the same connection point, not physical positions.</desc><rect width="100%" height="100%" fill="#f0f7ff"/><g font-family="Segoe UI, Microsoft YaHei, sans-serif">${svgText('Wire-by-wire diagram',30,42,'#133a64',24)}${svgText('Connect by wire number · Matching pin names identify the same point · Check positions in the editor',30,76,'#536c86',14,120)}${rows.join('')}</g></svg>`;
}

export function artifactFiles(plan,task='') {
  validatePlan(plan);
  const json = value=>JSON.stringify(value,null,2)+'\n';
  const files = [
    {name:'circuit-plan.json',type:'application/json',content:json({version:2,platform:plan.platform,task,plan})},
    {name:'wiring.svg',type:'image/svg+xml',content:wiringSvg(plan)},
    {name:'parts.csv',type:'text/csv',content:partsCsv(plan)},
    {name:'wiring.csv',type:'text/csv',content:wiringCsv(plan)},
    {name:'instructions.md',type:'text/markdown',content:`# ${plan.title}\n\n${plan.summary}\n\n## Build steps\n\n${plan.steps.map((s,i)=>`${i+1}. ${s}`).join('\n')}\n\n## Checks\n\n${[...plan.checks,...diagramWarnings(plan)].map(s=>`- ${s}`).join('\n')}\n\nThis is a wire-by-wire pin diagram, not an editor screenshot. Verify actual pins against the connections table.\n${plan.platform==='wokwi'?'Add diagram.json and the code to the same Wokwi project. Include libraries.txt when provided.':'In Tinkercad, place the listed parts, connect them using wiring.svg / wiring.csv, and paste the code into the text editor.'}\nThe generated result has not been verified in a live simulation.\n`},
  ];
  if (plan.code?.trim()) files.push({name:plan.codeFilename || 'sketch.ino',type:'text/plain',content:plan.code});
  if (plan.libraries?.length) files.push({name:'libraries.txt',type:'text/plain',content:plan.libraries.join('\n')+'\n'});
  if (plan.platform==='wokwi') files.push({name:'diagram.json',type:'application/json',content:json(buildWokwiDiagram(plan))});
  return files;
}

export function zipFiles(files) {
  const encoder=new TextEncoder(),local=[],central=[];let offset=0;
  const header=(size)=>{const data=new Uint8Array(size);return [data,new DataView(data.buffer)];};
  for (const file of files) {
    const name=encoder.encode(file.name),data=encoder.encode(file.content);
    let crc=0xffffffff;
    for (const byte of data) {crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    crc=(crc^0xffffffff)>>>0;
    const [lh,l]=header(30);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,name.length,true);
    const [ch,c]=header(46);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
    local.push(lh,name,data);central.push(ch,name);offset+=lh.length+name.length+data.length;
  }
  const centralSize=central.reduce((n,b)=>n+b.length,0),[end,e]=header(22);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
