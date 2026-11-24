import { normalizeEndpoint } from './protocol.js';

export async function requestModel(config, messages, {signal, fetchImpl=fetch}={}) {
  if (!config.model?.trim()) throw new Error('Enter a model ID first.');
  const endpoint = normalizeEndpoint(config.baseUrl);
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, {once:true});
  const timeout = setTimeout(()=>controller.abort(new Error('Model request timed out.')), (config.timeout || 180)*1000);
  try {
    const headers = {'Content-Type':'application/json'};
    if (config.apiKey?.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    const body = {model:config.model.trim(), messages, stream:false};
    if (config.jsonMode) body.response_format = {type:'json_object'};
    // No temperature/max_tokens defaults: some reasoning models reject them.
    const response = await fetchImpl(endpoint.chat, {method:'POST', headers, body:JSON.stringify(body), signal:controller.signal, redirect:'error', credentials:'omit', cache:'no-store'});
    if (!response.ok) {
      const hints = {401:'API key is invalid or missing',403:'Access denied; check permissions or the local service Origin settings',404:'Endpoint or model not found',429:'Quota exceeded or rate limit reached',400:'Unsupported request format; check image support or disable JSON mode'};
      throw new Error(`API ${response.status}: ${hints[response.status] || 'Model service returned an error'}.`);
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    const result = typeof content === 'string' ? content : Array.isArray(content) ? content.map(x=>x.text||'').join('\n') : '';
    if (!result.trim()) throw new Error('The model returned empty content. Check Chat Completions support.');
    if (data.choices?.[0]?.finish_reason === 'length') throw new Error('Model output was truncated. Increase the server output limit and retry.');
    return result;
  } catch(e) {
    if (controller.signal.aborted) throw new Error(signal?.aborted ? 'Stopped.' : 'Model request timed out. Check the service or increase the timeout.');
    if (e instanceof TypeError) throw new Error('Cannot connect to the model. Check service availability, endpoint permissions, CORS/Origin, and Chrome local network access settings.');
    throw e;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}

export async function listModels(config, {signal, fetchImpl=fetch}={}) {
  const {models} = normalizeEndpoint(config.baseUrl);
  const headers = config.apiKey?.trim() ? {Authorization:`Bearer ${config.apiKey.trim()}`} : {};
  const timeout = AbortSignal.timeout(20000);
  const response = await fetchImpl(models, {headers, signal:signal ? AbortSignal.any([signal,timeout]) : timeout, redirect:'error',credentials:'omit'});
  if (!response.ok) throw new Error(`Model list API returned ${response.status}. Enter a model ID manually.`);
  const data = await response.json();
  const ids = data.data?.map(x=>x.id).filter(x=>typeof x==='string');
  if (!ids?.length) throw new Error('No models returned. Load a model in the local service or enter its ID manually.');
  return ids;
}

export function userMessage(text, image) {
  return {role:'user',content:image ? [{type:'text',text},{type:'image_url',image_url:{url:image}}] : text};
}
