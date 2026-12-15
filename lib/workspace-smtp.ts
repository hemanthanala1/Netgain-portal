import {lookup} from 'node:dns/promises'
import {connect, type Socket, BlockList} from 'node:net'
import {connect as tlsConnect} from 'node:tls'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline'

const blocked=new BlockList()
for(const [network,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['192.0.0.0',24],['198.18.0.0',15],['224.0.0.0',3]] as const) blocked.addSubnet(network,bits)

type Mail={fromEmail:string;fromName?:string;recipient:string;subject:string;html:string;attachment?:{filename:string;content:string}|null}
const encode=(s:string)=>Buffer.from(s).toString('base64')
const header=(s:string)=>'=?UTF-8?B?'+encode(s)+'?='
const wrap=(s:string)=>s.match(/.{1,76}/g)?.join('\r\n')||''
export function formatMail(mail:Mail) {
  for(const addr of [mail.fromEmail,mail.recipient]) if(!/^[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(addr)) throw new Error('Invalid SMTP sender or recipient.')
  const boundary=randomUUID()
  const lines=['From: '+header(mail.fromName||'Netgain Studio')+' <'+mail.fromEmail+'>','To: '+mail.recipient,
    'Date: '+new Date().toUTCString(),'Message-ID: <'+boundary+'@'+mail.fromEmail.split('@')[1]+'>',
    'Subject: '+header(mail.subject),'MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+boundary+'"',
    '','--'+boundary,'Content-Type: text/html; charset=utf-8','Content-Transfer-Encoding: base64','',wrap(encode(mail.html))]
  if(mail.attachment) lines.push('--'+boundary,'Content-Type: application/pdf','Content-Disposition: attachment; filename="'+
    mail.attachment.filename.replace(/[^\w.-]/g,'_')+'"','Content-Transfer-Encoding: base64','',wrap(mail.attachment.content))
  return [...lines,'--'+boundary+'--',''].join('\r\n')
}

// Verify the relay login over TLS. Only explicit delivery paths supply an envelope.
export async function smtpRelay(config:Record<string,any>,password:string,mail?:Mail) {
  const host=String(config.smtpHost||'').trim().toLowerCase(),port=Number(config.smtpPort)
  const username=String(config.smtpUser||'').trim()
  if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)||![465,587,2525].includes(port)||!username||!password) throw Error('Enter an SMTP hostname, TLS port (465, 587 or 2525), username and password.')
  const message=mail?formatMail(mail):''
  const {address}=await lookup(host,{family:4})
  if(blocked.check(address)) throw Error('Use a public SMTP relay.')
  let socket:Socket=connect({host:address,port})
  const timer=setTimeout(()=>socket.destroy(),15000)
  let reader:ReturnType<typeof createInterface>|undefined
  try {
    await once(socket,'connect')
    const upgrade=async()=>{
      const secure=tlsConnect({socket,servername:host,minVersion:'TLSv1.2',rejectUnauthorized:true})
      socket=secure
      await once(secure,'secureConnect')
    }
    if(port===465) await upgrade()
    reader=createInterface({input:socket,crlfDelay:Infinity})
    let iter=reader[Symbol.asyncIterator]()
    async function reply(expected:number[],command?:string) {
      if(command) socket.write(command+'\r\n')
      let line='',result=''
      do {
        const next=await iter.next()
        if(next.done) throw Error('SMTP connection closed.')
        line=next.value
        result+=line+'\n'
        if(result.length>32768||!expected.includes(Number(line.slice(0,3)))) throw Error('SMTP rejected the request ('+line.slice(0,3)+').')
      }while(line[3]==='-')
      return result
    }
    await reply([220])
    let caps=await reply([250],'EHLO portal.local')
    if(port!==465) {
      await reply([220],'STARTTLS')
      reader.close()
      await upgrade()
      reader=createInterface({input:socket,crlfDelay:Infinity})
      iter=reader[Symbol.asyncIterator]()
      caps=await reply([250],'EHLO portal.local')
    }
    if(/AUTH[^\n]*\bPLAIN\b/i.test(caps)) await reply([235],'AUTH PLAIN '+encode('\0'+username+'\0'+password))
    else {
      await reply([334],'AUTH LOGIN')
      await reply([334],encode(username))
      await reply([235],encode(password))
    }
    if(mail) {
      await reply([250],'MAIL FROM:<'+mail.fromEmail+'>')
      await reply([250,251],'RCPT TO:<'+mail.recipient+'>')
      await reply([354],'DATA')
      await reply([250],message+'.')
    }
    socket.end('QUIT\r\n')
  } finally {
    clearTimeout(timer)
    reader?.close()
    socket.destroy()
  }
}
