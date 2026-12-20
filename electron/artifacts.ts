/**
 * Strip reasoning/control-token artifacts some models leak into replies
 * (e.g. "[@odix] hey lewis..." from OVHcloud Qwen). Only well-known control
 * tokens are removed; normal text, names from the user's own prompt, and
 * code are left untouched.
 */
export function stripReplyArtifacts(text: string): string {
  let out = text
  // Reasoning blocks some open models emit inline.
  out = out.replace(/<think>[\s\S]*?<\/think>\s*/gi, '')
  out = out.replace(/<thinking>[\s\S]*?<\/thinking>\s*/gi, '')
  out = out.replace(/<reasoning>[\s\S]*?<\/reasoning>\s*/gi, '')
  // Special/control tokens: <|im_end|>, <|endoftext|>, <|assistant|>, ...
  out = out.replace(/<\|[^|<>]{1,40}\|>/g, '')
  // Bracketed control markers at the start or on their own line: [@odix], [@system]
  out = out.replace(/(^|\n)\s*\[@[A-Za-z0-9_-]{1,32}\]\s*/g, '$1')
  // Chat-template markers leaked as plain text at line starts.
  out = out.replace(/(^|\n)\s*\[(?:INST|\/INST|SYSTEM|ASSISTANT|USER)\]\s*/gi, '$1')
  out = out.replace(/\s*\[\/INST\]\s*$/gi, '')
  out = out.replace(/(^|\n)\s*<\/?(?:s|system|assistant|user)>\s*/gi, '$1')
  return out.replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n')
}
