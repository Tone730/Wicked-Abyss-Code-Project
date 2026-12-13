import test from 'node:test'
import assert from 'node:assert/strict'
import {consumeGeminiStream,toGeminiRequest} from '../shared/gemini-provider.ts'
import {streamGemini} from './gemini-provider.ts'
test('maps multimodal content and function call responses',()=>{
 const request=toGeminiRequest({model:'gemini-2.5-flash',system:'sys',messages:[
  {role:'user',content:[{type:'text',text:'look'},{type:'image',source:{type:'base64',media_type:'image/png',data:'abc'}}]},
  {role:'assistant',content:[{type:'tool_use',id:'c1',name:'read_file',input:{path:'a'},providerSignature:'opaque-sig'}]},
  {role:'user',content:[{type:'tool_result',tool_use_id:'c1',content:[{type:'text',text:'done'}]}]},
 ],tools:[{name:'read_file',description:'read',input_schema:{type:'object'}}],maxTokens:123})
 assert.equal(request.contents[0].parts[1].inlineData.mimeType,'image/png')
 assert.equal(request.contents[1].parts[0].functionCall.name,'read_file');assert.equal(request.contents[1].parts[0].thoughtSignature,'opaque-sig')
 assert.equal(request.contents[2].parts[0].functionResponse.name,'read_file')
 assert.equal(request.tools[0].functionDeclarations[0].name,'read_file')
})
test('parses text, function calls, usage and finish reason from SSE',async()=>{
 const seen=[],payload='data: {"candidates":[{"content":{"parts":[{"text":"hello "}]}}]}\n\n'+'data: {"candidates":[{"content":{"parts":[{"text":"world"},{"functionCall":{"name":"search","args":{"q":"x"}},"thoughtSignature":"opaque-sig"}]}}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":5}}\n\n'+'data: {"candidates":[{"finishReason":"STOP"}]}\n\n'
 const bytes=new TextEncoder().encode(payload),stream=new ReadableStream({start(c){c.enqueue(bytes.slice(0,27));c.enqueue(bytes.slice(27));c.close()}})
 const result=await consumeGeminiStream(stream,value=>seen.push(value))
 assert.equal(seen.join(''),'hello world');assert.equal(result.content[1].name,'search');assert.deepEqual(result.content[1].input,{q:'x'});assert.equal(result.content[1].providerSignature,'opaque-sig');assert.deepEqual(result.usage,{input:4,output:5});assert.equal(result.stopReason,'tool_use')
})
test('keeps API key in header and redacts errors',async()=>{
 let captured
 const result=await streamGemini({apiKey:'secret-gemini-key',request:{model:'gemini-2.5-flash',system:'s',messages:[{role:'user',content:[{type:'text',text:'hi'}]}],maxTokens:20},fetchImpl:async(url,init)=>{captured={url:String(url),init};return new Response('data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n\n',{status:200})}})
 assert.equal(captured.init.headers['x-goog-api-key'],'secret-gemini-key');assert.equal(new URL(captured.url).searchParams.has('key'),false);assert.equal(captured.init.redirect,'error');assert.equal(result.content[0].text,'ok')
 await assert.rejects(()=>streamGemini({apiKey:'secret-gemini-key',request:{model:'gemini-2.5-flash',system:'',messages:[],maxTokens:20},fetchImpl:async()=>new Response('bad secret-gemini-key',{status:401})}),error=>!error.message.includes('secret-gemini-key')&&error.message.includes('[redacted]'))
})
