import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inPlaceLink } from '../src/components/notifications/notificationLink.js';

const TICKET = '/admin?ops=support&ticket=30efd749-ac4e-467c-83dc-b6892ccd4a26';

describe('notification "View details" link', () => {
  it('stays on /dashboard for a single-role administrator already there (no dashboard rebuild), keeping the ticket id', () => {
    assert.equal(inPlaceLink(TICKET, { pathname: '/dashboard', adminDashboardAtHome: true }), '/dashboard?ops=support&ticket=30efd749-ac4e-467c-83dc-b6892ccd4a26');
  });
  it('does the same for a service request (Approvals)', () => {
    const REQUEST = '/admin?ops=approvals&request=836c632b-eb85-4c05-92b8-6371554b1183';
    assert.equal(inPlaceLink(REQUEST, { pathname: '/dashboard', adminDashboardAtHome: true }), '/dashboard?ops=approvals&request=836c632b-eb85-4c05-92b8-6371554b1183');
  });
  it('the Approvals queue opens the request named in the address, as the help desk does for tickets', async () => {
    const { readFileSync } = await import('node:fs');
    const widget = readFileSync(new URL('../src/components/admin/AdminApprovalsWidget.jsx', import.meta.url), 'utf8');
    assert.match(widget, /params\.get\('request'\)/);
    assert.match(widget, /workflowApi\.getRequest\(selectedId\)/, 'a request outside the current filter is loaded on its own');
    assert.doesNotMatch(widget, /useState\(null\);\n\s*const \[note/, 'the open request is not local state any more');
    const sections = readFileSync(new URL('../src/components/admin/adminDashboardSections.jsx', import.meta.url), 'utf8');
    assert.match(sections, /if \(value !== 'approvals'\) next\.delete\('request'\)/);
  });
  it('is unchanged everywhere else', () => {
    assert.equal(inPlaceLink(TICKET, { pathname: '/notifications', adminDashboardAtHome: true }), TICKET, 'another page: go to the admin dashboard');
    assert.equal(inPlaceLink(TICKET, { pathname: '/dashboard', adminDashboardAtHome: false }), TICKET, 'multi-role: /dashboard is a different page');
    assert.equal(inPlaceLink('/admin/users?search=x', { pathname: '/dashboard', adminDashboardAtHome: true }), '/admin/users?search=x');
    assert.equal(inPlaceLink('/academics/announcements?announcement=1', { pathname: '/dashboard', adminDashboardAtHome: true }), '/academics/announcements?announcement=1');
    assert.equal(inPlaceLink(null, { pathname: '/dashboard', adminDashboardAtHome: true }), null);
  });
});
