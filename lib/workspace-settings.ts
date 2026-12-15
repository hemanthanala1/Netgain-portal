type Section = Record<string, any>
export const sections = ['company','founder','bank','comm','ai','docs','payment','storage'] as const
export const secretFields = {
  comm: ['smtpPass','waToken','resendApiKey','sendgridApiKey','twilioAuthToken','msg91Authkey','textlocalApiKey',
    'twilioWaToken','googleAccessToken','googleRefreshToken','supabaseAnonKey','supabaseServiceKey'],
  ai: ['claudeKey','openaiKey','geminiKey','openrouterKey'],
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

export function settingsError({company:c={},docs:d={},payment:p={},storage:s={},ai={}}:Section) {
  for(const field of ['primaryColor','secondaryColor','accentColor']) {
    if(c[field] && !/^#[\da-f]{6}$/i.test(c[field])) return 'Brand colors need a six-digit hex value.'
  }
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
  return paymentError(p)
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

export function brandTokens(company:Section) {
  function hsl(color:string) {
    if(!/^#[a-f0-9]{6}$/i.test(color)) return
    const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo,l=(hi+lo)/2
    const h=!delta?0:hi===r?(g-b)/delta:hi===g?(b-r)/delta+2:(r-g)/delta+4
    const s=delta?delta/(1-Math.abs(2*l-1)):0
    const lum=[r,g,b].reduce((v,x,i)=>v+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0)
    return {css:Math.round((h*60+360)%360)+' '+Math.round(s*100)+'% '+Math.round(l*100)+'%',text:lum>.179?'0 0% 0%':'0 0% 100%'}
  }
  const primary=hsl(company.primaryColor), slate=hsl(company.secondaryColor)
  return {primary,slate}
}
