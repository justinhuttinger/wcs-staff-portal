const test = require('node:test');
const assert = require('node:assert');
const { submissionToTouch, contactToWebsiteTouch, touchToGhlProperties } = require('./mapping');

// Shapes copied from real GHL responses, with made-up people.
const fbSub = {
  id: 'sub-1', contactId: 'c-1', formId: 'fb-loc1', name: 'Test Person', email: 'test@example.com',
  createdAt: '2026-12-08T23:04:15.010Z',
  others: {
    facebookLeadId: '111', facebookFormName: 'Salem Lead Form', facebookFormId: '999', phone: '+15035550100', productType: 'facebook',
    lastAttributionSource: {
      sessionSource: 'Paid Social', campaign: 'Salem Lead Campaign 2026-11', utm_campaign: 'Salem Lead Campaign 2026-11',
      campaignId: '5260', utmMedium: 'Salem Lead Ad Set', utmContent: 'Ad v2 Video', adSetId: '5261', adId: '5262', utmSource: 'facebook', referrer: '',
    },
    eventData: { url_params: { utm_campaign: 'Salem Lead Campaign 2026-11', adset_id: '5261' } },
  },
};

test('facebook submission maps campaign, ad set, ad and lead id', () => {
  const t = submissionToTouch(fbSub, 'salem');
  assert.equal(t.source_type, 'facebook_lead_ad');
  assert.equal(t.source_record_id, 'ghl_submission:sub-1');
  assert.equal(t.utm_campaign, 'Salem Lead Campaign 2026-11');
  assert.equal(t.ad_set_id, '5261');
  assert.equal(t.ad_id, '5262');
  assert.equal(t.facebook_lead_id, '111');
  assert.equal(t.form_name, 'Salem Lead Form');
  assert.equal(t.referrer, null); // empty string is not a referrer
  assert.equal(t.phone, '+15035550100');
});

test('calendar booking submissions are not lead touches', () => {
  const sub = { id: 's2', createdAt: '2026-11-26T02:19:06Z', formId: 'f', others: { internalSource: { type: 'calendars' } } };
  assert.equal(submissionToTouch(sub, 'salem'), null);
});

test('GHL form submission uses the form name lookup and page UTMs', () => {
  const sub = {
    id: 's3', contactId: 'c3', formId: 'form-a', createdAt: '2026-12-01T18:00:00Z', email: 'a@example.com',
    others: { eventData: { source: 'Paid Search', page: { url: 'https://wcssalem.app/x?utm_source=google&gclid=abc' } } },
  };
  const t = submissionToTouch(sub, 'salem', { 'form-a': 'Free Week' });
  assert.equal(t.source_type, 'website_form');
  assert.equal(t.form_name, 'Free Week');
  assert.equal(t.utm_source, 'google');
  assert.equal(t.gclid, 'abc');
  assert.equal(t.session_source, 'Paid Search');
});

test('website contact only counts when the tracker made it', () => {
  const base = { id: 'c4', created_at_ghl: '2026-12-08T22:52:18Z', email: 'b@example.com' };
  assert.equal(contactToWebsiteTouch({ ...base, attribution_source: { medium: 'facebook' } }, 'salem'), null);
  const t = contactToWebsiteTouch({
    ...base,
    attribution_source: { medium: 'External Form', mediumId: 'Trial Form - Salem', sessionSource: 'Direct traffic', url: 'https://westcoaststrength.com/?utm_campaign=fall' },
  }, 'salem');
  assert.equal(t.source_record_id, 'ghl_contact_first:c4');
  assert.equal(t.form_name, 'Trial Form - Salem');
  assert.equal(t.utm_campaign, 'fall');
});

test('GHL properties: Pacific date/time, yes/no options, blanks dropped', () => {
  const t = { ...submissionToTouch(fbSub, 'salem'), first_touch: true, converted: null };
  const p = touchToGhlProperties(t);
  assert.equal(p.touch_date, '2026-12-08');
  assert.equal(p.touch_time, '3:04 PM');
  assert.equal(p.club, 'Salem');
  assert.equal(p.first_touch, 'yes');
  assert.equal('converted' in p, false);
  assert.equal('referrer' in p, false);
  assert.match(p.dealname, /^Facebook Lead Ad - Salem Lead Campaign 2026-11 - Dec 8, 2026/);
});

test('walk-in record name and numeric fields', () => {
  const p = touchToGhlProperties({
    source_type: 'walk_in', source_system: 'kiosk', source_record_id: 'tour_intake:1', occurred_at: '2026-12-08T23:16:38Z',
    location_slug: 'salem', form_name: 'Kiosk Waiver', pass_days: 7, days_to_join: 0, converted: true,
  });
  assert.match(p.dealname, /^Walk-In - Kiosk Waiver - Dec 8, 2026/);
  assert.equal(p.pass_days, 7);
  assert.equal(p.days_to_join, 0);
  assert.equal(p.converted, 'yes');
});

test('member-site forms (memberservices, cancel) are not lead touches', () => {
  const c = { id: 'c1', created_at_ghl: '2026-12-08T23:04:00Z', first_name: 'Test', email: 'test@example.com' };
  assert.equal(contactToWebsiteTouch({ ...c, attribution_source: { medium: 'External Form', mediumId: 'Manage your membership', url: 'https://memberservices.westcoaststrength.com/' } }, 'salem'), null);
  assert.equal(contactToWebsiteTouch({ ...c, attribution_source: { medium: 'External Form', mediumId: 'Cancel', url: 'https://cancel.westcoaststrength.com/x' } }, 'salem'), null);
  assert.ok(contactToWebsiteTouch({ ...c, attribution_source: { medium: 'External Form', mediumId: 'Trial Form - Salem', url: 'https://westcoaststrength.com/salem/membership/' } }, 'salem'));
  assert.equal(submissionToTouch({ id: 's1', createdAt: '2026-12-08T23:04:00Z', formId: 'f1', others: { eventData: { page: { url: 'https://memberservices.westcoaststrength.com/' } } } }, 'salem'), null);
});

test('abandoned cart record name and source option', () => {
  const p = touchToGhlProperties({
    source_type: 'abandoned_cart', source_system: 'online_join', source_record_id: 'oj_abandon:salem:test@example.com:2026-12-08',
    occurred_at: '2026-12-08T23:16:38Z', location_slug: 'salem', form_name: 'Online Join - left at Payment', offer: 'Monthly',
  });
  assert.equal(p.source_type, 'abandoned_cart');
  assert.match(p.dealname, /^Abandoned Cart - Online Join - left at Payment - Dec 8, 2026/);
  assert.equal(p.offer, 'Monthly');
});
