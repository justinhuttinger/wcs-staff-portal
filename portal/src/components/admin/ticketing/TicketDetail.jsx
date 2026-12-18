import { useState, useEffect, useCallback } from 'react'
import { ticketing, googleChat } from '../../../lib/api'
import { connectGoogleChat } from '../../../lib/googleChatConnect'
import { DynamicAnswers } from './DynamicFields'
import { STATUSES, STATUS_BY_KEY, fmtDate, fmtBytes } from './shared'
import { MentionComposer, MentionText, parseMentions } from './mentions'
import NewHirePacketCard from './NewHirePacketCard'
import NewHirePaychexCard from './NewHirePaychexCard'
import ZipCombine from './ZipCombine'
import { isNewHireType } from '../../../lib/newHirePacket'

function StatusBadge({ status }) {
  const s = STATUS_BY_KEY[status] || STATUS_BY_KEY.open
  return <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${s.chip}`}>
    <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />{s.label}
  </span>
}

export default function TicketDetail({ ticketId, onBack, onChanged }) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [comment, setComment] = useState('')
  const [posting, setPosting] = useState(false)
  const [commentFiles, setCommentFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [staff, setStaff] = useState([])
  const [chat, setChat] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await ticketing.get(ticketId)
      setDetail(res)
    } catch (err) { setError(err.message) } finally { setLoading(false) }
  }, [ticketId])
  useEffect(() => { load() }, [load])

  // Directory powers the assignee + @mention pickers; chat status tells the
  // actor whether their assign/mention DMs will actually send as them.
  useEffect(() => {
    ticketing.staffDirectory().then(r => setStaff(r.staff || [])).catch(() => {})
    googleChat.status().then(setChat).catch(() => {})
  }, [])

  // Is the current user unable to send Chat DMs yet? (loaded status says so.)
  const chatUnready = () => chat && (!chat.connected || !chat.has_chat)

  // Fire the connect request the moment someone tries to notify a coworker.
  // Returns once the popup resolves (connected or dismissed); the ticket action
  // then proceeds either way — Chat is a side effect, never a blocker.
  async function ensureChatConnected() {
    if (!chatUnready()) return
    await connectGoogleChat()
    try { setChat(await googleChat.status()) } catch { /* ignore */ }
  }

  async function setStatus(status) {
    setBusy(true)
    try { await ticketing.update(ticketId, { status }); await load(); onChanged?.() }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function setAssignee(assigned_to) {
    // Assigning someone else DMs them from you — connect Chat first if needed.
    const me = detail?.current_user_id
    if (assigned_to && assigned_to !== me) await ensureChatConnected()
    setBusy(true)
    try { await ticketing.update(ticketId, { assigned_to: assigned_to || null }); await load(); onChanged?.() }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function postComment() {
    if (!comment.trim() && commentFiles.length === 0) return
    // @mentioning someone else DMs them from you — connect Chat first if needed.
    const me = String(detail?.current_user_id || '').toLowerCase()
    const mentionsOthers = comment.trim() && parseMentions(comment).some(p => p.id !== me)
    if (mentionsOthers) await ensureChatConnected()
    setPosting(true)
    try {
      let commentId = null
      if (comment.trim()) {
        const res = await ticketing.addComment(ticketId, comment.trim())
        commentId = res.comment?.id
      }
      for (const f of commentFiles) await ticketing.uploadAttachment(ticketId, f, commentId)
      setComment(''); setCommentFiles([])
      await load(); onChanged?.()
    } catch (err) { setError(err.message) } finally { setPosting(false) }
  }

  if (loading) return <p className="loading-card mx-auto block my-6">Loading…</p>
  if (error && !detail) return (
    <div className="bg-surface border border-border rounded-xl p-5 space-y-2">
      <button onClick={onBack} className="text-sm text-text-muted hover:text-text-primary">← Back</button>
      <p className="text-sm text-wcs-red">{error}</p>
    </div>
  )
  if (!detail) return null

  const { ticket, type, comments = [], attachments = [], watchers = [], can_handle = false, is_submitter = false, current_user_id } = detail
  const submitAttachments = attachments.filter(a => !a.comment_id)
  const canComment = can_handle || is_submitter

  return (
    <div className="max-w-3xl space-y-4">
      <button onClick={onBack} className="inline-flex bg-surface border border-border rounded-lg px-3 py-1.5 text-sm text-text-muted hover:text-text-primary">← All tickets</button>

      {/* Header */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-wcs-red">{ticket.type_name}</p>
            <h2 className="text-lg font-bold text-text-primary mt-0.5">{ticket.title}</h2>
            <p className="text-xs text-text-muted mt-1">
              Submitted by <span className="font-semibold text-text-primary">{ticket.submitter_name}</span> · {fmtDate(ticket.created_at)}
              {ticket.assignee_name && <> · Assigned to <span className="font-semibold text-text-primary">{ticket.assignee_name}</span></>}
            </p>
          </div>
          <StatusBadge status={ticket.status} />
        </div>

        {/* Status + assignment controls — handlers only. */}
        {can_handle ? (
          <div className="mt-4 pt-4 border-t border-border space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-text-muted mr-1">Set status:</span>
              {STATUSES.map(s => (
                <button key={s.key} disabled={busy || ticket.status === s.key} onClick={() => setStatus(s.key)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors ${ticket.status === s.key ? 'bg-wcs-red text-white border-wcs-red' : 'bg-bg text-text-muted border-border hover:text-text-primary disabled:opacity-40'}`}>
                  {s.label}
                </button>
              ))}
              {ticket.status !== 'complete' && (
                <button disabled={busy} onClick={() => setStatus('complete')}
                  className="ml-auto px-3 py-1 text-xs font-bold rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-40">
                  ✓ Mark Complete
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-text-muted mr-1">Assign to:</label>
              <select value={ticket.assigned_to || ''} disabled={busy}
                onChange={e => setAssignee(e.target.value)}
                className="px-3 py-1.5 text-sm bg-bg border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-wcs-red disabled:opacity-40">
                <option value="">Unassigned</option>
                {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <span className="text-[11px] text-text-muted">The assignee gets a Google Chat DM from you.</span>
            </div>
          </div>
        ) : (
          <p className="mt-4 pt-4 border-t border-border text-xs text-text-muted">
            You can view this ticket's progress. Only its handlers can change the status or assignment.
          </p>
        )}
      </div>

      {/* Chat-connect nudge: assign/mention DMs send as YOU, so you must connect.
          (Assigning/@mentioning also fires this request on the spot.) */}
      {canComment && chatUnready() && (
        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-xs text-amber-800 dark:text-amber-300">
            Connect Google Chat so your assignments and @mentions notify people as a DM from you.
          </p>
          <button onClick={ensureChatConnected}
            className="shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90">
            Connect Google Chat
          </button>
        </div>
      )}

      {/* New hire form: build the training packet PDF from the answers. */}
      {isNewHireType(type) && <NewHirePacketCard ticket={ticket} type={type} />}
      {/* New hire form: create their Paychex account (handlers only). */}
      {isNewHireType(type) && can_handle && <NewHirePaychexCard ticket={ticket} type={type} attachments={attachments} onSent={() => load()} />}

      {/* Answers */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h3 className="text-sm font-bold text-text-primary mb-2">Details</h3>
        <DynamicAnswers schema={type?.schema || []} data={ticket.data || {}} />
      </div>

      {/* Submitted attachments */}
      {submitAttachments.length > 0 && (
        <div className="bg-surface border border-border rounded-xl p-5">
          <h3 className="text-sm font-bold text-text-primary mb-2">Attachments</h3>
          <ul className="space-y-1.5">
            {submitAttachments.map(a => <AttachmentRow key={a.id} att={a} canShare={can_handle} attachments={attachments} canCombine={can_handle || is_submitter} onChanged={load} />)}
          </ul>
        </div>
      )}

      {/* Activity / comments */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <h3 className="text-sm font-bold text-text-primary mb-3">Activity</h3>
        <div className="space-y-3">
          {comments.length === 0 && <p className="text-sm text-text-muted">No activity yet.</p>}
          {comments.map(c => {
            const catt = attachments.filter(a => a.comment_id === c.id)
            return (
              <div key={c.id} className={c.system ? 'flex items-center gap-2 text-xs text-text-muted' : 'border border-border rounded-lg p-3 bg-bg/40'}>
                {c.system ? (
                  <><span className="w-1.5 h-1.5 rounded-full bg-text-muted/50 shrink-0" /><span className="font-medium text-text-primary">{c.author_name}</span><span>{c.body}</span><span className="ml-auto">{fmtDate(c.created_at)}</span></>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-text-primary">{c.author_name}</span>
                      <span className="text-[11px] text-text-muted">{fmtDate(c.created_at)}</span>
                    </div>
                    <p className="text-sm text-text-primary"><MentionText body={c.body} currentUserId={current_user_id} /></p>
                    {catt.length > 0 && <ul className="mt-2 space-y-1">{catt.map(a => <AttachmentRow key={a.id} att={a} canShare={can_handle} attachments={attachments} canCombine={can_handle || is_submitter} onChanged={load} />)}</ul>}
                  </>
                )}
              </div>
            )
          })}
        </div>

        {/* Add comment — handlers or the submitter. @ mentions someone. */}
        {canComment && (
        <div className="mt-4 pt-4 border-t border-border space-y-2">
          <MentionComposer
            value={comment}
            onChange={setComment}
            staff={staff}
            currentUserId={current_user_id}
            rows={2}
            placeholder="Add a progress note… use @ to mention someone"
            onEnter={postComment}
          />
          <div className="flex items-center justify-between gap-2">
            <input type="file" multiple onChange={e => setCommentFiles(prev => [...prev, ...Array.from(e.target.files)])}
              className="block text-xs text-text-muted file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-wcs-red/10 file:text-wcs-red" />
            <button onClick={postComment} disabled={posting || (!comment.trim() && commentFiles.length === 0)}
              className="px-4 py-1.5 text-sm font-semibold rounded-lg bg-wcs-red text-white hover:bg-wcs-red/90 disabled:opacity-40 shrink-0">
              {posting ? 'Posting…' : 'Post'}
            </button>
          </div>
          {commentFiles.length > 0 && (
            <ul className="space-y-1">
              {commentFiles.map((f, i) => (
                <li key={i} className="flex items-center justify-between text-xs bg-bg border border-border rounded-lg px-2.5 py-1.5">
                  <span className="truncate">{f.name} <span className="text-text-muted">({fmtBytes(f.size)})</span></span>
                  <button onClick={() => setCommentFiles(commentFiles.filter((_, idx) => idx !== i))} className="text-red-500 ml-2 shrink-0">✕</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        )}
      </div>

      {/* Watchers */}
      {watchers.length > 0 && (
        <div className="bg-surface border border-border rounded-xl p-5">
          <h3 className="text-sm font-bold text-text-primary mb-2">Watchers</h3>
          <div className="flex flex-wrap gap-1.5">
            {watchers.map(w => (
              <span key={w.staff_user_id} className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2.5 py-1 text-xs text-text-primary">
                {w.name}
                <span className="text-[10px] text-text-muted">· {w.reason}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function AttachmentRow({ att, canShare = false, attachments = [], canCombine = false, onChanged }) {
  // The public link, once minted, is the whole point: it survives logout and
  // never expires, so it is safe to paste into an email. Held in state so the
  // row reflects a share/revoke without refetching the ticket.
  const [shareUrl, setShareUrl] = useState(att.share_url || null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  async function open() {
    try {
      // The signed URL from the detail payload may have expired; mint a fresh one.
      const res = await ticketing.attachmentUrl(att.id)
      window.open(res.url || att.url, '_blank', 'noopener')
    } catch {
      if (att.url) window.open(att.url, '_blank', 'noopener')
    }
  }

  async function toggleShare() {
    setBusy(true); setErr('')
    try {
      const res = shareUrl
        ? await ticketing.unshareAttachment(att.id)
        : await ticketing.shareAttachment(att.id)
      setShareUrl(res.share_url || null)
    } catch (e) {
      setErr(e.message || 'Could not update the link')
    } finally {
      setBusy(false)
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  return (
    <li>
      <div className="flex items-center gap-2 text-xs bg-bg border border-border rounded-lg px-2.5 py-1.5">
        <button onClick={open} className="flex items-center gap-2 flex-1 min-w-0 text-left hover:text-wcs-red">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5 text-wcs-red shrink-0">
            <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
          </svg>
          <span className="truncate text-text-primary font-medium">{att.file_name}</span>
        </button>
        <span className="text-text-muted shrink-0">{fmtBytes(att.size_bytes)}</span>
        {canShare && (
          <button onClick={toggleShare} disabled={busy}
            title={shareUrl ? 'Stop sharing — the public link stops working immediately' : 'Create a public link anyone can open, with no login and no expiry'}
            className={`shrink-0 px-2 py-1 rounded-md border text-[11px] font-semibold disabled:opacity-50 ${
              shareUrl
                ? 'border-green-300 bg-green-100 text-green-700 hover:bg-green-200'
                : 'border-border text-text-muted hover:border-wcs-red hover:text-wcs-red'
            }`}>
            {busy ? '…' : shareUrl ? 'Shared' : 'Share'}
          </button>
        )}
      </div>

      <ZipCombine att={att} attachments={attachments} canCombine={canCombine} onDone={onChanged} />

      {shareUrl && (
        <div className="mt-1 ml-2.5 flex items-center gap-2">
          <code className="flex-1 min-w-0 truncate text-[11px] text-text-muted bg-bg/60 border border-border rounded px-2 py-1">{shareUrl}</code>
          <button onClick={copyLink}
            className={`relative shrink-0 px-2 py-1 rounded-md border text-[11px] font-semibold ${
              copied ? 'bg-green-100 text-green-700 border-green-300' : 'border-border text-text-muted hover:border-wcs-red hover:text-wcs-red'
            }`}>
            <span className={copied ? 'opacity-0' : 'opacity-100'}>Copy link</span>
            {copied && (
              <span className="absolute inset-0 flex items-center justify-center gap-1 text-green-700">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                Copied!
              </span>
            )}
          </button>
        </div>
      )}
      {shareUrl && (
        <p className="mt-1 ml-2.5 text-[11px] text-text-muted">
          Anyone with this link can open the file — no login, no expiry. Click <span className="font-semibold">Shared</span> to turn it off.
        </p>
      )}
      {err && <p className="mt-1 ml-2.5 text-[11px] text-wcs-red">{err}</p>}
    </li>
  )
}
