import {smtpRelay} from '@/lib/workspace-smtp'
import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'
import { createClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/crypto-helper'
import { loadSavedPdf } from '@/lib/saved-document-pdf'
import { currentUnsignedEdition, EDITION_TYPES } from '@/lib/document-edition'
import { generatePdfBuffer } from '@/lib/pdf-generator-server'
import { loadWorkspaceCommSettings, dispatchWhatsAppMessage } from '@/lib/comm-settings'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function POST(request: NextRequest) {
  const staffAccess = await authenticateStaffRequest(request, 'communications:create')
  if (!staffAccess.user) return staffAccess.errorResponse!
  try {
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace('Bearer ', '')

    if (!supabase || !token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { meetingId, recipient, message, subject, pdfPayload, pdfFilename, templateName, templateLanguage } = body
    const channel = String(body.channel || '').trim().toLowerCase()

    if (!channel || !recipient || (!message && !templateName && !pdfPayload)) {
      return NextResponse.json({ error: 'Channel, recipient, and message are required' }, { status: 400 })
    }

    const normalizedChannel = String(channel).trim().toLowerCase()
    if (!['email', 'sms', 'whatsapp'].includes(normalizedChannel)) {
      return NextResponse.json({ error: 'Invalid communication channel' }, { status: 400 })
    }
    if (normalizedChannel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(recipient).trim())) {
      return NextResponse.json({ error: 'Invalid recipient email address' }, { status: 400 })
    }
    if (normalizedChannel === 'sms') {
      const smsDigits = String(recipient).replace(/\D/g, '')
      if (smsDigits.length < 10 || smsDigits.length > 15) {
        return NextResponse.json({ error: 'Invalid recipient phone number' }, { status: 400 })
      }
    }

    // Retrieve workspace communication settings (active user -> latest workspace -> local fallback)
    const comm = await loadWorkspaceCommSettings(supabase, user.id)
    let status = 'sent'
    let provider = ''
    let dispatchError = ''
    let whatsappMessageId: string | undefined

    let attachment: { content: string; filename: string } | null = null
    if ((channel === 'email' || channel === 'whatsapp') && pdfPayload) {
      try {
        const db = supabase
        const { buffer, filename } = await (async () => {
          if (!body.documentId) return generatePdfBuffer(pdfPayload,db)
          const type = pdfPayload.docType
          const access = await authenticateStaffRequest(request,'documents:read')
          if (!access.user || typeof body.documentId !== 'string' || !Object.hasOwn(EDITION_TYPES,type)) {
            throw new Error('Document unavailable')
          }
          const {data:doc,error} = await db.from(EDITION_TYPES[type]).select('*').eq('id',body.documentId).maybeSingle()
          if (error || !doc || doc.doc_id !== pdfPayload.docNumber) throw new Error('Review the saved document before sharing')
          return loadSavedPdf(db,type,doc.id,doc,currentUnsignedEdition(doc))
        })()
        if (!buffer?.length) throw new Error('No attachment generated')
        const preferredFilename = typeof pdfFilename === 'string' && pdfFilename.trim()
          ? (pdfFilename.trim().toLowerCase().endsWith('.pdf') ? pdfFilename.trim() : `${pdfFilename.trim()}.pdf`)
          : filename
        attachment = {
          content: buffer.toString('base64'),
          filename: preferredFilename
        }
      } catch (err: any) {
        console.error('[SEND ATTACHMENT GENERATION ERROR]', err)
        dispatchError = `Failed to generate PDF attachment: ${err.message}`
        status = 'failed'
      }
    }

    if (status !== 'failed' && channel === 'email') {
      provider = comm.emailProvider || 'smtp'

      // Style email template with premium Urban Edge dark mode theme
      const emailHtml = `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0A1612; padding: 40px 20px; color: #F8FAFC; max-width: 600px; margin: 0 auto; border-radius: 8px; border: 1px solid #1E3A2F;">
          <div style="text-align: center; margin-bottom: 30px; border-bottom: 1px solid #D4AF37; padding-bottom: 20px;">
            <h1 style="color: #D4AF37; margin: 0; font-size: 28px; font-weight: bold; letter-spacing: 1px;">NETGAIN STUDIO</h1>
            <p style="color: #94A3B8; margin: 5px 0 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px;">Your Growth Partner, Powered by AI</p>
          </div>
          <div style="background-color: #12241D; border-left: 4px solid #D4AF37; padding: 25px; border-radius: 4px; margin-bottom: 25px; line-height: 1.6; color: #F8FAFC; font-size: 15px;">
            ${String(message||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g, '<br>')}
          </div>
          ${attachment ? `
          <div style="text-align: center; margin-bottom: 30px; padding: 10px; border: 1px dashed #1E3A2F; background-color: #0F1F18; border-radius: 4px;">
            <p style="color: #D4AF37; font-size: 13px; margin: 0;">📎 Attached: <strong>${attachment.filename}</strong></p>
          </div>
          ` : ''}
          <div style="border-top: 1px solid #1E3A2F; padding-top: 20px; text-align: center; color: #94A3B8; font-size: 11px;">
            <p style="margin: 0 0 5px 0;">This email was sent on behalf of Netgain Studio.</p>
            <p style="margin: 0;">Sent via Netgain Business OS</p>
          </div>
        </div>
      `
      
      if (provider === 'resend') {
        const apiKey = decrypt(comm.resendApiKey)
        if (!apiKey) {
          dispatchError = 'Resend API Key is not configured. Please add it in Settings > Communications.'
          status = 'failed'
        } else if (apiKey.startsWith('mock_')) {
          dispatchError='Configure valid provider credentials before sending.'
          status='failed'
        } else {
          // Use fromEmail from settings (must be verified domain in Resend)
          const fromEmail = comm.fromEmail || comm.smtpUser || 'onboarding@resend.dev'
          const fromName = comm.fromName || 'Netgain Studio'
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
              from: `${fromName} <${fromEmail}>`,
              to: recipient,
              subject: subject || 'Meeting Update',
              html: emailHtml,
              attachments: attachment ? [{
                content: attachment.content,
                filename: attachment.filename
              }] : undefined
            })
          })
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}))
            const errMsg = errData.message || errData.error || errData.name || 'Resend API delivery failed'
            console.error('[RESEND EMAIL ERROR]', errData)
            dispatchError = `Email failed: ${errMsg}. ${errData.statusCode === 403 ? 'Check that your sender domain is verified in Resend.' : ''}`
            status = 'failed'
          }
        }
      } else if (provider === 'sendgrid') {
        const apiKey = decrypt(comm.sendgridApiKey)
        if (!apiKey || apiKey.startsWith('mock_')) {
          dispatchError='Configure valid provider credentials before sending.'
          status='failed'
        } else {
          const fromEmail = comm.fromEmail || comm.smtpUser || 'noreply@netgain.studio'
          const fromName = comm.fromName || 'Netgain Studio'
          const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
              personalizations: [{ to: [{ email: recipient }] }],
              from: { email: fromEmail, name: fromName },
              subject: subject || 'Meeting Update',
              content: [{ type: 'text/html', value: emailHtml }],
              attachments: attachment ? [{
                content: attachment.content,
                filename: attachment.filename,
                type: 'application/pdf',
                disposition: 'attachment'
              }] : undefined
            })
          })
          if (!res.ok) {
            const err = await res.json().catch(() => ({}))
            dispatchError = err.errors?.[0]?.message || err.message || 'SendGrid delivery failed'
            status = 'failed'
          }
        }
      } else {
        try {
          await smtpRelay(comm,decrypt(comm.smtpPass),{fromEmail:comm.fromEmail||comm.smtpUser,fromName:comm.fromName,recipient,subject:subject||'Meeting update',html:emailHtml,attachment})
        } catch(error) {
          status='failed'
          dispatchError=error instanceof Error?error.message:'SMTP delivery failed.'
        }
      }
    } else if (status === 'failed') {
      // PDF generation failed
    } else if (channel === 'whatsapp') {
      const waProvider = String(comm.waProvider || 'meta').toLowerCase()
      let handledByEdge = false
      const rawCaption = String(message || '').trim()
      const safeCaption = rawCaption.length > 1024 ? `${rawCaption.slice(0, 1021)}...` : rawCaption

      if (waProvider !== 'twilio' && supabaseUrl) {
        try {
          const messageType = templateName ? 'template' : attachment ? 'document' : 'text'
          const edgeRes = await fetch(`${supabaseUrl}/functions/v1/whatsapp-send-message`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              ...(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } : {}),
            },
            body: JSON.stringify({
              action: 'send',
              to: recipient,
              messageType,
              text: message || '',
              message: message || '',
              media: !templateName && attachment
                ? {
                    base64: attachment.content,
                    mimeType: 'application/pdf',
                    filename: attachment.filename,
                    caption: safeCaption || undefined,
                  }
                : undefined,
              template: templateName
                ? { name: templateName, language: templateLanguage || 'en_US' }
                : undefined,
              allowUnrecordedWindow: true,
            }),
          })

          if (edgeRes.status !== 404) {
            const edgeData = await edgeRes.json().catch(() => ({}))
            const isMissingSecretsFallback =
              edgeData?.code === 'MISSING_SECRETS' && Boolean(comm.waToken && comm.waPhoneId)

            if (!isMissingSecretsFallback) {
              handledByEdge = true
              provider = 'meta'
              if (!edgeRes.ok || !edgeData?.ok) {
                dispatchError = edgeData?.error || 'WhatsApp delivery failed via Edge Function'
                status = 'failed'
              } else {
                status = 'sent'
                whatsappMessageId = edgeData.messageId
              }
            }
          }
        } catch (edgeErr) {
          console.warn('[MEETINGS SEND] Edge Function invocation error:', edgeErr)
        }
      }

      if (!handledByEdge) {
        const waResult = await dispatchWhatsAppMessage(comm, recipient, message || '', {
          templateName,
          templateLanguage,
        })
        provider = waResult.provider
        status = waResult.status
        whatsappMessageId = waResult.messageId
        if (!waResult.ok) {
          dispatchError = waResult.error || 'WhatsApp delivery failed'
        }
      } else {
        // Edge Function already persisted whatsapp_messages and communication_logs
        if (status === 'failed') {
          return NextResponse.json({ success: false, error: dispatchError }, { status: 500 })
        }
        return NextResponse.json({
          success: true,
          message: 'Message accepted by Meta WhatsApp Cloud API!',
          messageId: whatsappMessageId,
        })
      }
    } else if (channel === 'sms') {
      provider = (comm.smsProvider || 'MSG91').toLowerCase()

      if (provider === 'twilio') {
        const sid = comm.twilioAccountSid
        const tokenVal = decrypt(comm.twilioAuthToken)
        if (!sid || !comm.twilioSmsNumber || !tokenVal || tokenVal.startsWith('mock_')) {
          dispatchError='Configure valid provider credentials before sending.'
          status='failed'
        } else {
          const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: 'Basic ' + Buffer.from(sid + ':' + tokenVal).toString('base64')
            },
            body: new URLSearchParams({
              To: recipient,
              From: comm.twilioSmsNumber,
              Body: message
            })
          })
          if (!res.ok) {
            const err = await res.json().catch(() => ({}))
            dispatchError = err.message || 'Twilio SMS delivery failed'
            status = 'failed'
          }
        }
      } else if (provider === 'msg91') {
        const authKey = decrypt(comm.msg91Authkey)
        if (!authKey) {
          dispatchError = 'MSG91 Authkey is not configured. Please add it in Settings > Communications.'
          status = 'failed'
        } else if (!comm.msg91TemplateId) {
          dispatchError = 'MSG91 Template ID is not configured. Please add it in Settings > Communications.'
          status = 'failed'
        } else if (authKey.startsWith('mock_')) {
          dispatchError='Configure valid provider credentials before sending.'
          status='failed'
        } else {
          let formattedMobile = recipient.replace(/\+/g, '').replace(/[-\s]/g, '')
          if (formattedMobile.length === 10) {
            formattedMobile = '91' + formattedMobile
          }

          const docType = pdfPayload?.docType || 'Document'
          const clientName = pdfPayload?.clientName || ''
          const projectTitle = pdfPayload?.projectTitle || ''
          const amount = pdfPayload?.grandTotal ? String(pdfPayload.grandTotal) : ''

          const res = await fetch('https://control.msg91.com/api/v5/flow/', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              authkey: authKey
            },
            body: JSON.stringify({
              template_id: comm.msg91TemplateId,
              recipients: [
                {
                  mobiles: formattedMobile,
                  client: clientName,
                  doc_type: docType,
                  project: projectTitle,
                  amount: amount,
                  message: message,
                  msg: message,
                  var: message,
                  otp: message
                }
              ]
            })
          })
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}))
            console.error('[MSG91 SEND ERROR]', errData)
            dispatchError = errData.message || 'MSG91 dispatch failure'
            status = 'failed'
          }
        }
      } else if (provider === 'textlocal') {
        const apiKey = decrypt(comm.textlocalApiKey)
        if (!apiKey || apiKey.startsWith('mock_')) {
          dispatchError='Configure valid provider credentials before sending.'
          status='failed'
        } else {
          const res = await fetch(`https://api.textlocal.in/send/?apiKey=${encodeURIComponent(apiKey)}&numbers=${encodeURIComponent(recipient)}&message=${encodeURIComponent(message)}`)
          const data = await res.json().catch(() => ({}))
          if (!res.ok || data.status !== 'success') {
            dispatchError = data.errors?.[0]?.message || 'TextLocal sending failed'
            status = 'failed'
          }
        }
      }
    }

    // Write log to DB
    const logData: any = {
      meeting_id: meetingId || null,
      channel,
      recipient,
      message: message || (templateName ? `[Template: ${templateName}]` : ''),
      status,
      provider,
      timestamp: new Date().toISOString()
    }

    if (subject && channel === 'email') {
      logData.subject = subject
    }

    const { data: insertedLog, error: logError } = await supabase
      .from('communication_logs')
      .insert(logData)
      .select()
      .maybeSingle()

    if (logError) {
      console.error('[COMMUNICATION LOG DB INSERT ERROR]', logError.message)
    }

    if (status === 'failed') {
      return NextResponse.json({ success: false, error: dispatchError || 'Message sending failed', log: insertedLog || logData }, { status: 500 })
    }

    return NextResponse.json({ success: true, message: 'Message sent and logged successfully!', messageId: whatsappMessageId, log: insertedLog || logData })
  } catch (err: any) {
    console.error('[COMMUNICATION SEND API ERROR]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
