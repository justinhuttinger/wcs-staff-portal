import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  getAdsManagerCampaigns, getAdsManagerAdsets, createAdsManagerCampaign, createAdsManagerAdset, createAdsManagerAds,
  searchAdsManagerLocations, searchAdsManagerDetailed, searchAdsManagerLocales, getAdsManagerAudiences,
  getAdsManagerSavedAudiences, estimateAdsManagerAudience, getAdsManagerPagePosts, previewAdsManagerVariant,
} from '../../../lib/api'
import { MediaPicker, MediaThumb, assetToVariantFields } from '../../adsmanager/MediaPicker'
import { inputCls, btnPrimary, btnGhost } from '../ui'
import { useMetaAccount, InstantFormChooser } from './InstantForms'
import {
  OBJECTIVES, CONVERSIONS, PIXEL_EVENTS, BID_STRATEGIES, SPECIAL_CATEGORIES, ATTRIBUTION, CTAS, PLACEMENT_GROUPS, DAYS,
  conversionFor, buildTargeting, buildAdsetBody, campaignProblems, adsetProblems, adProblems,
} from './metaBuild'

// The full Meta builder: campaign, ad set and ad on one screen, step by step,
// the way Ads Manager lays it out, with the audience size and a live preview
// beside the form. Publishing creates each level in order and remembers what
// it made, so a failure part-way can be fixed and retried without duplicates.
//
// start: { campaignId?, adsetId?, formId?, pageId? } opens it partway in.

const STEPS = [
  { key: 'campaign', label: 'Campaign' },
  { key: 'adset', label: 'Ad set' },
  { key: 'ad', label: 'Ad' },
  { key: 'review', label: 'Review & publish' },
]
const LIMITS = { message: 125, headline: 40, description: 30 }
const money = (v) => Number(String(v ?? '').replace(/[$,]/g, ''))
const fmtBudget = (minor) => (minor ? `$${(Number(minor) / 100).toLocaleString()}` : '')
const monthName = () => new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

function initialState(account, start) {
  const page = (account?.pages || []).find(p => p.id === start.pageId) || (account?.pages || [])[0] || {}
  return {
    campaign: {
      existingId: start.campaignId || '', name: '', objective: 'OUTCOME_LEADS', special: [], specialCountries: ['US'],
      cbo: false, budgetType: 'daily', budget: '50', bidStrategy: 'LOWEST_COST_WITHOUT_CAP', bidAmount: '', spendCap: '',
    },
    adset: {
      existingId: start.adsetId || '', name: '', objective: 'OUTCOME_LEADS', conversion: 'FORM', goal: 'LEAD_GENERATION', pageId: page.id || '',
      event: 'LEAD', attribution: '7c1v', budgetType: 'daily', budget: '25', bidStrategy: 'LOWEST_COST_WITHOUT_CAP', bidAmount: '',
      minSpend: '', maxSpend: '', start: '', end: '', schedule: [], freqMax: '', freqDays: '7', manyVersions: false,
      audience: {
        savedId: '', locations: [], locationTypes: 'all', ageMin: 18, ageMax: 65, gender: 'all',
        detailed: [], narrow: [], excludeDetailed: [], languages: [], customInclude: [], customExclude: [], advantage: false,
      },
      placements: { auto: true, positions: Object.fromEntries(PLACEMENT_GROUPS.map(g => [g.platform, g.platform === 'audience_network' ? [] : g.positions.map(p => p.value)])), devices: ['mobile', 'desktop'] },
    },
    ad: {
      name: '', pageId: page.id || '', instagramId: page.instagram_id || '', format: 'single', asset: null,
      cards: [{ asset: null, headline: '', description: '', link: '' }, { asset: null, headline: '', description: '', link: '' }],
      postId: '', message: '', headline: '', description: '', cta: 'SIGN_UP', link: '', displayLink: '', phone: '',
      formId: start.formId || '', urlTags: '', advantagePlus: false,
    },
    turnOn: false,
  }
}

