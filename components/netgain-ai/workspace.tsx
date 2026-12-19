'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Archive, ArrowLeft, ArrowUp, Check, History, Loader2, MessageSquare, Pencil, Plus, Search, Settings, Sparkles, X } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader } from '@/components/ui/page-header'
import { MessageBody } from './message-body'
import { chatJson, readChatEvents, requestChat, type ChatDetail, type ChatMessage, type ChatStatus, type Conversation, type CRMSearchItem } from './transport'

const messageLimit = 6_000
const starters = [
  { title: 'Turn notes into a plan', message: 'Help me turn the notes I paste next into a project plan with clear next steps.' },
  { title: 'Draft a team update', message: 'Help me draft a concise update for my team. Ask me for the facts before drafting.' },
  { title: 'Prepare a client meeting', message: 'Help me prepare an agenda for a client meeting. Ask what we need to decide.' },
]

const failureText = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.name === 'TimeoutError') return 'The request timed out. Please try again.'
  return error instanceof Error && error.message ? error.message : fallback
}
const conversationURL = (id: string) => '/conversations/' + encodeURIComponent(id)

export function NetgainAIWorkspace() {
  const [status, setStatus] = useState<ChatStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [mobileHistory, setMobileHistory] = useState(false)
  const [search, setSearch] = useState('')
  const [crmResult, setCRMResult] = useState<CRMSearchItem[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [detailPending, setDetailPending] = useState(false)
  const [detailFailed, setDetailFailed] = useState(false)
  const [draft, setDraft] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamId, setStreamId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stoppedDraft, setStoppedDraft] = useState('')
  const [editMode, setEditMode] = useState<'rename' | 'archive' | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const streamRequest = useRef<AbortController | null>(null)
  const detailRequest = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  const statusRequest = useRef<AbortController | null>(null)
  const actionRequest = useRef<AbortController | null>(null)
  const thread = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const farFromBottom = useRef(false)

  const loadStatus = useCallback(async () => {
    statusRequest.current?.abort()
    const controller = new AbortController()
    statusRequest.current = controller
    setStatusError('')
    try {
      const result = await chatJson<ChatStatus>('/status', { signal: controller.signal })
      if (!controller.signal.aborted) setStatus(result)
    } catch (cause) {
      if (!controller.signal.aborted) setStatusError(failureText(cause, 'Could not check assistant status.'))
    }
  }, [])

  const loadHistory = useCallback(async () => {
    historyRequest.current?.abort()
    const controller = new AbortController()
    historyRequest.current = controller
    setHistoryError('')
    try {
      const result = await chatJson<{ conversations: Conversation[] }>('/conversations', { signal: controller.signal })
      if (!controller.signal.aborted) {
        setHistoryLoaded(true)
        setConversations(result.conversations)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setHistoryLoaded(true)
        setHistoryError(failureText(cause, 'Could not load conversations.'))
      }
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStatus()
      void loadHistory()
    }, 0)
    return () => {
      clearTimeout(timer)
      streamRequest.current?.abort()
      detailRequest.current?.abort()
      historyRequest.current?.abort()
      statusRequest.current?.abort()
      actionRequest.current?.abort()
    }
  }, [loadHistory, loadStatus])

  useEffect(() => {
    if (!farFromBottom.current && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [messages, streaming, crmResult])

  function newConversation() {
    detailRequest.current?.abort()
    setSelected(null)
    setTitle('')
    setMessages([])
    setDraft('')
    setDetailPending(false)
    setDetailFailed(false)
    setEditMode(null)
    setError('')
    setNotice('')
    setStoppedDraft('')
    setCRMResult(null)
    setMobileHistory(false)
    farFromBottom.current = false
    composer.current?.focus()
  }

  async function openConversation(conversation: Conversation) {
    if (streamRequest.current || actionRequest.current) return
    detailRequest.current?.abort()
    const controller = new AbortController()
    detailRequest.current = controller
    setSelected(conversation.id)
    setTitle(conversation.title)
    setMessages([])
    setDraft('')
    setError('')
    setNotice('')
    setStoppedDraft('')
    setCRMResult(null)
    setDetailPending(true)
    setDetailFailed(false)
    setEditMode(null)
    setMobileHistory(false)
    farFromBottom.current = false
    try {
      const result = await chatJson<ChatDetail>(conversationURL(conversation.id), { signal: controller.signal })
      if (!controller.signal.aborted) {
        setTitle(result.conversation.title)
        setMessages(result.messages)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setDetailFailed(true)
        setError(failureText(cause, 'Could not open this conversation.'))
      }
    } finally {
      if (!controller.signal.aborted) setDetailPending(false)
      if (detailRequest.current === controller) detailRequest.current = null
    }
  }

  async function saveConversation(event: FormEvent) {
    event.preventDefault()
    if (!selected || !editMode || actionRequest.current || streamRequest.current) return
    const rename = renameValue.trim()
    if (editMode === 'rename' && !rename) return
    const controller = new AbortController()
    actionRequest.current = controller
    setPending(true)
    setError('')
    try {
      await requestChat(conversationURL(selected), {
        method: 'PATCH',
        body: JSON.stringify(editMode === 'archive' ? { archive: true } : { title: rename }),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (editMode === 'archive') {
        setConversations(current => current.filter(item => item.id !== selected))
        newConversation()
        setNotice('Conversation archived.')
      } else {
        setTitle(rename)
        setConversations(current => current.map(item => item.id === selected ? { ...item, title: rename } : item))
        setNotice('Conversation renamed.')
      }
      setEditMode(null)
      void loadHistory()
    } catch (cause) {
      if (!controller.signal.aborted) setError(failureText(cause, 'Could not update this conversation.'))
    } finally {
      if (actionRequest.current === controller) actionRequest.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  const enabled = !statusError && status?.enabled === true
  const canChat = enabled && status?.configured === true
  const crmCommand = /^\/find-client(?:\s|$)/i.test(draft.trim())
  const chatUnavailable = !enabled || detailPending || detailFailed || pending

  async function sendMessage() {
    const text = draft.trim()
    if (!text || text.length > messageLimit || chatUnavailable || (!canChat && !crmCommand) || streamRequest.current) return
    const isLookup = /^\/find-client(?:\s|$)/i.test(text)
    if (isLookup) {
      const query = text.replace(/^\/find-client\s*/i, '').trim()
      if (query.length < 2 || query.length > 80) {
        setError('Enter 2–80 characters after /find-client.')
        setNotice('')
        return
      }
    }
    const controller = new AbortController()
    streamRequest.current = controller
    const userId = 'user-' + Date.now()
    const assistantId = 'assistant-' + Date.now()
    const timestamp = new Date().toISOString()
    let gotAnswer = false
    farFromBottom.current = false
    setDraft('')
    setError('')
    setNotice(isLookup ? 'Looking up clients.' : 'Generating a response.')
    setStoppedDraft('')
    setStreaming(true)
    setStreamId(isLookup ? '' : assistantId)
    setCRMResult(null)
    if (!isLookup) setMessages(current => [...current, { id: userId, role: 'user', content: text, created_at: timestamp }, { id: assistantId, role: 'assistant', content: '', created_at: timestamp }])
    try {
      const response = await requestChat('/chat', {
        method: 'POST',
        body: JSON.stringify({ ...(selected ? { conversationId: selected } : {}), message: text }),
        signal: controller.signal,
      })
      for await (const event of readChatEvents(response)) {
        if (controller.signal.aborted) break
        if (isLookup && event.type !== 'tool-result' && event.type !== 'done' && event.type !== 'error') {
          throw new Error('The CRM lookup did not return a private result.')
        }
        if (event.type === 'start') {
          setSelected(event.conversationId)
          setTitle(current => current || text.slice(0, 60))
        } else if (event.type === 'delta' && event.text) {
          gotAnswer = true
          setMessages(current => current.map(message => message.id === assistantId ? { ...message, content: message.content + event.text } : message))
        } else if (event.type === 'tool-result') {
          if (!isLookup) throw new Error('The chat returned an unexpected CRM result.')
          gotAnswer = true
          setCRMResult(event.items)
        } else if (event.type === 'error') {
          throw new Error(event.message)
        } else if (event.type === 'done') {
          if (!gotAnswer) throw new Error('No response was returned. You can try again.')
          setNotice(isLookup ? 'Client lookup complete.' : 'Response complete.')
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(failureText(cause, 'The response was interrupted.'))
        setNotice('')
        setStoppedDraft(text)
      }
    } finally {
      if (!isLookup && !gotAnswer) setMessages(current => current.filter(message => message.id !== assistantId))
      if (controller.signal.aborted) {
        setNotice(isLookup ? 'Client lookup stopped.' : 'Generation stopped. Any partial response may not be saved.')
        setStoppedDraft(text)
      }
      if (streamRequest.current === controller) streamRequest.current = null
      setStreaming(false)
      setStreamId('')
      if (!isLookup) void loadHistory()
    }
  }

  function composerKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault()
      void sendMessage()
    }
  }

  const filteredHistory = conversations.filter(conversation => conversation.title.toLowerCase().includes(search.trim().toLowerCase()))

  return <div className="space-y-4">
    <PageHeader title="Netgain AI" description="A dedicated workspace for thinking, drafting, and organizing your work."
      secondaryActions={<Button variant="outline" asChild size="sm"><Link href="/ai-hub"><ArrowLeft />AI Hub</Link></Button>} />

    <div className="grid min-w-0 grid-cols-1 overflow-hidden rounded-2xl border bg-card text-card-foreground lg:grid-cols-[minmax(13rem,18rem)_minmax(0,1fr)]">
      <aside aria-label="Conversation history" className="min-w-0 border-b bg-muted/25 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 p-3 sm:p-4">
          <Button type="button" variant="ghost" size="sm" aria-expanded={mobileHistory} aria-controls="conversation-history-panel"
            className="lg:hidden" onClick={() => setMobileHistory(value => !value)}><History />History</Button>
          <h2 className="hidden text-xs font-semibold lg:block">Conversations</h2>
          <Button type="button" size="sm" variant="outline" disabled={streaming || pending} onClick={newConversation}>
            <Plus />New chat
          </Button>
        </div>
        <div id="conversation-history-panel" className={mobileHistory ? 'block' : 'hidden lg:block'}>
          <div className="px-3 pb-2 sm:px-4">
            <label htmlFor="ai-history-search" className="sr-only">Search conversation titles</label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input id="ai-history-search" type="search" value={search} onChange={event => setSearch(event.target.value)}
                placeholder="Search conversations" className="pl-9" />
            </div>
          </div>
          <div className="max-h-[15rem] overflow-y-auto px-3 pb-4 lg:max-h-[62svh] sm:px-4">
            {!historyLoaded && <p role="status" className="px-1 py-2 text-xs text-muted-foreground">Loading conversations…</p>}
            {status?.enabled === false && <p className="px-1 py-2 text-xs text-muted-foreground">Conversation history is disabled in this environment.</p>}
            {historyError && status?.enabled !== false && <div className="space-y-2 px-1 py-2"><p role="alert" className="text-xs [overflow-wrap:anywhere]">{historyError}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => { void loadHistory() }}>Retry history</Button></div>}
            {historyLoaded && status?.enabled !== false && !historyError && filteredHistory.length === 0 && <p className="px-1 py-2 text-xs text-muted-foreground">
              {search.trim() ? 'No conversations match your search.' : 'Your saved conversations will appear here.'}
            </p>}
            <ul className="space-y-1">
              {filteredHistory.map(conversation => <li key={conversation.id}>
                <button type="button" aria-current={selected === conversation.id ? 'true' : undefined}
                  className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 aria-[current=true]:bg-orchid-soft aria-[current=true]:font-semibold aria-[current=true]:text-orchid"
                  disabled={streaming || pending} onClick={() => { void openConversation(conversation) }}>
                  <MessageSquare aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{conversation.title || 'Untitled conversation'}</span>
                </button>
              </li>)}
            </ul>
          </div>
        </div>
      </aside>

      <section aria-label="Chat workspace" className="flex min-h-[34rem] min-w-0 flex-col lg:h-[min(72svh,54rem)]">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold" title={title}>{title || 'New conversation'}</h2>
            {!status && !statusError && <p role="status" className="text-xs text-muted-foreground">Checking model…</p>}
            {status && <p className="max-w-[34rem] text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {canChat ? [status.provider, status.model].filter(Boolean).join(' / ') || 'Configured model' : 'Assistant not available'}
            </p>}
          </div>
          {selected && <div className="flex shrink-0 gap-1">
            <Button type="button" variant="ghost" size="sm" aria-label="Rename conversation" title="Rename conversation"
              disabled={streaming || pending || detailPending || detailFailed} onClick={() => { setRenameValue(title); setEditMode('rename') }}><Pencil /></Button>
            <Button type="button" variant="ghost" size="sm" aria-label="Archive conversation" title="Archive conversation"
              disabled={streaming || pending || detailPending || detailFailed} onClick={() => { setEditMode('archive') }}><Archive /></Button>
          </div>}
        </div>

        {editMode && <form onSubmit={saveConversation} className="flex flex-wrap items-end gap-2 border-b bg-muted/30 px-4 py-3 sm:px-5">
          {editMode === 'rename' ? <div className="min-w-0 flex-1">
            <label htmlFor="ai-rename" className="mb-1 block text-xs font-medium">Conversation name</label>
            <Input id="ai-rename" autoFocus maxLength={100} required value={renameValue} onChange={event => setRenameValue(event.target.value)} />
          </div> : <p className="flex-1 self-center text-sm">Archive this chat? It will be hidden from the history list.</p>}
          <Button type="submit" size="sm" disabled={pending}>{editMode === 'rename' ? <><Check />Save name</> : <><Archive />Archive</>}</Button>
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setEditMode(null)}>Cancel</Button>
        </form>}

        <div ref={thread} role="log" aria-label="Conversation" aria-live="off" aria-busy={detailPending}
          className="min-h-[15rem] flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5"
          onScroll={() => {
            const box = thread.current
            farFromBottom.current = box ? box.scrollHeight - box.scrollTop - box.clientHeight > 96 : false
          }}>
          {detailPending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading conversation…</p>}
          {detailFailed && selected && <Button type="button" variant="outline" size="sm" onClick={() => {
            void openConversation({ id: selected, title, updated_at: '' })
          }}>Retry conversation</Button>}
          {!detailPending && !detailFailed && messages.length === 0 && crmResult === null && <div className="mx-auto grid max-w-xl gap-2 py-5 text-center sm:py-8">
            <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-orchid-soft text-orchid"><Sparkles aria-hidden="true" className="size-5" /></span>
            <h3 className="mt-1 text-lg font-semibold">What are you working on?</h3>
            <p className="text-sm text-muted-foreground">Ask a question, draft a note, or look up a client with a private command. This version cannot change portal records.</p>
            {enabled && <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => {
                setDraft('/find-client '); composer.current?.focus()
              }}><Search />Find a client</Button>
              {canChat && starters.map(starter => <Button type="button" variant="outline" size="sm" key={starter.title}
                onClick={() => { setDraft(starter.message); composer.current?.focus() }}>{starter.title}</Button>)}
            </div>}
          </div>}
          {messages.map(message => <article key={message.id} className={message.role === 'user'
            ? 'ml-auto max-w-[min(100%,42rem)] rounded-2xl border bg-muted/50 px-3 py-2.5 sm:px-4'
            : 'mr-auto w-full max-w-[54rem] rounded-2xl border bg-card px-3 py-2.5 sm:px-4'}>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold">{message.role === 'assistant'
              ? <><Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-orchid" />Netgain AI</> : 'You'}</p>
            <div className="min-w-0 text-sm leading-relaxed">{message.role === 'user'
              ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
              : <MessageBody text={message.content || 'Thinking…'} streaming={message.id === streamId} />}
            </div>
          </article>)}
          {crmResult !== null && <article className="rounded-2xl border bg-muted/25 px-4 py-3" aria-label="Private CRM search result">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold">Client matches</h3>
              <p className="text-xs text-muted-foreground">Private lookup · Not saved to chat</p>
            </div>
            {crmResult.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No matching clients found.</p>
              : <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {crmResult.map(item => <li key={item.id}>
                  <Link href={item.link} className="block rounded-xl border bg-card px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">
                    {item.title}{item.subtitle && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{item.subtitle}</span>}
                  </Link>
                </li>)}
              </ul>}
          </article>}
        </div>

        <div className="space-y-2 border-t px-4 py-3 sm:px-5">
          {statusError && <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-sm">{statusError}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => { void loadStatus() }}>Retry status</Button></div>}
          {!statusError && status && !status.enabled && <p className="text-sm text-muted-foreground">Netgain AI is disabled in this environment.</p>}
          {!statusError && status?.enabled && !status.configured && <p className="text-sm text-muted-foreground">
            Set up a provider for chat. Private client lookup is still available using /find-client followed by a name. <Link className="font-semibold text-orchid underline" href="/settings?tab=ai"><Settings aria-hidden="true" className="inline size-3.5" /> AI Settings</Link>
          </p>}
          {error && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm [overflow-wrap:anywhere]">{error}</p>}
          {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
          {stoppedDraft && !streaming && <Button type="button" variant="outline" size="sm" disabled={chatUnavailable}
            onClick={() => { setDraft(stoppedDraft); setStoppedDraft(''); composer.current?.focus() }}>Edit and retry</Button>}
          <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); void sendMessage() }}>
            <div className="min-w-0 flex-1">
              <label htmlFor="netgain-ai-message" className="sr-only">Message Netgain AI</label>
              <Textarea ref={composer} id="netgain-ai-message" enterKeyHint="send" rows={2} maxLength={messageLimit} value={draft}
                onChange={event => setDraft(event.target.value)} onKeyDown={composerKeys} disabled={chatUnavailable || streaming}
                aria-describedby="ai-composer-help" placeholder="Message Netgain AI…" className="min-h-[3.5rem] resize-y" />
            </div>
            {streaming ? <Button type="button" variant="outline" onClick={() => streamRequest.current?.abort()}><X />Stop</Button>
              : <Button type="submit" disabled={chatUnavailable || !draft.trim() || (!canChat && !crmCommand)} aria-label="Send message"><ArrowUp /><span className="hidden sm:inline">Send</span></Button>}
          </form>
          <p id="ai-composer-help" className="text-xs text-muted-foreground">Check important details before using AI output. Do not paste passwords or secrets.</p>
        </div>
      </section>
    </div>
  </div>
}
