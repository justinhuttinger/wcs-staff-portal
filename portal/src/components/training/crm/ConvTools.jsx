// Practice GHL Conversations > Snippets and Trigger Links, plus the composer
// pickers that insert them. Snippets are saved replies with merge fields
// ({{contact.first_name}}, {{user.first_name}}) filled in on insert; trigger
// links are tracked links whose URL goes into the message.
import { useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { useOutside } from './ui'
import { ME } from './crmData'
import { Field, GModal, Select } from './Form'
import { fillMergeFields } from '../sim/defaults'

export const USER = { first_name: ME.name.split(' ')[0], name: ME.name }
const newId = (p) => `${p}-${Date.now().toString(36)}`
const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' }) : 'Default')
const match = (q, ...xs) => !q.trim() || xs.some(x => String(x || '').toLowerCase().includes(q.trim().toLowerCase()))

function Page({ title, sub, onAdd, addLabel, q, setQ, children }) {
  return (
    <div className="gx-ma">
      <div className="gx-ma-hd">
        <div><h1>{title}</h1><p>{sub}</p></div>
        <button type="button" className="ghl-btn pri" onClick={onAdd}><Icon n="plus" size={16} />{addLabel}</button>
      </div>
      <div className="gx-ma-card">
        <div className="gx-ma-f">
          <span className="gx-sbox"><Icon n="search" size={16} /><input placeholder="Search" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></span>
        </div>
        {children}
      </div>
    </div>
  )
}

function RowMenu({ onEdit, onDelete, onClose }) {
  const ref = useRef(null)
  useOutside(ref, onClose)
  return (
    <div ref={ref} className="ghl-menu" style={{ position: 'absolute', right: 8, top: 34, width: 140, zIndex: 5 }}>
      <button type="button" className="ghl-opt" onClick={onEdit}>Edit</button>
      <button type="button" className="ghl-opt" style={{ color: '#d92d20' }} onClick={onDelete}>Delete</button>
    </div>
  )
}

function Confirm({ what, onYes, onClose }) {
  return (
    <GModal title={`Delete ${what}`} onClose={onClose} width={420}
      foot={<><button type="button" className="ghl-btn" onClick={onClose}>Cancel</button><button type="button" className="ghl-btn pri" style={{ background: '#d92d20', borderColor: '#d92d20' }} onClick={onYes}>Delete</button></>}>
      <p style={{ margin: 0 }}>Are you sure you want to delete <b>{what}</b>? This can&apos;t be undone.</p>
    </GModal>
  )
}

// ---- Snippets ----
function SnippetDialog({ init, onSave, onClose }) {
  const [f, setF] = useState({ name: '', body: '', kind: 'text', ...init })
  const ok = f.name.trim() && f.body.trim()
  return (
    <GModal title={init.id ? 'Edit Snippet' : 'Add Snippet'} onClose={onClose} width={600}
      foot={<><button type="button" className="ghl-btn" onClick={onClose}>Cancel</button><button type="button" className="ghl-btn pri" disabled={!ok} onClick={() => onSave(f)}>Save</button></>}>
      <Field label="Name" req><input className="gx-in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Snippet name" aria-label="Snippet name" /></Field>
      <Field label="Type"><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[['text', 'Text'], ['email', 'Email']]} aria-label="Type" /></Field>
      <Field label="Message" req>
        <textarea className="gx-in" rows={5} style={{ height: 'auto', padding: 10, resize: 'vertical' }} value={f.body}
          onChange={(e) => setF({ ...f, body: e.target.value })} aria-label="Snippet message" />
      </Field>
      <div className="gx-hint">Custom values: {'{{contact.first_name}}'}, {'{{contact.name}}'}, {'{{user.first_name}}'}. They fill in when you insert the snippet.</div>
    </GModal>
  )
}

