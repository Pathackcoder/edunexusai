import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inPlaceLink } from '../src/components/notifications/notificationLink.js';

const TICKET = '/admin?ops=support&ticket=30efd749-ac4e-467c-83dc-b6892ccd4a26';

describe('notification "View details" link', () => {
  it('stays on /dashboard for a single-role administrator already there (no dashboard rebuild), keeping the ticket id', () => {
    assert.equal(inPlaceLink(TICKET, { pathname: '/dashboard', adminDashboardAtHome: true }), '/dashboard?ops=support&ticket=30efd749-ac4e-467c-83dc-b6892ccd4a26');
  });
  it('is unchanged everywhere else', () => {
    assert.equal(inPlaceLink(TICKET, { pathname: '/notifications', adminDashboardAtHome: true }), TICKET, 'another page: go to the admin dashboard');
    assert.equal(inPlaceLink(TICKET, { pathname: '/dashboard', adminDashboardAtHome: false }), TICKET, 'multi-role: /dashboard is a different page');
    assert.equal(inPlaceLink('/admin/users?search=x', { pathname: '/dashboard', adminDashboardAtHome: true }), '/admin/users?search=x');
    assert.equal(inPlaceLink('/academics/announcements?announcement=1', { pathname: '/dashboard', adminDashboardAtHome: true }), '/academics/announcements?announcement=1');
    assert.equal(inPlaceLink(null, { pathname: '/dashboard', adminDashboardAtHome: true }), null);
  });
});
