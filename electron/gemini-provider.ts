import { consumeGeminiStream, toGeminiRequest, type GeminiRequest } from '../shared/gemini-provider'
export interface GeminiTransportOptions { apiKey:string;request:GeminiRequest;signal?:AbortSignal;fetchImpl?:typeof fetch;onTextDelta?:(delta:string)=>void }
/** Native Gemini streaming transport; API credentials are never placed in the URL. */
export async function streamGemini(options:GeminiTransportOptions){
 const model=options.request.model.trim()
 if(!/^[a-zA-Z0-9._-]{1,200}$/u.test(model))throw new Error('Enter a valid Gemini model identifier.')
 const response=await(options.fetchImpl??fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,{method:'POST',headers:{'content-type':'application/json',accept:'text/event-stream','x-goog-api-key':options.apiKey},body:JSON.stringify(toGeminiRequest(options.request)),signal:options.signal,redirect:'error'})
 if(!response.ok){let detail='';try{detail=(await response.text()).slice(0,1000).replaceAll(options.apiKey,'[redacted]')}catch{/* no body */}throw new Error(`Gemini request failed (${response.status}).${detail?` ${detail}`:''}`)}
 if(!response.body)throw new Error('Gemini response did not include a streaming body.')
 return consumeGeminiStream(response.body,options.onTextDelta)
}
