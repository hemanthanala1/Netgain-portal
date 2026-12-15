export async function draftWithProvider(provider:string,key:string,prompt:string) {
  const headers:Record<string,string>={'Content-Type':'application/json'}
  let url:string,body:Record<string,unknown>
  const messages=[{role:'user',content:prompt}]
  if(provider==='openai') {
    url='https://api.openai.com/v1/chat/completions'
    headers.Authorization='Bearer '+key
    body={model:process.env.OPENAI_DRAFT_MODEL||'gpt-4.1-mini',messages,max_completion_tokens:800}
  } else if(provider==='claude') {
    url='https://api.anthropic.com/v1/messages'
    headers['x-api-key']=key
    headers['anthropic-version']='2023-06-01'
    body={model:process.env.CLAUDE_DRAFT_MODEL||'claude-haiku-4-5',messages,max_tokens:800}
  } else if(provider==='gemini') {
    url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_DRAFT_MODEL||'gemini-3.5-flash')+':generateContent'
    headers['x-goog-api-key']=key
    body={contents:[{parts:[{text:prompt}]}]}
  } else throw Error('Select a drafting provider in Settings.')
  const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(25000)})
  if(!res.ok) throw Error(provider+' could not generate the draft ('+res.status+'). Check the API key, model and quota.')
  const data=await res.json()
  const value=provider==='openai'?data.choices?.[0]?.message?.content:provider==='claude'?
    data.content?.find((part:any)=>part.type==='text')?.text:
    data.candidates?.[0]?.content?.parts?.filter((part:any)=>!part.thought).map((part:any)=>part.text).join('')
  if(!value?.trim()) throw Error('The selected provider returned an empty draft.')
  return value.trim()
}
