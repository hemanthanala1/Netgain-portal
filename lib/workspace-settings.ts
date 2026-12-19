type Section = Record<string, any>
export const sections = ['company','founder','bank','comm','ai','docs','payment','storage'] as const
export const secretFields = {
  comm: ['smtpPass','waToken','resendApiKey','sendgridApiKey','twilioAuthToken','msg91Authkey','textlocalApiKey',
    'twilioWaToken','googleAccessToken','googleRefreshToken','supabaseAnonKey','supabaseServiceKey'],
  ai: ['claudeKey','openaiKey','geminiKey','openrouterKey','customProviderKey'],
  payment: ['razorpaySecretKey','razorpayWebhookSecret'],
} as const

// Do not put even an unsaved credential into the draft cache or JSON export.
export function safeSettings(source:Section):Section {
  const result:Section={}
  for (const key of sections) {
    result[key]=Object.fromEntries(Object.entries(source[key] || {}).filter(([name]) =>
      !/(password|pass$|secret|token|key$|oauth)/i.test(name) || name==='passwordPolicy'))
  }
  return result
}

export function paymentError(p:Section) {
  if (!p.razorpayEnabled) return ''
  if (!['test','live'].includes(p.razorpayMode) || !String(p.razorpayKeyId||'').trim().startsWith('rzp_'+p.razorpayMode+'_'))
    return 'Choose the Razorpay environment matching the key ID.'
  if (!String(p.razorpaySecretKey||'').trim()) return 'Enter the Razorpay secret key before enabling payments.'
  if (!/^[A-Z]{3}$/i.test(String(p.currency||'').trim())) return 'Enter a three-letter currency code.'
  return ''
}

function assistantSettingsError(ai: Section): string {
  const provider = ai.assistantProvider
  if (provider == null || provider === '') return ''
  if (!['openrouter', 'openai', 'gemini', 'claude', 'custom'].includes(provider)) return 'Choose a supported Netgain AI provider.'
  const model = ai.assistantModel
  if (typeof model !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9.:_/-]{0,159}$/.test(model)) return 'Enter a valid model ID for Netgain AI.'
  if (ai.assistantFreeOnly != null && typeof ai.assistantFreeOnly !== 'boolean') return 'Choose a valid free-only setting.'
  if (ai.assistantFreeOnly !== false && (provider !== 'openrouter' || !(model === 'openrouter/free' || model.endsWith(':free'))))
    return 'Free-only mode requires OpenRouter and openrouter/free or an OpenRouter model tagged :free.'
  for (const [field, label, min, max] of [
    ['assistantMaxOutputTokens', 'Output token limit', 64, 4096],
    ['assistantTimeoutMs', 'Timeout in milliseconds', 1000, 60000],
    ['assistantDailyRequests', 'Daily request limit', 1, 500],
    ['assistantMonthlyRequests', 'Monthly request limit', 1, 5000],
  ] as const) {
    const value = ai[field]
    if (value != null && (!['string','number'].includes(typeof value) || !/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max))
      return `${label} must be a whole number between ${min} and ${max}.`
  }
  if (ai.assistantDailyRequests != null && ai.assistantMonthlyRequests != null && Number(ai.assistantMonthlyRequests) < Number(ai.assistantDailyRequests))
    return 'The monthly request limit cannot be less than the daily limit.'
  if (provider === 'custom' || ai.assistantCustomBaseUrl) {
    try {
      const url = new URL(ai.assistantCustomBaseUrl)
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^([a-z\d-]+\.)+[a-z][a-z\d-]*$/i.test(url.hostname)) throw Error()
    } catch { return 'Enter the HTTPS base URL of your approved custom provider.' }
  }
  return ''
}

