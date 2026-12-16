// Create and edit Meta campaigns, ad sets and ads from inside the Meta page.
// Reuses the builder's own dialogs (components/adsmanager/*), so the rules
// they enforce (objectives, budgets, lead forms, per-club launch) stay in one
// place. The host loads the full Meta object a dialog needs, then opens it.
import { useEffect, useState } from 'react'
import {
  getAdsManagerAccount, getAdsManagerCampaigns, getAdsManagerAdset, getAdsManagerAd, getAdsManagerAds,
  deleteAdsManagerCampaign, deleteAdsManagerAdset, deleteAdsManagerAd,
} from '../../lib/api'
import CampaignModal from '../adsmanager/CampaignModal'
import AdsetModal from '../adsmanager/AdsetModal'
import DuplicateAdsetModal from '../adsmanager/DuplicateAdsetModal'
import AdVariantsModal from '../adsmanager/AdVariantsModal'
import FlexibleAdModal from '../adsmanager/FlexibleAdModal'
import AdEditModal from '../adsmanager/AdEditModal'
import ClubSetupModal from '../adsmanager/ClubSetupModal'
import LaunchToClubsModal from '../adsmanager/LaunchToClubsModal'
import { Modal, ErrorNote, btnGhost, btnPrimary } from './ui'

let accountPromise = null
const loadAccount = () => (accountPromise ||= getAdsManagerAccount().catch(e => { accountPromise = null; throw e }))
const unwrap = (r) => (r && r.data && !Array.isArray(r.data) ? r.data : r)

// request: { type, id?, campaignId?, adsetId?, name? }
//   type: newCampaign | editCampaign | newAdset | editAdset | duplicateAdset |
//         newAds | newFlexibleAd | editAd | launch | clubSetup | delete (+ level)
export default function MetaEditorHost({ request, onClose, onChanged, onNotice }) {
  const [ctx, setCtx] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setCtx(null); setError('')
    const t = request.type
    const needCampaigns = ['editCampaign', 'newAdset', 'editAdset', 'duplicateAdset', 'newAds', 'newFlexibleAd', 'launch', 'clubSetup'].includes(t)
    const needAccount = ['newAdset', 'editAdset', 'newAds', 'newFlexibleAd', 'editAd', 'clubSetup'].includes(t)
    const adsetId = t === 'editAdset' || t === 'duplicateAdset' ? request.id : request.adsetId
    Promise.all([
      needAccount ? loadAccount() : null,
      needCampaigns ? getAdsManagerCampaigns({ status: 'all' }).then(r => r.data || []) : [],
      adsetId && t !== 'newAdset' && t !== 'editAd' ? getAdsManagerAdset(adsetId).then(unwrap) : null,
      t === 'editAd' ? getAdsManagerAd(request.id).then(unwrap) : null,
      t === 'newFlexibleAd' && adsetId ? getAdsManagerAds({ adset_id: adsetId, status: 'all' }).then(r => (r.data || []).length) : 0,
    ]).then(async ([account, campaigns, adset, ad, adCount]) => {
      if (t === 'editAd' && ad?.adset_id) adset = unwrap(await getAdsManagerAdset(ad.adset_id))
      if (!live) return
      const campaignId = t === 'editCampaign' ? request.id : request.campaignId || adset?.campaign_id || ad?.campaign_id
      const campaign = campaigns.find(c => c.id === campaignId) || (campaignId ? { id: campaignId, name: request.campaignName || '' } : null)
      setCtx({ account, campaigns, campaign, adset, ad, adCount })
    }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [request])

  const done = (msg) => { if (msg) onNotice?.(msg); onChanged(); onClose() }

  if (error) return <Modal title="Couldn't open that" onClose={onClose}><ErrorNote error={error} /><div className="flex justify-end"><button type="button" className={btnGhost} onClick={onClose}>Close</button></div></Modal>
  if (!ctx) return <Modal title="Loading…" onClose={onClose}><p className="text-sm text-text-muted">Getting it from Meta…</p></Modal>

  const { account, campaigns, campaign, adset, ad, adCount } = ctx
  switch (request.type) {
    case 'newCampaign':
      return <CampaignModal onClose={onClose} onSaved={() => done('Campaign created. It starts paused.')} />
    case 'editCampaign':
      return <CampaignModal campaign={campaign} onClose={onClose} onSaved={() => done('Campaign saved')} />
    case 'newAdset':
      return <AdsetModal campaign={campaign} account={account} onClose={onClose} onSaved={() => done('Ad set created. It starts paused.')} />
    case 'editAdset':
      return <AdsetModal adset={adset} campaign={campaign} account={account} onClose={onClose} onSaved={() => done('Ad set saved')} />
    case 'duplicateAdset':
      return <DuplicateAdsetModal adset={adset} campaign={campaign} campaigns={campaigns} onClose={onClose}
        onDuplicated={(copy) => done(`Copied “${copy.name}”${copy.copied_ads ? ` with ${copy.copied_ads} ad${copy.copied_ads === 1 ? '' : 's'}` : ''}. It is paused until you turn it on.`)} />
    case 'newAds':
      return <AdVariantsModal adset={adset} campaign={campaign} account={account} onClose={() => done()} onCreated={() => onChanged()} />
    case 'newFlexibleAd':
      return <FlexibleAdModal adset={adset} campaign={campaign} account={account} hasAds={adCount > 0} onClose={() => done()} onCreated={() => onChanged()} />
    case 'editAd':
      return <AdEditModal ad={ad} adset={adset || { id: ad?.adset_id }} account={account} onClose={onClose} onSaved={() => done('Ad saved')} />
    case 'launch':
      return <LaunchToClubsModal campaigns={campaigns} onClose={() => done()} onLaunched={() => onChanged()} />
    case 'clubSetup':
      return <ClubSetupModal pages={account?.pages || []} campaigns={campaigns} onClose={onClose} />
    case 'delete':
      return <DeleteConfirm request={request} onClose={onClose} onDone={done} />
    default:
      return null
  }
}

function DeleteConfirm({ request, onClose, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const word = request.level === 'adset' ? 'ad set' : request.level
  async function go() {
    setBusy(true); setError('')
    try {
      const fn = request.level === 'campaign' ? deleteAdsManagerCampaign : request.level === 'adset' ? deleteAdsManagerAdset : deleteAdsManagerAd
      await fn(request.id)
      onDone(`Deleted “${request.name}”`)
    } catch (e) { setError(e.message); setBusy(false) }
  }
  return (
    <Modal title={`Delete this ${word}?`} onClose={onClose}>
      <p className="text-sm text-text-primary mb-1"><b>{request.name}</b> will be deleted in Meta{request.level !== 'ad' ? ', with everything inside it' : ''}.</p>
      <p className="text-xs text-text-muted mb-3">Meta keeps deleted items recoverable in its own Ads Manager for a while. Turning it off instead keeps its history here.</p>
      <ErrorNote error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        <button type="button" className={`${btnPrimary} !bg-wcs-red`} disabled={busy} onClick={go}>{busy ? 'Deleting…' : 'Delete'}</button>
      </div>
    </Modal>
  )
}