export function Snippets({ state, dispatch }) {
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState(null)
  const [menu, setMenu] = useState(null)
  const [del, setDel] = useState(null)
  const list = (state.snippets || []).filter(s => match(q, s.name, s.body))
  const save = (f) => { dispatch({ type: 'save_snippet', snippet_id: f.id || newId('snip'), name: f.name, body: f.body, kind: f.kind }); setDialog(null) }
  return (
    <Page title="Snippets" sub="Save the replies you send most, then insert them from the message box." addLabel="Add Snippet" onAdd={() => setDialog({})} q={q} setQ={setQ}>
      <table className="gx-ma-t">
        <thead><tr><th>Name</th><th>Message</th><th>Type</th><th>Last Updated</th><th /></tr></thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 32, color: '#667085' }}>No snippets found</td></tr>}
          {list.map(s => (
            <tr key={s.id} data-snippet={s.id}>
              <td><b>{s.name}</b></td>
              <td style={{ maxWidth: 520, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.body}</td>
              <td>{s.kind === 'email' ? 'Email' : 'Text'}</td>
              <td>{when(s.updated_at)}</td>
              <td style={{ position: 'relative', width: 56 }}>
                <button type="button" className="ghl-kebab" aria-label={`Actions for ${s.name}`} onClick={() => setMenu(menu === s.id ? null : s.id)}><Icon n="dotsV" size={18} /></button>
                {menu === s.id && <RowMenu onClose={() => setMenu(null)} onEdit={() => { setMenu(null); setDialog(s) }} onDelete={() => { setMenu(null); setDel(s) }} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {dialog && <SnippetDialog init={dialog} onClose={() => setDialog(null)} onSave={save} />}
      {del && <Confirm what={del.name} onClose={() => setDel(null)} onYes={() => { dispatch({ type: 'delete_snippet', snippet_id: del.id }); setDel(null) }} />}
    </Page>
  )
}

// ---- Trigger Links ----
function LinkDialog({ init, onSave, onClose }) {
  const [f, setF] = useState({ name: '', url: 'https://', ...init })
  const ok = f.name.trim() && /^https?:\/\/\S+\.\S+/i.test(f.url.trim())
  return (
    <GModal title={init.id ? 'Edit Link' : 'Add Link'} onClose={onClose} width={520}
      foot={<><button type="button" className="ghl-btn" onClick={onClose}>Cancel</button><button type="button" className="ghl-btn pri" disabled={!ok} onClick={() => onSave(f)}>Save</button></>}>
      <Field label="Name" req><input className="gx-in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Link name" /></Field>
      <Field label="Link URL" req><input className="gx-in" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} aria-label="Link URL" /></Field>
    </GModal>
  )
}

export function TriggerLinks({ state, dispatch }) {
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState(null)
  const [menu, setMenu] = useState(null)
  const [del, setDel] = useState(null)
  const [copied, setCopied] = useState(null)
  const list = (state.trigger_links || []).filter(l => match(q, l.name, l.url))
  const save = (f) => { dispatch({ type: 'save_trigger_link', link_id: f.id || newId('tl'), name: f.name, url: f.url.trim() }); setDialog(null) }
  return (
    <Page title="Trigger Links" sub="Tracked links. When a contact clicks one, workflows can react to it." addLabel="Add Link" onAdd={() => setDialog({})} q={q} setQ={setQ}>
      <table className="gx-ma-t">
        <thead><tr><th>Name</th><th>Link URL</th><th>Link Key</th><th>Clicked</th><th /></tr></thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 32, color: '#667085' }}>No links found</td></tr>}
          {list.map(l => (
            <tr key={l.id} data-link={l.id}>
              <td><b>{l.name}</b></td>
              <td>{l.url}</td>
              <td>
                <button type="button" className="ghl-btn" style={{ height: 28 }} onClick={() => { navigator.clipboard?.writeText(`{{trigger_link.${l.id}}}`).catch(() => {}); setCopied(l.id) }}>
                  {copied === l.id ? 'Copied' : 'Copy key'}
                </button>
              </td>
              <td>{l.clicks || 0}</td>
              <td style={{ position: 'relative', width: 56 }}>
                <button type="button" className="ghl-kebab" aria-label={`Actions for ${l.name}`} onClick={() => setMenu(menu === l.id ? null : l.id)}><Icon n="dotsV" size={18} /></button>
                {menu === l.id && <RowMenu onClose={() => setMenu(null)} onEdit={() => { setMenu(null); setDialog(l) }} onDelete={() => { setMenu(null); setDel(l) }} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {dialog && <LinkDialog init={dialog} onClose={() => setDialog(null)} onSave={save} />}
      {del && <Confirm what={del.name} onClose={() => setDel(null)} onYes={() => { dispatch({ type: 'delete_trigger_link', link_id: del.id }); setDel(null) }} />}
    </Page>
  )
}

// ---- Composer pickers ----
// kind 'snippet' inserts the filled-in body; kind 'link' inserts the URL.
export function InsertPicker({ kind, state, contact, onPick, onClose }) {
  const ref = useRef(null)
  useOutside(ref, onClose)
  const [q, setQ] = useState('')
  const items = useMemo(() => (kind === 'snippet'
    ? (state.snippets || []).filter(s => s.kind !== 'email' && match(q, s.name, s.body)).map(s => ({ id: s.id, name: s.name, sub: s.body, text: fillMergeFields(s.body, contact, USER) }))
    : (state.trigger_links || []).filter(l => match(q, l.name, l.url)).map(l => ({ id: l.id, name: l.name, sub: l.url, text: l.url }))), [kind, state, contact, q])
  return (
    <div ref={ref} className="gx-ins" role="dialog" aria-label={kind === 'snippet' ? 'Snippets' : 'Trigger Links'}>
      <div className="gx-ins-h">{kind === 'snippet' ? 'Snippets' : 'Trigger Links'}</div>
      <span className="gx-sbox"><Icon n="search" size={16} /><input autoFocus placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></span>
      <div className="gx-ins-l">
        {items.length === 0 && <div className="gx-ins-none">Nothing found</div>}
        {items.map(it => (
          <button key={it.id} type="button" className="gx-ins-o" onClick={() => onPick(it.text)}>
            <b className="trunc">{it.name}</b><small className="trunc">{it.sub}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