export function settingsError({company:c={},docs:d={},payment:p={},storage:s={},ai={}}:Section) {
  if (c.calBookingUrl) {
    try { if (new URL(c.calBookingUrl).protocol!=='https:') throw Error() }
    catch {return 'Enter a valid HTTPS booking URL.'}
  }
  if(c.rateLimitRps!=null && (!Number.isSafeInteger(Number(c.rateLimitRps)) || Number(c.rateLimitRps)<1)) return 'Requests per second must be a positive whole number.'
  if(d.quotationValidity!=null && (!Number.isSafeInteger(Number(d.quotationValidity)) || Number(d.quotationValidity)<1)) return 'Quotation validity must be at least one day.'
  for(const rate of [d.gstRate,d.taxRateTDS]) if(rate!=null && !(Number(rate)>=0 && Number(rate)<=100)) return 'Enter a rate between 0 and 100%.'
  for(const key of ['quotationPrefix','invoicePrefix','agreementPrefix','sowPrefix']) {
    if(d[key]!=null && !/^[\w/-]{1,24}$/.test(d[key])) return 'Document prefixes need 1–24 letters, numbers, dashes, underscores or slashes.'
  }
  if(d.paymentSchedules!=null) {
    if(!Array.isArray(d.paymentSchedules)) return 'Invalid payment schedule list.'
    for(const schedule of d.paymentSchedules) {
      if(!schedule?.name?.trim() || !Array.isArray(schedule.points) || schedule.points.some((v:Section)=>!v.label?.trim() || !(Number(v.pct)>0 && Number(v.pct)<=100))
        || Math.abs(schedule.points.reduce((n:number,v:Section)=>n+Number(v.pct),0)-100)>0.00001)
        return 'Give each payment schedule and milestone a name and make the percentages total 100%.'
    }
  }
  if(s.defaultLocation==='google-drive' && s.enableGoogleDrive===false) return 'Enable Google Drive or choose internal storage as the default.'
  if(ai.defaultProvider && !['openai','claude','gemini'].includes(ai.defaultProvider)) return 'Choose a supported drafting provider.'
  return assistantSettingsError(ai) || paymentError(p)
}

export function staffPasswordError(password:string, policy:string, creating:boolean) {
  const minimum=creating || policy==='enterprise' ? 12 : 8
  if(typeof password!=='string' || password.trim().length<minimum) return 'Use at least '+minimum+' characters.'
  if(policy!=='standard' && (!/[A-Z]/.test(password) || !/[0-9]/.test(password))) return 'Include an uppercase letter and a number.'
  if(policy==='enterprise' && !/[^A-Za-z0-9\s]/.test(password)) return 'Include a special character.'
  return ''
}

export function notificationEnabled(company:Section, item:Section) {
  const topic = [item.module,item.type,item.category,item.title,item.link].filter(Boolean).join(' ').toLowerCase()
  if (/invoice|billing|payment/.test(topic)) return company.notifyOnInvoice!==false
  if (/ticket|support/.test(topic)) return company.notifyOnSupport!==false
  if (/project|deliverable|milestone|requirement/.test(topic)) return company.notifyOnProject!==false
  if (/auth\b|login|logout|sign(ed)?[ -]?(in|out)/.test(topic)) return company.notifyOnLogin!==false
  return true
}

export function filterAudit(rows:Section[], search:string, module:string) {
  const q=search.trim().toLowerCase()
  return rows.filter(row=>(module==='all'||module===row.module) && [row.user_name,row.action].some(v=>String(v??'').toLowerCase().includes(q)))
}
export function auditCsv(rows:Section[]) {
  const values=[['ID','User / Actor','Action Triggered','Module Affected','Timestamp'],...rows.map(r=>[r.id,r.user_name,r.action,r.module,r.created_at])]
  return values.map(row=>row.map(value=>{
    const s=String(value??'').replace(/"/g,'""')
    return '"'+(/^\s*[=+\-@]/.test(s)?"'":'')+s+'"'
  }).join(',')).join('\r\n')
}

// Keep previously saved colors for PDF rendering, but do not accept edits to
// the retired workspace palette when a client saves company settings.
export function mergeCompanySettings(existing: Section = {}, incoming: Section = {}) {
  const editable = { ...incoming }
  for (const key of ['primaryColor', 'secondaryColor', 'accentColor']) delete editable[key]
  return { ...existing, ...editable }
}