export default function MetaBuilder({ start = {}, onClose, onPublished }) {
  const { account, error: accErr } = useMetaAccount()
  const [s, setS] = useState(null)
  const [step, setStep] = useState(start.adsetId ? 'ad' : start.campaignId ? 'adset' : 'campaign')
  const [campaigns, setCampaigns] = useState([])
  const [adsets, setAdsets] = useState([])
  const [created, setCreated] = useState({})
  const [publishing, setPublishing] = useState(false)
  const [log, setLog] = useState([])

  useEffect(() => { if (account && !s) setS(initialState(account, start)) }, [account, s, start])
  useEffect(() => { getAdsManagerCampaigns({ status: 'all' }).then(r => setCampaigns(r.data || [])).catch(() => {}) }, [])
  const campId = s?.campaign.existingId
  useEffect(() => {
    if (!campId) { setAdsets([]); return }
    getAdsManagerAdsets({ campaign_id: campId, status: 'all' }).then(r => setAdsets(r.data || [])).catch(() => setAdsets([]))
  }, [campId])
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e) => { if (e.key === 'Escape' && !publishing) onClose() }
    document.addEventListener('keydown', esc)
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', esc) }
  }, [onClose, publishing])

  const existingCampaign = campaigns.find(c => c.id === s?.campaign.existingId) || null
  const existingAdset = adsets.find(a => a.id === s?.adset.existingId) || null
  const objective = existingCampaign?.objective || s?.campaign.objective || 'OUTCOME_LEADS'
  const cbo = existingCampaign ? !!(existingCampaign.daily_budget || existingCampaign.lifetime_budget) : !!s?.campaign.cbo
  const conversion = existingAdset
    ? { destination: existingAdset.destination_type }
    : conversionFor(objective, s?.adset.conversion)
  const destination = conversion?.destination || null

  // Keep the ad set's objective in step with the campaign, and its conversion
  // and goal valid for that objective.
  useEffect(() => {
    if (!s) return
    const a = s.adset
    if (a.objective === objective && conversionFor(objective, a.conversion)?.value === a.conversion) return
    const conv = conversionFor(objective, a.conversion)
    setS(x => ({ ...x, adset: { ...x.adset, objective, conversion: conv.value, goal: conv.goals[0].value } }))
  }, [objective, s])

  if (!s) {
    return createPortal(
      <div className="fixed inset-0 z-[140] bg-bg flex items-center justify-center">
        <p className="text-sm text-text-muted">{accErr || 'Loading your ad account…'}</p>
        {accErr && <button type="button" className={`${btnGhost} ml-3`} onClick={onClose}>Close</button>}
      </div>, document.body)
  }

  const setC = (patch) => setS(x => ({ ...x, campaign: { ...x.campaign, ...patch } }))
  const setA = (patch) => setS(x => ({ ...x, adset: { ...x.adset, ...patch } }))
  const setAud = (patch) => setS(x => ({ ...x, adset: { ...x.adset, audience: { ...x.adset.audience, ...patch } } }))
  const setAd = (patch) => setS(x => ({ ...x, ad: { ...x.ad, ...patch } }))
  const pages = account.pages || []
  const pageName = (id) => pages.find(p => p.id === id)?.name || ''

  const problems = {
    campaign: campaignProblems(s.campaign),
    adset: adsetProblems(s.adset, { cbo, pixelId: account.pixel_id }),
    ad: [...adProblems(s.ad, { destination }), ...(destination === 'PHONE_CALL' && !s.ad.phone.trim() ? ['Add the phone number people call.'] : [])],
  }
  const allProblems = [...problems.campaign, ...problems.adset, ...problems.ad]

  function variant() {
    const ad = s.ad
    const link = destination === 'PHONE_CALL' ? `tel:${ad.phone.replace(/[^\d+]/g, '')}` : ad.link.trim()
    const base = { name: ad.name.trim(), message: ad.message, headline: ad.headline, description: ad.description, display_link: ad.displayLink || undefined }
    if (ad.format === 'carousel') {
      return { ...base, link, cards: ad.cards.filter(c => c.asset).map(c => ({ ...assetToVariantFields(c.asset), headline: c.headline, description: c.description, link: c.link.trim() || undefined })) }
    }
    if (ad.format === 'post') return { name: base.name, object_story_id: ad.postId }
    return { ...base, link, ...assetToVariantFields(ad.asset) }
  }
  function shared(adsetId) {
    const ad = s.ad
    return {
      adset_id: adsetId, page_id: ad.pageId, instagram_user_id: ad.instagramId || undefined,
      link: destination === 'PHONE_CALL' ? `tel:${ad.phone.replace(/[^\d+]/g, '')}` : ad.link.trim(),
      call_to_action: destination === 'PHONE_CALL' ? 'CALL_NOW' : ad.cta,
      lead_gen_form_id: destination === 'ON_AD' ? ad.formId : undefined,
      advantage_plus: ad.advantagePlus, url_tags: ad.urlTags || undefined,
      object_story_id: ad.format === 'post' ? ad.postId : undefined,
      status: s.turnOn ? 'ACTIVE' : 'PAUSED',
    }
  }

  async function publish() {
    setPublishing(true)
    const out = { ...created }
    const note = (line) => setLog(l => [...l, line])
    setLog([])
    try {
      let campaignId = s.campaign.existingId || out.campaignId
      if (!campaignId) {
        note('Creating campaign…')
        const c = s.campaign
        const camp = await createAdsManagerCampaign({
          name: c.name.trim(), objective, status: s.turnOn ? 'ACTIVE' : 'PAUSED',
          special_ad_categories: c.special, special_ad_category_country: c.special.length ? c.specialCountries : undefined,
          daily_budget: c.cbo && c.budgetType === 'daily' ? money(c.budget) : undefined,
          lifetime_budget: c.cbo && c.budgetType === 'lifetime' ? money(c.budget) : undefined,
          bid_strategy: c.cbo ? c.bidStrategy : undefined,
          spend_cap: money(c.spendCap) > 0 ? money(c.spendCap) : undefined,
          is_adset_budget_sharing_enabled: false,
        })
        campaignId = out.campaignId = camp.id
        setCreated({ ...out })
        note(`✓ Campaign "${camp.name}"`)
      }
      let adsetId = s.adset.existingId || out.adsetId
      if (!adsetId) {
        note('Creating ad set…')
        const body = buildAdsetBody(s.adset, { campaignId, campaignBudget: cbo, pixelId: account.pixel_id })
        if (cbo && s.campaign.cbo && s.campaign.bidStrategy !== 'LOWEST_COST_WITHOUT_CAP') {
          body.bid_strategy = s.campaign.bidStrategy
          body.bid_amount = money(s.campaign.bidAmount)
        }
        const as = await createAdsManagerAdset(body)
        adsetId = out.adsetId = as.id
        setCreated({ ...out })
        note(`✓ Ad set "${as.name}"`)
      }
      if (!out.adId) {
        note('Creating ad…')
        const r = await createAdsManagerAds({ ...shared(adsetId), variants: [variant()] })
        const res = (r.results || [])[0]
        if (!res || !res.ok) throw new Error(res?.error || 'Meta did not create the ad')
        out.adId = res.ad_id
        setCreated({ ...out })
        note(`✓ Ad "${s.ad.name.trim()}"`)
      }
      note(s.turnOn ? 'Published and turned on. Meta reviews new ads before they deliver, usually within a day.' : 'Published, turned off. Turn it on from the Meta page when you are ready.')
      onPublished?.({ campaignId, adsetId, adId: out.adId })
    } catch (e) {
      note(`✗ ${e.message}`)
      note('Fix the problem and press Publish again; what was already created is kept and reused.')
    } finally {
      setPublishing(false)
    }
  }

  const done = !!created.adId
  const stepIdx = STEPS.findIndex(x => x.key === step)

  return createPortal(
    <div className="fixed inset-0 z-[140] bg-bg flex flex-col" role="dialog" aria-modal="true" aria-label="Create a Meta ad">
      <header className="flex items-center gap-3 px-5 py-3 border-b border-border bg-surface">
        <h2 className="text-base font-bold text-text-primary">Create</h2>
        <nav className="flex items-center gap-1 ml-4 overflow-x-auto" aria-label="Steps">
          {STEPS.map((st, i) => {
            const n = problems[st.key]?.length || 0
            const on = st.key === step
            return (
              <button key={st.key} type="button" onClick={() => setStep(st.key)} aria-current={on ? 'step' : undefined}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${on ? 'bg-text-primary text-white' : 'text-text-muted hover:text-text-primary'}`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${on ? 'bg-white/20' : n ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>{st.key === 'review' ? i + 1 : n ? n : '✓'}</span>
                {st.label}
              </button>
            )
          })}
        </nav>
        <button type="button" className="ml-auto text-2xl leading-none text-text-muted hover:text-text-primary px-2" onClick={onClose} disabled={publishing} aria-label="Close">×</button>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[1280px] mx-auto px-5 py-6 grid lg:grid-cols-[minmax(0,1fr)_360px] gap-6">
          <div className="space-y-4 min-w-0">
            {step === 'campaign' && <CampaignStep c={s.campaign} setC={setC} campaigns={campaigns} objective={objective} />}
            {step === 'adset' && <AdsetStep a={s.adset} setA={setA} setAud={setAud} adsets={adsets} account={account} objective={objective} cbo={cbo} campaignChosen={!!s.campaign.existingId} />}
            {step === 'ad' && <AdStep ad={s.ad} setAd={setAd} pages={pages} destination={destination} adsetPage={existingAdset ? existingAdset.promoted_object?.page_id : s.adset.pageId} />}
            {step === 'review' && <Review s={s} setS={setS} objective={objective} cbo={cbo} destination={destination} existingCampaign={existingCampaign} existingAdset={existingAdset}
              problems={allProblems} publishing={publishing} log={log} done={done} onPublish={publish} pageName={pageName} onClose={onClose} />}

            {step !== 'review' && problems[step]?.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs px-3 py-2">
                <p className="font-semibold mb-1">Still needed</p>
                <ul className="list-disc pl-4 space-y-0.5">{problems[step].map(p => <li key={p}>{p}</li>)}</ul>
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button type="button" className={btnGhost} disabled={stepIdx === 0} onClick={() => setStep(STEPS[stepIdx - 1].key)}>Back</button>
              {step !== 'review' && <button type="button" className={btnPrimary} onClick={() => setStep(STEPS[stepIdx + 1].key)}>Next: {STEPS[stepIdx + 1].label}</button>}
            </div>
          </div>
          <aside className="space-y-4 lg:sticky lg:top-0 self-start">
            {(step === 'campaign' || step === 'adset') && <AudienceEstimate adset={s.adset} />}
            {(step === 'ad' || step === 'review') && <AdPreview ad={s.ad} destination={destination} variant={variant} shared={() => shared(created.adsetId || s.adset.existingId || '0')} pageName={pageName(s.ad.pageId)} />}
            <Summary s={s} objective={objective} cbo={cbo} existingCampaign={existingCampaign} existingAdset={existingAdset} pageName={pageName} />
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// ------------------------------------------------------------------ pieces

function Card({ title, sub, children, right }) {
  return (
    <section className="bg-surface rounded-xl border border-border p-5 space-y-3">
      {(title || right) && (
        <div className="flex items-start gap-3">
          <div className="flex-1">
            {title && <h3 className="text-sm font-bold text-text-primary">{title}</h3>}
            {sub && <p className="text-[11px] text-text-muted mt-0.5">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
function L({ label, hint, children, count, limit }) {
  return (
    <label className="block">
      <span className="flex items-center text-xs font-semibold text-text-primary mb-1">{label}
        {limit ? <span className={`ml-auto text-[10px] font-normal ${count > limit ? 'text-amber-700' : 'text-text-muted'}`}>{count}/{limit}</span> : null}
      </span>
      {children}
      {hint && <span className="block text-[11px] text-text-muted mt-1">{hint}</span>}
    </label>
  )
}
function Tiles({ options, value, onChange, cols = 3 }) {
  return (
    <div className={`grid gap-2 ${cols === 2 ? 'sm:grid-cols-2' : cols === 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'sm:grid-cols-3'}`}>
      {options.map(o => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`text-left rounded-lg border-2 p-2.5 transition-colors ${value === o.value ? 'border-wcs-red bg-wcs-red/5' : 'border-border hover:border-text-muted'}`}>
          <span className="block text-sm font-semibold text-text-primary">{o.label}</span>
          {o.hint && <span className="block text-[11px] text-text-muted leading-snug mt-0.5">{o.hint}</span>}
        </button>
      ))}
    </div>
  )
}
function Seg({ options, value, onChange }) {
  return (
    <div className="inline-flex rounded-lg border border-border p-0.5 bg-bg">
      {options.map(o => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`px-3 py-1 rounded-md text-xs font-semibold ${value === o.value ? 'bg-surface shadow-sm text-text-primary' : 'text-text-muted'}`}>{o.label}</button>
      ))}
    </div>
  )
}
function Toggle({ on, onChange, label, sub }) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} className="mt-0.5 accent-wcs-red" />
      <span className="text-xs"><span className="font-semibold text-text-primary block">{label}</span>{sub && <span className="text-text-muted">{sub}</span>}</span>
    </label>
  )
}
function Chips({ items, onRemove, tone = 'default' }) {
  if (!items.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(it => (
        <span key={it.key} className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-[11px] border ${tone === 'exclude' ? 'border-red-200 bg-red-50 text-red-800' : 'border-border bg-bg text-text-primary'}`}>
          {it.label}
          <button type="button" onClick={() => onRemove(it.key)} className="text-text-muted hover:text-wcs-red px-0.5" aria-label={`Remove ${it.label}`}>×</button>
        </span>
      ))}
    </div>
  )
}

