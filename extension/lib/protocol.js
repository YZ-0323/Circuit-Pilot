export function isEditorUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && ['www.tinkercad.com', 'tinkercad.com'].includes(u.hostname)
      && /^\/things\/[^/]+\/editel\/?$/.test(u.pathname);
  } catch { return false; }
}

export function normalizeEndpoint(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { throw new Error('Enter a complete http:// or https:// API endpoint.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash)
    throw new Error('API endpoints must use HTTP(S) without credentials, query parameters, or fragments.');
  const h = u.hostname;
  const octets = /^\d+\.\d+\.\d+\.\d+$/.test(h) ? h.split('.').map(Number) : null;
  const privateIp = octets && octets.every(n=>n>=0&&n<=255) && (octets[0]===127 || octets[0]===10
    || (octets[0]===192&&octets[1]===168) || (octets[0]===172&&octets[1]>=16&&octets[1]<=31));
  const local = ['localhost','[::1]'].includes(h) || privateIp;
  if (u.protocol === 'http:' && !local) throw new Error('Use HTTPS for remote APIs. HTTP is allowed only for localhost or LAN models.');
  let path = u.pathname.replace(/\/+$/, '');
  if (path.endsWith('/chat/completions')) path = path.slice(0, -17);
  if (!path) path = '/v1';
  return { base: u.origin + path, chat: u.origin + path + '/chat/completions', models: u.origin + path + '/models', origin: u.origin + '/*' };
}

export function parseObject(text) {
  if (typeof text !== 'string' || text.length > 100000) throw new Error('Model output is empty or too long.');
  let cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let value;
  try { value = JSON.parse(cleaned); } catch { throw new Error('The model did not return valid JSON. Retry or use a model that follows structured output instructions.'); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('The model must return one JSON object.');
  return value;
}

const str = (v, name, max=1200) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Error(`Invalid ${name}.`);
  return v;
};

export function validatePlan(p) {
  str(p.title, 'plan title', 180);
  str(p.summary, 'plan summary', 5000);
  if (!Array.isArray(p.parts) || p.parts.length > 80 || !p.parts.length) throw new Error('Invalid component list.');
  const ids = new Set();
  for (const part of p.parts) {
    str(part.id, 'component ID', 50); str(part.name, 'component name', 120);
    if (ids.has(part.id)) throw new Error('Duplicate component ID.');
    ids.add(part.id);
    if (part.value !== undefined && typeof part.value !== 'string') throw new Error('Component values must be strings.');
  }
  if (!Array.isArray(p.wires) || p.wires.length > 240) throw new Error('Invalid wire list.');
  for (const w of p.wires) {
    for (const k of ['from','to']) {
      if (!w[k] || !ids.has(w[k].part)) throw new Error('A wire references a missing component.');
      str(w[k].pin, 'pin', 120);
    }
    if (w.from.part === w.to.part && w.from.pin === w.to.pin) throw new Error('A wire cannot connect a pin to itself.');
  }
  if (!Array.isArray(p.steps) || !p.steps.length || p.steps.length > 100) throw new Error('Invalid build steps.');
  p.steps.forEach(s => str(s, 'step', 2500));
  if (p.code !== undefined && typeof p.code !== 'string') throw new Error('Code must be a string.');
  if ((p.code?.length || 0) > 20000) throw new Error('Program code is too long.');
  if (!Array.isArray(p.checks) || !p.checks.length) throw new Error('The plan has no verification checks.');
  p.checks.forEach(s => str(s, 'verification check', 1500));
  return p;
}

const KEYS = new Set(['Enter','Escape','Tab','Backspace','Delete','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Control+A','Control+Z','Control+Shift+Z','Control+Y','r','R']);
export function validateAction(a) {
  if (!a || typeof a !== 'object') throw new Error('Invalid action format.');
  const point = p => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)
      throw new Error('Coordinates must use viewport fractions between 0 and 1.');
  };
  switch(a.type) {
    case 'click': case 'double_click': case 'hover': point(a); break;
    case 'drag': point(a.from); point(a.to); break;
    case 'type': str(a.text, 'input text', 20000); break;
    case 'key': if (!KEYS.has(a.key)) throw new Error('Unsupported key.'); break;
    case 'scroll': point(a); if (!Number.isFinite(a.dy) || Math.abs(a.dy)>1000) throw new Error('Invalid scroll distance.'); break;
    case 'wait': if (!Number.isInteger(a.ms) || a.ms<100 || a.ms>3000) throw new Error('Wait duration must be 100-3000 ms.'); break;
    default: throw new Error(`Action not allowed: ${a.type}`);
  }
  return a;
}

export function validateDecision(d) {
  if (!['action','done','blocked'].includes(d.status)) throw new Error('Invalid model status.');
  str(d.note, 'action note', 3000);
  if (d.status === 'action') validateAction(d.action);
  if (d.status === 'done') {
    if (!Array.isArray(d.evidence) || d.evidence.length < 1) throw new Error('The model claimed completion without visual evidence.');
    d.evidence.forEach(s=>str(s, 'verification evidence', 2000));
  }
  return d;
}

export function repeatedAction(history, action) {
  const signature = JSON.stringify(action);
  return history.slice(-3).filter(h => JSON.stringify(h.action) === signature).length === 3;
}
