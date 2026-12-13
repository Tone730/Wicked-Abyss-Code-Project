import type { ContentBlock } from './types'
export interface GeminiRequest { model: string; system: string; messages: Array<{ role: 'user' | 'assistant'; content: ContentBlock[] }>; tools?: Array<{ name: string; description: string; input_schema: Record<string, unknown> }>; maxTokens: number }
export interface GeminiResult { content: ContentBlock[]; stopReason: string; usage: { input: number; output: number } }
type Part = Record<string, unknown>
type Chunk = { candidates?: Array<{ content?: { parts?: Array<{ text?: string; functionCall?: { name?: string; args?: unknown } }> }; finishReason?: string }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }
export function toGeminiRequest(request: GeminiRequest): Record<string, unknown> {
 const contents: Array<{role:'user'|'model';parts:Part[]}> = []
 for (const message of request.messages) {
  const parts:Part[]=[]
  for (const block of message.content) {
   if(block.type==='text'&&block.text) parts.push({text:block.text})
   else if(block.type==='image') parts.push({inlineData:{mimeType:block.source.media_type,data:block.source.data}})
   else if(block.type==='tool_use') parts.push({functionCall:{name:block.name,args:block.input}})
   else if(block.type==='tool_result') {
    const prior=request.messages.flatMap(m=>m.content).find((item):item is Extract<ContentBlock,{type:'tool_use'}>=>item.type==='tool_use'&&item.id===block.tool_use_id)
    if(prior){const responseText=block.content.filter((item):item is Extract<ContentBlock,{type:'text'}>=>item.type==='text').map(item=>item.text).join('\n');parts.push({functionResponse:{name:prior.name,response:{content:responseText,isError:Boolean(block.is_error)}}})}
   }
  }
  if(!parts.length) continue
  const role=message.role==='assistant'?'model':'user', previous=contents.at(-1)
  if(previous?.role===role) previous.parts.push(...parts); else contents.push({role,parts})
 }
 while(contents[0]?.role==='model') contents.shift()
 return {contents,systemInstruction:{parts:[{text:request.system}]},generationConfig:{maxOutputTokens:request.maxTokens},...(request.tools?.length?{tools:[{functionDeclarations:request.tools.map(tool=>({name:tool.name,description:tool.description,parameters:tool.input_schema}))}]}:{})}
}
export async function consumeGeminiStream(stream:ReadableStream<Uint8Array>,onTextDelta?:(delta:string)=>void):Promise<GeminiResult>{
 const reader=stream.getReader(),decoder=new TextDecoder();let buffer='',text='',finishReason='end_turn',input=0,output=0,stopped=false
 const calls=new Map<number,{name:string;args:unknown}>()
 const processFrame=(frame:string)=>{
  const data=frame.split(/\r?\n/u).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n')
  if(!data||data==='[DONE]'){if(data==='[DONE]')stopped=true;return}
  let chunk:Chunk;try{chunk=JSON.parse(data) as Chunk}catch{throw new Error('Gemini returned malformed streaming data.')}
  input=chunk.usageMetadata?.promptTokenCount??input;output=chunk.usageMetadata?.candidatesTokenCount??output
  const candidate=chunk.candidates?.[0]
  if(candidate?.finishReason)finishReason=candidate.finishReason==='STOP'?'end_turn':candidate.finishReason==='MAX_TOKENS'?'max_tokens':candidate.finishReason.toLowerCase()
  for(const part of candidate?.content?.parts??[]){if(typeof part.text==='string'&&part.text){text+=part.text;onTextDelta?.(part.text)}if(part.functionCall?.name)calls.set(calls.size,{name:part.functionCall.name,args:part.functionCall.args??{}})}
 }
 try{
  while(!stopped){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let match:RegExpExecArray|null
   while((match=/\r?\n\r?\n/u.exec(buffer))){const frame=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);processFrame(frame);if(stopped)break}
  }
  buffer+=decoder.decode();if(!stopped&&buffer.trim())processFrame(buffer)
 }finally{reader.releaseLock()}
 const content:ContentBlock[]=[];if(text)content.push({type:'text',text});let index=0
 for(const call of calls.values()){let args:Record<string,unknown>={};if(call.args&&typeof call.args==='object'&&!Array.isArray(call.args))args=call.args as Record<string,unknown>;else if(typeof call.args==='string'){try{const parsed:unknown=JSON.parse(call.args);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))args=parsed as Record<string,unknown>;else args={__invalid_json:call.args}}catch{args={__invalid_json:call.args}}}content.push({type:'tool_use',id:'gemini-call-'+Date.now()+'-'+index++,name:call.name,input:args})}
 return {content,stopReason:calls.size?'tool_use':finishReason,usage:{input,output}}
}