// Debounced typeahead against one of Meta's search endpoints.
function Search({ placeholder, search, render, onPick }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const t = useRef(null)
  useEffect(() => {
    clearTimeout(t.current)
    if (q.trim().length < 2) { setRows([]); return }
    t.current = setTimeout(() => {
      setBusy(true)
      search(q.trim()).then(r => setRows(r.data || [])).catch(() => setRows([])).finally(() => setBusy(false))
    }, 350)
    return () => clearTimeout(t.current)
  }, [q, search])
  return (
    <div className="relative">
      <input className={inputCls} value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} />
      {(rows.length > 0 || busy) && (
        <div className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
          {busy && <p className="px-3 py-2 text-xs text-text-muted">Searching…</p>}
          {rows.map((r, i) => (
            <button key={i} type="button" className="w-full text-left px-3 py-2 text-xs hover:bg-bg border-b border-border/60 last:border-0"
              onClick={() => { onPick(r); setQ(''); setRows([]) }}>{render(r)}</button>
          ))}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ campaign

function CampaignStep({ c, setC, campaigns, objective }) {
  const usable = campaigns.filter(x => x.status !== 'DELETED' && x.status !== 'ARCHIVED')
  return (
    <>
      <Card title="Campaign" sub="New, or add to one that already exists.">
        <Seg options={[{ value: 'new', label: 'New campaign' }, { value: 'existing', label: 'Existing campaign' }]} value={c.existingId ? 'existing' : 'new'}
          onChange={v => setC({ existingId: v === 'existing' ? (usable[0]?.id || '') : '' })} />
        {c.existingId ? (
          <L label="Campaign">
            <select className={inputCls} value={c.existingId} onChange={e => setC({ existingId: e.target.value })}>
              {usable.map(x => <option key={x.id} value={x.id}>{x.name} · {OBJECTIVES.find(o => o.value === x.objective)?.label || x.objective}{x.daily_budget ? ` · ${fmtBudget(x.daily_budget)}/day` : ''}</option>)}
            </select>
          </L>
        ) : (
          <L label="Campaign name" hint="Tip: put the club first (e.g. Salem | Free week | Dec 2026) so spend lands on the right club in Budget and Reporting.">
            <input className={inputCls} value={c.name} onChange={e => setC({ name: e.target.value })} placeholder={`Salem | Free week | ${monthName()}`} />
          </L>
        )}
      </Card>
      {!c.existingId && (
        <>
          <Card title="Objective" sub="What you want people to do. It decides which goals and destinations the ad set can use.">
            <Tiles options={OBJECTIVES} value={c.objective} onChange={v => setC({ objective: v })} cols={5} />
          </Card>
          <Card title="Special ad categories" sub="Only for ads about employment, housing, financial products or social issues. Gym offers need none.">
            <div className="flex flex-wrap gap-2">
              {SPECIAL_CATEGORIES.map(o => {
                const on = c.special.includes(o.value)
                return <button key={o.value} type="button" aria-pressed={on} onClick={() => setC({ special: on ? c.special.filter(x => x !== o.value) : [...c.special, o.value] })}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${on ? 'bg-wcs-red text-white border-wcs-red' : 'border-border text-text-muted'}`}>{o.label}</button>
              })}
            </div>
            {c.special.length > 0 && <L label="Countries" hint="Two-letter codes, comma separated."><input className={inputCls} value={c.specialCountries.join(', ')} onChange={e => setC({ specialCountries: e.target.value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean) })} /></L>}
          </Card>
          <Card title="Budget" sub="Advantage campaign budget lets Meta move one budget between ad sets. Off, each ad set has its own.">
            <Toggle on={c.cbo} onChange={v => setC({ cbo: v })} label="Advantage campaign budget" sub="One budget for the whole campaign." />
            {c.cbo && (
              <div className="grid sm:grid-cols-3 gap-3">
                <L label="Budget type"><select className={inputCls} value={c.budgetType} onChange={e => setC({ budgetType: e.target.value })}><option value="daily">Daily budget</option><option value="lifetime">Lifetime budget</option></select></L>
                <L label="Amount ($)"><input className={inputCls} inputMode="decimal" value={c.budget} onChange={e => setC({ budget: e.target.value })} /></L>
                <L label="Bid strategy"><select className={inputCls} value={c.bidStrategy} onChange={e => setC({ bidStrategy: e.target.value })}>{BID_STRATEGIES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</select></L>
                {c.bidStrategy !== 'LOWEST_COST_WITHOUT_CAP' && <L label={`${BID_STRATEGIES.find(b => b.value === c.bidStrategy)?.amount} ($)`}><input className={inputCls} inputMode="decimal" value={c.bidAmount} onChange={e => setC({ bidAmount: e.target.value })} /></L>}
              </div>
            )}
            <L label="Campaign spending limit ($, optional)" hint="Meta stops the whole campaign once it has spent this much, ever."><input className={`${inputCls} max-w-[200px]`} inputMode="decimal" value={c.spendCap} onChange={e => setC({ spendCap: e.target.value })} /></L>
          </Card>
        </>
      )}
      {c.existingId && <p className="text-xs text-text-muted">Objective: {OBJECTIVES.find(o => o.value === objective)?.label}. Budget and bidding stay as they are on that campaign.</p>}
    </>
  )
}

// ------------------------------------------------------------------ ad set

function AdsetStep({ a, setA, setAud, adsets, account, objective, cbo, campaignChosen }) {
  const pages = account.pages || []
  const convs = CONVERSIONS[objective] || []
  const conv = conversionFor(objective, a.conversion)
  const usable = adsets.filter(x => x.status !== 'DELETED' && x.status !== 'ARCHIVED')
  return (
    <>
      <Card title="Ad set" sub={campaignChosen ? 'New, or add the ad to one already in this campaign.' : 'Who sees the ad, where, when and for how much.'}>
        {campaignChosen && (
          <Seg options={[{ value: 'new', label: 'New ad set' }, { value: 'existing', label: 'Existing ad set' }]} value={a.existingId ? 'existing' : 'new'}
            onChange={v => setA({ existingId: v === 'existing' ? (usable[0]?.id || '') : '' })} />
        )}
        {a.existingId ? (
          <L label="Ad set">
            <select className={inputCls} value={a.existingId} onChange={e => setA({ existingId: e.target.value })}>
              {usable.map(x => <option key={x.id} value={x.id}>{x.name}{x.destination_type === 'ON_AD' ? ' · Instant form' : ''}</option>)}
            </select>
          </L>
        ) : (
          <L label="Ad set name"><input className={inputCls} value={a.name} onChange={e => setA({ name: e.target.value })} placeholder="e.g. Salem | 10mi | 21-55" /></L>
        )}
      </Card>
      {!a.existingId && (
        <>
          <Card title="Conversion" sub="Where the result happens and what Meta should get you the most of.">
            {convs.length > 1 && <Tiles options={convs} value={conv.value} onChange={v => { const c = conversionFor(objective, v); setA({ conversion: v, goal: c.goals[0].value }) }} />}
            <div className="grid sm:grid-cols-2 gap-3">
              <L label="Performance goal"><select className={inputCls} value={a.goal} onChange={e => setA({ goal: e.target.value })}>{conv.goals.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}</select></L>
              {conv.needs === 'page' && <L label="Facebook Page"><select className={inputCls} value={a.pageId} onChange={e => setA({ pageId: e.target.value })}>{pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></L>}
              {['OFFSITE_CONVERSIONS'].includes(a.goal) && <L label="Conversion event" hint={account.pixel_id ? `Pixel ${account.pixel_id}` : 'No pixel set (META_PIXEL_ID)'}><select className={inputCls} value={a.event} onChange={e => setA({ event: e.target.value })}>{PIXEL_EVENTS.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></L>}
              {['OFFSITE_CONVERSIONS', 'VALUE'].includes(a.goal) && <L label="Attribution setting"><select className={inputCls} value={a.attribution} onChange={e => setA({ attribution: e.target.value })}>{ATTRIBUTION.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></L>}
            </div>
          </Card>

          <Card title="Budget & schedule">
            {cbo ? (
              <>
                <p className="text-xs text-text-muted">The campaign holds the budget. You can still set spending limits for this ad set.</p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <L label="Daily minimum ($, optional)"><input className={inputCls} inputMode="decimal" value={a.minSpend} onChange={e => setA({ minSpend: e.target.value })} /></L>
                  <L label="Daily maximum ($, optional)"><input className={inputCls} inputMode="decimal" value={a.maxSpend} onChange={e => setA({ maxSpend: e.target.value })} /></L>
                </div>
              </>
            ) : (
              <div className="grid sm:grid-cols-4 gap-3">
                <L label="Budget type"><select className={inputCls} value={a.budgetType} onChange={e => setA({ budgetType: e.target.value })}><option value="daily">Daily</option><option value="lifetime">Lifetime</option></select></L>
                <L label="Amount ($)"><input className={inputCls} inputMode="decimal" value={a.budget} onChange={e => setA({ budget: e.target.value })} /></L>
                <L label="Bid strategy"><select className={inputCls} value={a.bidStrategy} onChange={e => setA({ bidStrategy: e.target.value })}>{BID_STRATEGIES.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</select></L>
                {a.bidStrategy !== 'LOWEST_COST_WITHOUT_CAP' && <L label={`${BID_STRATEGIES.find(b => b.value === a.bidStrategy)?.amount} ($)`}><input className={inputCls} inputMode="decimal" value={a.bidAmount} onChange={e => setA({ bidAmount: e.target.value })} /></L>}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <L label="Start" hint="Empty starts as soon as it's turned on."><input type="datetime-local" className={inputCls} value={a.start} onChange={e => setA({ start: e.target.value })} /></L>
              <L label="End" hint={a.budgetType === 'lifetime' && !cbo ? 'Required for a lifetime budget.' : 'Empty runs until you turn it off.'}><input type="datetime-local" className={inputCls} value={a.end} onChange={e => setA({ end: e.target.value })} /></L>
            </div>
            {!cbo && a.budgetType === 'lifetime' && <Dayparting rows={a.schedule} onChange={schedule => setA({ schedule })} />}
            {['REACH', 'IMPRESSIONS'].includes(a.goal) && (
              <div className="flex flex-wrap items-end gap-2 text-xs">
                <L label="Frequency cap (optional)"><input className={`${inputCls} w-20`} inputMode="numeric" value={a.freqMax} onChange={e => setA({ freqMax: e.target.value })} placeholder="2" /></L>
                <span className="pb-2 text-text-muted">times every</span>
                <input className={`${inputCls} w-16`} inputMode="numeric" value={a.freqDays} onChange={e => setA({ freqDays: e.target.value })} />
                <span className="pb-2 text-text-muted">days</span>
              </div>
            )}
          </Card>

          <AudienceCard a={a} setAud={setAud} />
          <PlacementsCard p={a.placements} onChange={placements => setA({ placements })} />
        </>
      )}
    </>
  )
}

function Dayparting({ rows, onChange }) {
  const add = () => onChange([...(rows || []), { days: [1, 2, 3, 4, 5], from: 6, to: 21 }])
  const set = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const hours = Array.from({ length: 25 }, (_, h) => h)
  const lbl = (h) => (h === 0 || h === 24 ? '12am' : h === 12 ? '12pm' : h < 12 ? `${h}am` : `${h - 12}pm`)
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-text-primary">Ad scheduling <span className="font-normal text-text-muted">(optional: only show ads at these times, in the viewer's time zone)</span></p>
      {(rows || []).map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1.5">
          {DAYS.map((d, k) => {
            const on = r.days.includes(k)
            return <button key={d} type="button" aria-pressed={on} onClick={() => set(i, { days: on ? r.days.filter(x => x !== k) : [...r.days, k] })}
              className={`w-10 py-1 rounded-md text-[11px] font-semibold border ${on ? 'bg-text-primary text-white border-text-primary' : 'border-border text-text-muted'}`}>{d}</button>
          })}
          <select className={`${inputCls} w-auto`} value={r.from} onChange={e => set(i, { from: Number(e.target.value) })}>{hours.slice(0, 24).map(h => <option key={h} value={h}>{lbl(h)}</option>)}</select>
          <span className="text-xs text-text-muted">to</span>
          <select className={`${inputCls} w-auto`} value={r.to} onChange={e => set(i, { to: Number(e.target.value) })}>{hours.slice(1).map(h => <option key={h} value={h}>{lbl(h)}</option>)}</select>
          <button type="button" className="text-text-muted hover:text-wcs-red px-1" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove time block">×</button>
        </div>
      ))}
      <button type="button" className={btnGhost} onClick={add}>+ Time block</button>
    </div>
  )
}

function AudienceCard({ a, setAud }) {
  const aud = a.audience
  const [lists, setLists] = useState([])
  const [saved, setSaved] = useState([])
  useEffect(() => {
    getAdsManagerAudiences().then(r => setLists(r.data || [])).catch(() => {})
    getAdsManagerSavedAudiences().then(r => setSaved(r.data || [])).catch(() => {})
  }, [])

  function loadSaved(id) {
    const sa = saved.find(x => x.id === id)
    if (!sa) return setAud({ savedId: '' })
    const t = sa.targeting || {}
    const g = t.geo_locations || {}
    const locations = [
      ...(g.cities || []).map(c => ({ type: 'city', key: c.key, name: c.name || c.key, region: c.region, radius: c.radius || 10, distance_unit: c.distance_unit || 'mile' })),
      ...(g.regions || []).map(r => ({ type: 'region', key: r.key, name: r.name || r.key })),
      ...(g.zips || []).map(z => ({ type: 'zip', key: z.key, name: z.name || z.key })),
      ...(g.countries || []).map(k => ({ type: 'country', key: k, name: k })),
      ...(g.custom_locations || []).map(p => ({ type: 'pin', key: `${p.latitude},${p.longitude}`, name: p.name || `Pin ${Number(p.latitude).toFixed(3)}, ${Number(p.longitude).toFixed(3)}`, latitude: p.latitude, longitude: p.longitude, radius: p.radius, distance_unit: p.distance_unit })),
    ]
    const detailed = []
    for (const spec of t.flexible_spec || []) for (const [type, arr] of Object.entries(spec)) for (const it of arr || []) detailed.push({ id: it.id, name: it.name, type })
    for (const it of t.interests || []) detailed.push({ id: it.id, name: it.name, type: 'interests' })
    const excludeDetailed = []
    for (const [type, arr] of Object.entries(t.exclusions || {})) for (const it of arr || []) excludeDetailed.push({ id: it.id, name: it.name, type })
    setAud({
      savedId: id, locations, ageMin: t.age_min || 18, ageMax: t.age_max || 65,
      gender: t.genders?.length === 1 ? String(t.genders[0]) : 'all', detailed, narrow: [], excludeDetailed,
      customInclude: (t.custom_audiences || []).map(x => x.id), customExclude: (t.excluded_custom_audiences || []).map(x => x.id),
      advantage: (t.targeting_automation || {}).advantage_audience === 1,
    })
  }

  const addLoc = (r) => {
    if (aud.locations.some(x => x.type === r.type && x.key === r.key)) return
    setAud({ locations: [...aud.locations, { type: r.type, key: r.key, name: r.name, region: r.region, country_name: r.country_name, radius: r.type === 'city' ? 10 : undefined, distance_unit: 'mile' }] })
  }
  const addDetailed = (field) => (r) => {
    if (aud[field].some(x => x.id === r.id)) return
    setAud({ [field]: [...aud[field], { id: r.id, name: r.name, type: r.type, size: r.size_upper }] })
  }
  const typeLabel = (t) => ({ interests: 'Interest', behaviors: 'Behavior', life_events: 'Life event', family_statuses: 'Family', income: 'Income', education_statuses: 'Education', work_positions: 'Job title', work_employers: 'Employer', industries: 'Industry' }[t] || (t || '').replace(/_/g, ' '))
  const sizeLbl = (n) => (n ? (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : n) : '')

  return (
    <Card title="Audience" sub="Locations, ages, interests and your own lists." right={saved.length > 0 && (
      <select className={`${inputCls} w-auto text-xs`} value={aud.savedId} onChange={e => loadSaved(e.target.value)} aria-label="Load a saved audience">
        <option value="">Load a saved audience…</option>
        {saved.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    )}>
      <L label="Locations">
        <Search placeholder="Search a city, ZIP, state or country" search={searchAdsManagerLocations} onPick={addLoc}
          render={r => <><span className="font-semibold">{r.name}</span> <span className="text-text-muted">{[r.region, r.country_name].filter(Boolean).join(', ')} · {r.type}</span></>} />
      </L>
      {aud.locations.length > 0 && (
        <div className="space-y-1">
          {aud.locations.map(l => (
            <div key={`${l.type}:${l.key}`} className="flex items-center gap-2 text-xs rounded-md bg-bg border border-border px-2 py-1">
              <span className="flex-1 min-w-0 truncate"><span className="font-semibold text-text-primary">{l.name}</span> <span className="text-text-muted">{[l.region, l.type].filter(Boolean).join(' · ')}</span></span>
              {(l.type === 'city' || l.type === 'pin') && (
                <span className="flex items-center gap-1">+<input className="w-12 rounded border border-border bg-surface px-1 py-0.5 text-xs" inputMode="numeric" value={l.radius ?? ''} onChange={e => setAud({ locations: aud.locations.map(x => (x === l ? { ...x, radius: e.target.value } : x)) })} aria-label={`Radius around ${l.name}`} />mi</span>
              )}
              <button type="button" className="text-text-muted hover:text-wcs-red px-1" onClick={() => setAud({ locations: aud.locations.filter(x => x !== l) })} aria-label={`Remove ${l.name}`}>×</button>
            </div>
          ))}
        </div>
      )}
      <Seg options={[{ value: 'all', label: 'Live in or recently there' }, { value: 'home', label: 'Live there' }, { value: 'recent', label: 'Recently there' }]} value={aud.locationTypes} onChange={v => setAud({ locationTypes: v })} />

      <div className="grid sm:grid-cols-3 gap-3">
        <L label="Age from"><select className={inputCls} value={aud.ageMin} onChange={e => setAud({ ageMin: Number(e.target.value) })}>{Array.from({ length: 48 }, (_, i) => i + 18).map(n => <option key={n} value={n}>{n}</option>)}</select></L>
        <L label="Age to"><select className={inputCls} value={aud.ageMax} onChange={e => setAud({ ageMax: Number(e.target.value) })}>{Array.from({ length: 48 }, (_, i) => i + 18).map(n => <option key={n} value={n}>{n === 65 ? '65+' : n}</option>)}</select></L>
        <L label="Gender"><select className={inputCls} value={aud.gender} onChange={e => setAud({ gender: e.target.value })}><option value="all">All</option><option value="1">Men</option><option value="2">Women</option></select></L>
      </div>

      <L label="Detailed targeting: include people who match" hint="Interests, behaviors and demographics. People need to match at least one.">
        <Search placeholder="e.g. Fitness, CrossFit, Weight training" search={searchAdsManagerDetailed} onPick={addDetailed('detailed')}
          render={r => <><span className="font-semibold">{r.name}</span> <span className="text-text-muted">{typeLabel(r.type)}{r.size_upper ? ` · ${sizeLbl(r.size_lower)}–${sizeLbl(r.size_upper)}` : ''}</span></>} />
      </L>
      <Chips items={aud.detailed.map(d => ({ key: d.id, label: `${d.name} · ${typeLabel(d.type)}` }))} onRemove={k => setAud({ detailed: aud.detailed.filter(d => d.id !== k) })} />
      <details className="text-xs" open={aud.narrow.length > 0 || aud.excludeDetailed.length > 0}>
        <summary className="cursor-pointer font-semibold text-text-muted">Narrow or exclude</summary>
        <div className="mt-2 space-y-2">
          <L label="And must also match">
            <Search placeholder="Narrow further" search={searchAdsManagerDetailed} onPick={addDetailed('narrow')} render={r => <><span className="font-semibold">{r.name}</span> <span className="text-text-muted">{typeLabel(r.type)}</span></>} />
          </L>
          <Chips items={aud.narrow.map(d => ({ key: d.id, label: d.name }))} onRemove={k => setAud({ narrow: aud.narrow.filter(d => d.id !== k) })} />
          <L label="Exclude people who match">
            <Search placeholder="Exclude" search={searchAdsManagerDetailed} onPick={addDetailed('excludeDetailed')} render={r => <><span className="font-semibold">{r.name}</span> <span className="text-text-muted">{typeLabel(r.type)}</span></>} />
          </L>
          <Chips tone="exclude" items={aud.excludeDetailed.map(d => ({ key: d.id, label: d.name }))} onRemove={k => setAud({ excludeDetailed: aud.excludeDetailed.filter(d => d.id !== k) })} />
        </div>
      </details>

      <L label="Languages (optional)">
        <Search placeholder="e.g. Spanish" search={searchAdsManagerLocales} onPick={r => !aud.languages.some(x => x.key === r.key) && setAud({ languages: [...aud.languages, r] })} render={r => r.name} />
      </L>
      <Chips items={aud.languages.map(l => ({ key: l.key, label: l.name }))} onRemove={k => setAud({ languages: aud.languages.filter(l => l.key !== k) })} />

      {lists.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-3">
          <ListPick label="Custom audiences: include" lists={lists} value={aud.customInclude} onChange={v => setAud({ customInclude: v })} />
          <ListPick label="Exclude (e.g. current members)" lists={lists} value={aud.customExclude} onChange={v => setAud({ customExclude: v })} />
        </div>
      )}
      <Toggle on={aud.advantage} onChange={v => setAud({ advantage: v })} label="Advantage+ audience"
        sub="Lets Meta reach people outside the ages and interests above when it predicts better results. Locations and exclusions still hold." />
    </Card>
  )
}

function ListPick({ label, lists, value, onChange }) {
  const [q, setQ] = useState('')
  const shown = lists.filter(l => !q || l.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <p className="text-xs font-semibold text-text-primary mb-1">{label}</p>
      <input className={`${inputCls} mb-1`} placeholder="Filter lists" value={q} onChange={e => setQ(e.target.value)} />
      <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-bg divide-y divide-border">
        {shown.map(l => (
          <label key={l.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer">
            <input type="checkbox" className="accent-wcs-red" checked={value.includes(l.id)} onChange={() => onChange(value.includes(l.id) ? value.filter(x => x !== l.id) : [...value, l.id])} />
            <span className="flex-1 truncate">{l.name}</span>
            {l.approximate_count_lower_bound > 0 && <span className="text-text-muted">{Number(l.approximate_count_lower_bound).toLocaleString()}+</span>}
          </label>
        ))}
      </div>
    </div>
  )
}

function PlacementsCard({ p, onChange }) {
  const togglePos = (platform, value) => {
    const cur = p.positions[platform] || []
    onChange({ ...p, positions: { ...p.positions, [platform]: cur.includes(value) ? cur.filter(x => x !== value) : [...cur, value] } })
  }
  return (
    <Card title="Placements" sub="Where the ad can appear.">
      <Tiles cols={2} value={p.auto ? 'auto' : 'manual'} onChange={v => onChange({ ...p, auto: v === 'auto' })} options={[
        { value: 'auto', label: 'Advantage+ placements', hint: 'Recommended. Meta shows the ad wherever it will do best.' },
        { value: 'manual', label: 'Manual placements', hint: 'Pick exactly where the ad can run.' },
      ]} />
      {!p.auto && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-text-primary">Devices</span>
            {['mobile', 'desktop'].map(d => (
              <label key={d} className="flex items-center gap-1 capitalize"><input type="checkbox" className="accent-wcs-red" checked={p.devices.includes(d)}
                onChange={() => onChange({ ...p, devices: p.devices.includes(d) ? p.devices.filter(x => x !== d) : [...p.devices, d] })} />{d}</label>
            ))}
          </div>
          {PLACEMENT_GROUPS.map(g => {
            const cur = p.positions[g.platform] || []
            const all = cur.length === g.positions.length
            return (
              <div key={g.platform} className="rounded-lg border border-border p-2.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-text-primary mb-1.5">
                  <input type="checkbox" className="accent-wcs-red" checked={all} ref={el => { if (el) el.indeterminate = !all && cur.length > 0 }}
                    onChange={() => onChange({ ...p, positions: { ...p.positions, [g.platform]: all ? [] : g.positions.map(x => x.value) } })} />{g.label}
                </label>
                <div className="flex flex-wrap gap-x-4 gap-y-1 pl-5">
                  {g.positions.map(pos => (
                    <label key={pos.value} className="flex items-center gap-1 text-xs text-text-muted"><input type="checkbox" className="accent-wcs-red" checked={cur.includes(pos.value)} onChange={() => togglePos(g.platform, pos.value)} />{pos.label}</label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function AudienceEstimate({ adset }) {
  const [est, setEst] = useState(null)
  const [err, setErr] = useState('')
  const key = useMemo(() => JSON.stringify(buildTargeting(adset.audience, adset.placements)), [adset.audience, adset.placements])
  useEffect(() => {
    if (adset.existingId || !adset.audience.locations.length) { setEst(null); return }
    const t = setTimeout(() => {
      setErr('')
      estimateAdsManagerAudience({ targeting: JSON.parse(key), optimization_goal: adset.goal }).then(setEst).catch(e => { setEst(null); setErr(e.message) })
    }, 800)
    return () => clearTimeout(t)
  }, [key, adset.goal, adset.existingId, adset.audience.locations.length])
  const fmt = (n) => (n == null ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n))
  return (
    <div className="bg-surface rounded-xl border border-border p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Estimated audience size</p>
      {!adset.audience.locations.length ? <p className="text-xs text-text-muted mt-1">Add a location to see how many people this reaches.</p>
        : err ? <p className="text-xs text-text-muted mt-1">Meta couldn't estimate this: {err}</p>
          : <p className="text-2xl font-bold text-text-primary mt-1 tabular-nums">{est ? `${fmt(est.lower)} – ${fmt(est.upper)}` : '…'}</p>}
      <p className="text-[11px] text-text-muted mt-1">Monthly active people Meta can show this ad set to.</p>
    </div>
  )
}

// ------------------------------------------------------------------ ad

function AdStep({ ad, setAd, pages, destination, adsetPage }) {
  const page = pages.find(p => p.id === ad.pageId)
  useEffect(() => {
    // Lead and call ads must run from the Page the ad set promotes.
    if (adsetPage && (destination === 'ON_AD' || destination === 'PHONE_CALL') && ad.pageId !== adsetPage) {
      const p = pages.find(x => x.id === adsetPage)
      setAd({ pageId: adsetPage, instagramId: p?.instagram_id || '', formId: '' })
    }
  }, [adsetPage, destination]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Card title="Ad">
        <L label="Ad name"><input className={inputCls} value={ad.name} onChange={e => setAd({ name: e.target.value })} placeholder="e.g. Free week | Squat rack photo" /></L>
        <div className="grid sm:grid-cols-2 gap-3">
          <L label="Facebook Page" hint={destination === 'ON_AD' ? 'Form ads run from the Page the ad set promotes.' : undefined}>
            <select className={inputCls} value={ad.pageId} disabled={destination === 'ON_AD' && !!adsetPage}
              onChange={e => { const p = pages.find(x => x.id === e.target.value); setAd({ pageId: e.target.value, instagramId: p?.instagram_id || '', formId: '' }) }}>
              {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </L>
          <L label="Instagram account">
            <select className={inputCls} value={ad.instagramId} onChange={e => setAd({ instagramId: e.target.value })}>
              <option value="">Use the Facebook Page</option>
              {page?.instagram_id && <option value={page.instagram_id}>@{page.instagram_username || page.instagram_id}</option>}
            </select>
          </L>
        </div>
      </Card>

      <Card title="Format">
        <Tiles value={ad.format} onChange={v => setAd({ format: v })} options={[
          { value: 'single', label: 'Single image or video', hint: 'One picture or video' },
          { value: 'carousel', label: 'Carousel', hint: '2 to 10 cards people swipe through' },
          { value: 'post', label: 'Existing post', hint: 'Run a post already on the Page' },
        ]} />
        {ad.format === 'single' && <MediaPicker asset={ad.asset} onChange={asset => setAd({ asset })} />}
        {ad.format === 'carousel' && <CarouselCards cards={ad.cards} onChange={cards => setAd({ cards })} />}
        {ad.format === 'post' && <PostPick pageId={ad.pageId} value={ad.postId} onChange={postId => setAd({ postId })} />}
      </Card>

      {ad.format !== 'post' && (
        <Card title="Text">
          <L label="Primary text" count={ad.message.length} limit={LIMITS.message} hint="Over 125 characters gets cut off behind “See more”.">
            <textarea className={inputCls} rows={4} value={ad.message} onChange={e => setAd({ message: e.target.value })} placeholder="Your first week at West Coast Strength is on us…" />
          </L>
          {ad.format === 'single' && (
            <div className="grid sm:grid-cols-2 gap-3">
              <L label="Headline" count={ad.headline.length} limit={LIMITS.headline}><input className={inputCls} value={ad.headline} onChange={e => setAd({ headline: e.target.value })} placeholder="Claim your free week" /></L>
              <L label="Description" count={ad.description.length} limit={LIMITS.description}><input className={inputCls} value={ad.description} onChange={e => setAd({ description: e.target.value })} placeholder="No commitment" /></L>
            </div>
          )}
          {destination !== 'PHONE_CALL' && (
            <L label="Call to action"><select className={`${inputCls} max-w-[240px]`} value={ad.cta} onChange={e => setAd({ cta: e.target.value })}>{CTAS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></L>
          )}
          <Toggle on={ad.advantagePlus} onChange={v => setAd({ advantagePlus: v })} label="Advantage+ creative enhancements"
            sub="Lets Meta adjust brightness, crop, add music and swap text around. Off keeps the ad exactly as written." />
        </Card>
      )}

      <Card title="Destination" sub={destination === 'ON_AD' ? 'The Instant form that opens when someone taps the ad.' : destination === 'PHONE_CALL' ? 'The number people call.' : 'Where people land when they tap the ad.'}>
        {destination === 'ON_AD' && <InstantFormChooser pageId={ad.pageId} pageName={page?.name} value={ad.formId} onChange={formId => setAd({ formId })} />}
        {destination === 'PHONE_CALL' ? (
          <L label="Phone number"><input className={`${inputCls} max-w-[240px]`} value={ad.phone} onChange={e => setAd({ phone: e.target.value })} placeholder="+1 503 555 0100" /></L>
        ) : ad.format !== 'post' && (
          <>
            <L label="Website link" hint={destination === 'ON_AD' ? 'Meta requires one on form ads too, though nobody lands on it.' : undefined}>
              <input className={inputCls} value={ad.link} onChange={e => setAd({ link: e.target.value })} placeholder="https://westcoaststrength.com/free-week" />
            </L>
            <div className="grid sm:grid-cols-2 gap-3">
              <L label="Display link (optional)"><input className={inputCls} value={ad.displayLink} onChange={e => setAd({ displayLink: e.target.value })} placeholder="westcoaststrength.com" /></L>
              <L label="Extra URL parameters (optional)" hint="Added after the portal's tracking tags."><input className={inputCls} value={ad.urlTags} onChange={e => setAd({ urlTags: e.target.value })} placeholder="promo=freeweek" /></L>
            </div>
          </>
        )}
      </Card>
    </>
  )
}

function CarouselCards({ cards, onChange }) {
  const set = (i, patch) => onChange(cards.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  return (
    <div className="space-y-2">
      {cards.map((c, i) => (
        <div key={i} className="rounded-lg border border-border p-2.5 grid sm:grid-cols-[auto_1fr] gap-3">
          <div><p className="text-[10px] font-bold text-text-muted mb-1">CARD {i + 1}</p><MediaPicker compact asset={c.asset} onChange={asset => set(i, { asset })} /></div>
          <div className="grid gap-2">
            <input className={inputCls} value={c.headline} onChange={e => set(i, { headline: e.target.value })} placeholder="Headline" maxLength={60} />
            <input className={inputCls} value={c.description} onChange={e => set(i, { description: e.target.value })} placeholder="Description (optional)" />
            <input className={inputCls} value={c.link} onChange={e => set(i, { link: e.target.value })} placeholder="Card link (optional; defaults to the website link)" />
          </div>
          {cards.length > 2 && <button type="button" className="text-[11px] text-text-muted hover:text-wcs-red text-left" onClick={() => onChange(cards.filter((_, j) => j !== i))}>Remove card</button>}
        </div>
      ))}
      {cards.length < 10 && <button type="button" className={btnGhost} onClick={() => onChange([...cards, { asset: null, headline: '', description: '', link: '' }])}>+ Card</button>}
    </div>
  )
}

function PostPick({ pageId, value, onChange }) {
  const [posts, setPosts] = useState(null)
  useEffect(() => { setPosts(null); if (pageId) getAdsManagerPagePosts(pageId).then(setPosts).catch(e => setPosts({ data: [], restricted: true, message: e.message })) }, [pageId])
  if (!posts) return <p className="text-xs text-text-muted">Loading posts…</p>
  if (posts.restricted || !posts.data.length) {
    return (
      <div className="space-y-1">
        <p className="text-[11px] text-text-muted">{posts.message || 'No posts found on this Page.'}</p>
        <input className={inputCls} value={value} onChange={e => onChange(e.target.value.trim())} placeholder="Post ID, e.g. 123456789_987654321" />
      </div>
    )
  }
  return (
    <div className="grid sm:grid-cols-2 gap-2 max-h-[360px] overflow-y-auto">
      {posts.data.map(p => (
        <button key={p.id} type="button" onClick={() => onChange(p.id)} className={`text-left rounded-lg border-2 p-2 flex gap-2 ${value === p.id ? 'border-wcs-red bg-wcs-red/5' : 'border-border'}`}>
          {p.full_picture ? <img src={p.full_picture} alt="" className="w-14 h-14 rounded object-cover shrink-0" /> : <span className="w-14 h-14 rounded bg-bg shrink-0" />}
          <span className="min-w-0">
            <span className="block text-[11px] text-text-muted">{new Date(p.created_time).toLocaleDateString()}</span>
            <span className="block text-xs text-text-primary line-clamp-3">{p.message || '(no text)'}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

const PREVIEW_FORMATS = [
  { value: 'MOBILE_FEED_STANDARD', label: 'Facebook feed' },
  { value: 'INSTAGRAM_STANDARD', label: 'Instagram feed' },
  { value: 'INSTAGRAM_STORY', label: 'Instagram story' },
  { value: 'FACEBOOK_STORY_MOBILE', label: 'Facebook story' },
  { value: 'INSTAGRAM_REELS', label: 'Instagram reels' },
]

function AdPreview({ ad, destination, variant, shared, pageName }) {
  const [fmt, setFmt] = useState('MOBILE_FEED_STANDARD')
  const [html, setHtml] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const firstCard = ad.cards.find(c => c.asset)
  const asset = ad.format === 'carousel' ? firstCard?.asset : ad.asset
  async function meta() {
    setBusy(true); setErr(''); setHtml('')
    try {
      const sh = shared()
      const r = await previewAdsManagerVariant({ variant: { ...variant(), lead_gen_form_id: sh.lead_gen_form_id }, shared: sh, ad_format: fmt })
      setHtml(r.html || '')
      if (!r.html) setErr('Meta returned no preview for this placement.')
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const ctaLabel = destination === 'PHONE_CALL' ? 'Call Now' : CTAS.find(c => c.value === ad.cta)?.label
  return (
    <div className="bg-surface rounded-xl border border-border p-4 space-y-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Preview</p>
      {ad.format === 'post' ? <p className="text-xs text-text-muted">The post runs as it appears on the Page.</p> : (
        <div className="rounded-lg border border-border overflow-hidden bg-white text-neutral-900">
          <div className="flex items-center gap-2 px-3 py-2"><span className="w-7 h-7 rounded-full bg-neutral-200" aria-hidden="true" /><span className="text-[11px] font-semibold">{pageName || 'Your Page'}<span className="block font-normal text-neutral-500">Sponsored</span></span></div>
          <p className="px-3 pb-2 text-[12px] whitespace-pre-line">{ad.message.length > 125 ? <>{ad.message.slice(0, 125)}… <span className="text-neutral-500">See more</span></> : ad.message || <span className="text-neutral-400">Primary text</span>}</p>
          {asset ? <MediaThumb asset={asset} className="w-full aspect-square rounded-none" /> : <div className="w-full aspect-square bg-neutral-100 flex items-center justify-center text-[11px] text-neutral-400">Image or video</div>}
          <div className="flex items-center gap-2 px-3 py-2 bg-neutral-100">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase text-neutral-500 truncate">{ad.displayLink || (ad.link || '').replace(/^https?:\/\//, '').split('/')[0] || 'website'}</p>
              <p className="text-[12px] font-semibold truncate">{(ad.format === 'carousel' ? firstCard?.headline : ad.headline) || 'Headline'}</p>
            </div>
            {ad.cta !== 'NO_BUTTON' && <span className="px-2.5 py-1 rounded bg-neutral-300 text-[11px] font-semibold whitespace-nowrap">{ctaLabel}</span>}
          </div>
        </div>
      )}
      {ad.format !== 'post' && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <select className={`${inputCls} text-xs`} value={fmt} onChange={e => setFmt(e.target.value)} aria-label="Placement to preview">{PREVIEW_FORMATS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
            <button type="button" className={btnGhost} disabled={busy || !asset} onClick={meta}>{busy ? '…' : 'Meta preview'}</button>
          </div>
          {err && <p className="text-[11px] text-text-muted">{err}</p>}
          {html && <div className="rounded-lg border border-border overflow-hidden [&_iframe]:w-full [&_iframe]:min-h-[480px]" dangerouslySetInnerHTML={{ __html: html }} />}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ summary + review

function Summary({ s, objective, cbo, existingCampaign, existingAdset, pageName }) {
  const c = s.campaign, a = s.adset, ad = s.ad
  const conv = conversionFor(objective, a.conversion)
  const rows = [
    ['Campaign', existingCampaign ? existingCampaign.name : c.name || '—'],
    ['Objective', OBJECTIVES.find(o => o.value === objective)?.label],
    ['Budget', cbo ? (existingCampaign ? `${fmtBudget(existingCampaign.daily_budget || existingCampaign.lifetime_budget)} (campaign)` : `$${c.budget} ${c.budgetType} (campaign)`) : existingAdset ? 'On the ad set' : `$${a.budget} ${a.budgetType}`],
    ['Ad set', existingAdset ? existingAdset.name : a.name || '—'],
    !existingAdset && ['Goal', conv?.goals.find(g => g.value === a.goal)?.label],
    !existingAdset && ['Audience', `${a.audience.locations.length} location${a.audience.locations.length === 1 ? '' : 's'} · ${a.audience.ageMin}–${a.audience.ageMax === 65 ? '65+' : a.audience.ageMax}${a.audience.detailed.length ? ` · ${a.audience.detailed.length} interests` : ''}`],
    !existingAdset && ['Placements', a.placements.auto ? 'Advantage+' : 'Manual'],
    ['Ad', ad.name || '—'],
    ['Page', pageName(ad.pageId)],
  ].filter(Boolean)
  return (
    <div className="bg-surface rounded-xl border border-border p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-2">Summary</p>
      <dl className="grid grid-cols-[90px_1fr] gap-x-2 gap-y-1 text-xs">
        {rows.map(([k, v]) => <Fragment key={k}><dt className="text-text-muted">{k}</dt><dd className="text-text-primary truncate">{v}</dd></Fragment>)}
      </dl>
    </div>
  )
}

function Review({ s, setS, problems, publishing, log, done, onPublish, onClose }) {
  return (
    <>
      <div className="bg-surface rounded-xl border border-border p-5 space-y-3">
        <h3 className="text-sm font-bold text-text-primary">Review & publish</h3>
        {problems.length > 0 ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs px-3 py-2">
            <p className="font-semibold mb-1">Before publishing</p>
            <ul className="list-disc pl-4 space-y-0.5">{problems.map(p => <li key={p}>{p}</li>)}</ul>
          </div>
        ) : <p className="text-xs text-emerald-700">Everything Meta needs is filled in.</p>}
        <Toggle on={s.turnOn} onChange={v => setS(x => ({ ...x, turnOn: v }))} label="Turn on when published"
          sub="Off publishes everything switched off, so you can check it in the table first. On starts spending as soon as Meta approves the ad." />
        {log.length > 0 && (
          <ol className="text-xs space-y-0.5 rounded-lg bg-bg border border-border p-3">{log.map((l, i) => <li key={i} className={l.startsWith('✗') ? 'text-red-700' : l.startsWith('✓') ? 'text-emerald-700' : 'text-text-muted'}>{l}</li>)}</ol>
        )}
        <div className="flex justify-end gap-2">
          {done ? <button type="button" className={btnPrimary} onClick={onClose}>Done</button>
            : <button type="button" className={btnPrimary} disabled={publishing || problems.length > 0} onClick={onPublish}>{publishing ? 'Publishing…' : s.turnOn ? 'Publish and turn on' : 'Publish (off)'}</button>}
        </div>
      </div>
    </>
  )
}
