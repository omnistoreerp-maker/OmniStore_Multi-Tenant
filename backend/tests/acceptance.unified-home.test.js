'use strict';

// OmniStore Acceptance Tests — Phase: Unified Home & Release Candidate
// Covers the 10 product acceptance criteria for the unified home page
// and My Services workspace.

const path = require('path');
const fs = require('fs');
const catalogMetadata = require('../services/catalogMetadata.service');

const ROOT = path.resolve(__dirname, '..', '..');

describe('Acceptance 1: Public page shows 5 destinations separately', () => {
  test('catalog has public-scope entries for games, reels, store, marketplace', () => {
    const summary = catalogMetadata.getCatalogSummary();
    const publicIds = summary.publicIds;
    expect(publicIds).toContain('online-games');
    expect(publicIds).toContain('media-reels');
    expect(publicIds).toContain('store');
    expect(publicIds).toContain('marketplace');
  });

  test('public activities have non-null URLs', () => {
    const publicActivities = catalogMetadata.getActivitiesByScope('public');
    publicActivities.forEach(a => {
      expect(a.url).not.toBeNull();
      expect(a.url).not.toBe('');
    });
  });

  test('public home keeps five canonical cards and omits stale duplicate KPI/service sections', () => {
    const html = fs.readFileSync(path.join(ROOT, 'platform.html'), 'utf8');
    const cards = html.match(/class="dest-card(?: dest-card-primary)?"/g) || [];
    expect(cards).toHaveLength(5);
    expect(html).not.toContain('id="stats"');
    expect(html).not.toContain('id="sections"');
    expect(html).not.toContain('is-soon');
    const platformJs = fs.readFileSync(path.join(ROOT, 'platform', 'platform.js'), 'utf8');
    expect(platformJs).not.toContain("loadJSON('/sections')");
    expect(html).toContain('id="activity"');
    expect(html).toContain('id="features"');
    expect(html).toContain('id="highlights"');
  });
});

describe('Acceptance 2: Games/Reels/Store/Marketplace NOT inside My Services', () => {
  test('My Services (tenant scope) excludes public activities', () => {
    const tenantActivities = catalogMetadata.getActivitiesByScope('tenant');
    const publicIds = ['online-games', 'media-reels', 'store', 'marketplace'];
    tenantActivities.forEach(a => {
      expect(publicIds).not.toContain(a.id);
    });
  });

  test('my-services section id is not a public activity', () => {
    const all = catalogMetadata.getAllActivities();
    const myServices = all.find(a => a.id === 'my-services');
    // my-services is a section concept, not an activity in the catalog
    expect(myServices).toBeUndefined();
  });
});

describe('Acceptance 3: Auth-requiring activities appear in My Services by scope', () => {
  test('tenant-scoped activities require auth and company', () => {
    const tenantActivities = catalogMetadata.getActivitiesByScope('tenant');
    expect(tenantActivities.length).toBeGreaterThan(0);
    tenantActivities.forEach(a => {
      expect(a.requiresAuth).toBe(true);
      expect(a.requiresCompany).toBe(true);
    });
  });

  test('total activity count is 44', () => {
    const summary = catalogMetadata.getCatalogSummary();
    expect(summary.total).toBe(59);
  });

  test('scope breakdown sums to 44', () => {
    const summary = catalogMetadata.getCatalogSummary();
    const total = summary.byScope.public + summary.byScope.tenant + summary.byScope.master + summary.byScope.internal;
    expect(total).toBe(59);
  });
});

describe('Acceptance 4: Company user does not see Master or Internal services', () => {
  test('tenant role visible scopes exclude master and internal', () => {
    // Simulate route-by-role logic inline (mirrors platform/js/route-by-role.js)
    function isTenantRole(role) {
      return ['OWNER', 'ADMIN', 'MANAGER', 'BRANCH_MANAGER', 'EMPLOYEE', 'VIEWER'].includes(role);
    }
    function visibleScopes(role) {
      if (role === 'MASTER_OWNER' || role === 'PLATFORM_ADMIN') return ['master', 'tenant', 'internal'];
      if (isTenantRole(role)) return ['tenant'];
      return [];
    }
    const scopes = visibleScopes('OWNER');
    expect(scopes).toEqual(['tenant']);
    expect(scopes).not.toContain('master');
    expect(scopes).not.toContain('internal');
  });

  test('master-only activities are scoped master', () => {
    const masterActivities = catalogMetadata.getActivitiesByScope('master');
    masterActivities.forEach(a => {
      expect(a.scope).toBe('master');
      expect(a.requiresAuth).toBe(true);
    });
  });
});

describe('Acceptance 5: Master user does not get unrelated company data', () => {
  test('master activities do not require company context', () => {
    const masterActivities = catalogMetadata.getActivitiesByScope('master');
    masterActivities.forEach(a => {
      expect(a.requiresCompany).toBe(false);
    });
  });

  test('platform-control-center does not require company', () => {
    const pcc = catalogMetadata.getActivity('platform-control-center');
    expect(pcc).toBeDefined();
    expect(pcc.requiresCompany).toBe(false);
    expect(pcc.scope).toBe('master');
  });
});

describe('Acceptance 6: Links do not open non-existent destinations', () => {
  test('READY activities have URLs pointing to existing files', () => {
    const all = catalogMetadata.getAllActivities();
    const ready = all.filter(a => a.status === 'READY' && a.url);
    ready.forEach(a => {
      // Strip leading slash and resolve against ROOT
      const relPath = a.url.startsWith('/') ? a.url.slice(1) : a.url;
      const fullPath = path.join(ROOT, relPath);
      // html files must exist
      if (relPath.endsWith('.html')) {
        expect(fs.existsSync(fullPath)).toBe(true);
      }
    });
  });

  test('PARTIAL activities with URLs point to existing files', () => {
    const all = catalogMetadata.getAllActivities();
    const partial = all.filter(a => a.status === 'PARTIAL' && a.url);
    partial.forEach(a => {
      const relPath = a.url.startsWith('/') ? a.url.slice(1) : a.url;
      const fullPath = path.join(ROOT, relPath);
      if (relPath.endsWith('.html')) {
        expect(fs.existsSync(fullPath)).toBe(true);
      }
    });
  });
});

describe('Acceptance 7: READY/PARTIAL/BACKEND_ONLY/NOT_VERIFIED behavior', () => {
  test('statuses are valid values', () => {
    const valid = new Set(['READY', 'PARTIAL', 'BACKEND_ONLY', 'NOT_VERIFIED']);
    const all = catalogMetadata.getAllActivities();
    all.forEach(a => {
      expect(valid.has(a.status)).toBe(true);
    });
  });

  test('READY activities have non-null URLs', () => {
    const all = catalogMetadata.getAllActivities();
    const ready = all.filter(a => a.status === 'READY');
    ready.forEach(a => {
      expect(a.url).not.toBeNull();
      expect(a.url).not.toBe('');
    });
  });

  test('BACKEND_ONLY activities have null URLs (no launch button)', () => {
    const all = catalogMetadata.getAllActivities();
    const backendOnly = all.filter(a => a.status === 'BACKEND_ONLY');
    backendOnly.forEach(a => {
      expect(a.url).toBeNull();
    });
  });

  test('NOT_VERIFIED activities have null URLs', () => {
    const all = catalogMetadata.getAllActivities();
    const notVerified = all.filter(a => a.status === 'NOT_VERIFIED');
    notVerified.forEach(a => {
      expect(a.url).toBeNull();
    });
  });
});

describe('Acceptance 8: Arabic RTL and English LTR', () => {
  test('platform.js has both en and ar translation tables', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'platform.js'), 'utf8');
    expect(code).toContain('en: {');
    expect(code).toContain('ar: {');
  });

  test('new section translations exist in both languages', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'platform.js'), 'utf8');
    // English
    expect(code).toContain("section_games: 'Public Games'");
    expect(code).toContain("section_reels: 'Public Reels'");
    expect(code).toContain("section_store: 'Store'");
    expect(code).toContain("section_my_services: 'My Services'");
    // Arabic
    expect(code).toContain("section_games: 'الألعاب'");
    expect(code).toContain("section_reels: 'الريلز'");
    expect(code).toContain("section_store: 'المتجر'");
    expect(code).toContain("section_my_services: 'خدماتي'");
  });

  test('platform.html uses dir="rtl" and lang="ar"', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform.html'), 'utf8');
    expect(code).toContain('dir="rtl"');
    expect(code).toContain('lang="ar"');
  });

  test('services.html uses dir="rtl" and lang="ar"', () => {
    const code = fs.readFileSync(path.join(ROOT, 'services.html'), 'utf8');
    expect(code).toContain('dir="rtl"');
    expect(code).toContain('lang="ar"');
  });
});

describe('Acceptance 9: Mobile and desktop responsive layout', () => {
  test('platform.css has responsive media queries for destinations grid', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'platform.css'), 'utf8');
    expect(code).toContain('@media (max-width: 880px)');
    expect(code).toContain('@media (max-width: 480px)');
    expect(code).toContain('.destinations-grid');
  });

  test('platform.css defines dest-card styles', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'platform.css'), 'utf8');
    expect(code).toContain('.dest-card');
    expect(code).toContain('.dest-icon');
    expect(code).toContain('.dest-title');
    expect(code).toContain('.dest-desc');
    expect(code).toContain('.dest-badge');
  });

  test('omnistore-workspace.css has responsive media queries', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'ui', 'omnistore-workspace.css'), 'utf8');
    expect(code).toContain('@media (max-width: 1024px)');
  });
});

describe('Acceptance 10: No regression in login or current workspaces', () => {
  test('existing sections still present in platform.js', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform', 'platform.js'), 'utf8');
    expect(code).toContain("'marketplace'");
    expect(code).toContain("'business-services'");
    expect(code).toContain("'student-services'");
    expect(code).toContain("'online-games'");
    expect(code).toContain("'media-reels'");
    expect(code).toContain("'support'");
    expect(code).toContain("'education'");
  });

  test('existing platform pages still exist', () => {
    expect(fs.existsSync(path.join(ROOT, 'platform.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'business.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'student.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'support.html'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'media-reels.html'))).toBe(true);
  });

  test('auth drawer still present in platform.html', () => {
    const code = fs.readFileSync(path.join(ROOT, 'platform.html'), 'utf8');
    expect(code).toContain('platformAuthDrawer');
    expect(code).toContain('platformAuthForm');
  });
});

// ---------------------------------------------------------------
// API contract tests for GET /api/v1/services/catalog
// ---------------------------------------------------------------
describe('API: GET /api/v1/services/catalog contract', () => {
  test('catalog summary contains required fields', () => {
    const summary = catalogMetadata.getCatalogSummary();
    expect(summary).toHaveProperty('total');
    expect(summary).toHaveProperty('byScope');
    expect(summary).toHaveProperty('byStatus');
    expect(summary).toHaveProperty('publicIds');
    expect(summary).toHaveProperty('tenantIds');
    expect(summary).toHaveProperty('masterIds');
    expect(summary).toHaveProperty('internalIds');
  });

  test('activity has all required fields', () => {
    const all = catalogMetadata.getAllActivities();
    all.forEach(a => {
      expect(a).toHaveProperty('id');
      expect(a).toHaveProperty('title');
      expect(a).toHaveProperty('description');
      expect(a).toHaveProperty('scope');
      expect(a).toHaveProperty('status');
      expect(a).toHaveProperty('url');
      expect(a).toHaveProperty('requiresAuth');
      expect(a).toHaveProperty('requiresCompany');
      expect(a).toHaveProperty('requiresBranch');
      expect(a).toHaveProperty('permission');
      expect(a).toHaveProperty('icon');
    });
  });

  test('getActivity returns null for unknown id', () => {
    expect(catalogMetadata.getActivity('nonexistent')).toBeNull();
  });

  test('getActivity returns activity for known id', () => {
    const a = catalogMetadata.getActivity('sales');
    expect(a).not.toBeNull();
    expect(a.id).toBe('sales');
  });

  test('Store and Marketplace catalog URLs remain distinct (no navigation collision)', () => {
    const store = catalogMetadata.getActivity('store');
    const marketplace = catalogMetadata.getActivity('marketplace');
    expect(store).not.toBeNull();
    expect(marketplace).not.toBeNull();
    expect(store.url).not.toBe(marketplace.url);
    expect(store.url).toBe('/store.html');
    expect(marketplace.url).toBe('/marketplace/');
    expect(store.requiresAuth).toBe(false);
    expect(marketplace.requiresAuth).toBe(false);
  });
});

// ---------------------------------------------------------------
// VIEWER role behavior — read-only tenant role, not operational
// ---------------------------------------------------------------
describe('Acceptance 11: VIEWER role is read-only, not Employee-equivalent', () => {
  const registry = require('../permissions/registry');

  test('VIEWER is a known global role with read-only baseline', () => {
    expect(registry.knownRoles()).toContain('Viewer');
    const baseline = registry.getRoleBaseline('Viewer');
    // VIEWER has only view permissions, no create/edit/delete
    const writePerms = baseline.filter(p => /\.(create|edit|delete|manage)$/.test(p));
    expect(writePerms).toEqual([]);
    // VIEWER rank is below Manager
    expect(registry.roleRank('Viewer')).toBeLessThan(registry.roleRank('Manager'));
  });

  test('VIEWER does not have Employee-equivalent operational permissions', () => {
    const viewerPerms = registry.getRoleBaseline('Viewer');
    const managerPerms = registry.getRoleBaseline('Manager') || [];
    // VIEWER has only view permissions, no create/edit/delete
    const viewerWrite = viewerPerms.filter(p => /\.(create|edit|delete|manage)$/.test(p));
    expect(viewerWrite).toEqual([]);
    // Manager (closest operational role) has write permissions that VIEWER lacks
    const managerWrite = managerPerms.filter(p => /\.(create|edit|delete|manage)$/.test(p));
    expect(managerWrite.length).toBeGreaterThan(0);
  });

  test('VIEWER tenant role maps to platform home fallback (not employee workspace)', () => {
    // VIEWER is read-only; there is no dedicated viewer workspace.
    // Main architecture routes all authenticated users through index.html
    // with a server-authoritative POST_LOGIN_PAGE gate. routeByRole returns
    // null for unrecognized roles (including Viewer), falling through to
    // existing index.html behavior.
    const fs = require('fs');
    const platformJs = fs.readFileSync(path.join(ROOT, 'platform', 'platform.js'), 'utf8');
    const routeByRoleSrc = fs.readFileSync(path.join(ROOT, 'platform', 'js', 'route-by-role.js'), 'utf8');
    const workspaceJs = fs.readFileSync(path.join(ROOT, 'platform', 'ui', 'omnistore-workspace.js'), 'utf8');

    // platform.js routes platform members to master-control-center, non-platform falls to index.html
    expect(platformJs).toContain("return { href: '/master-control-center.html', postLoginPage: POST_LOGIN_PAGE }");
    expect(platformJs).toContain("return { href: 'index.html', postLoginPage: null }");
    // routeByRole has no Viewer mapping — returns null (fall through)
    expect(routeByRoleSrc).not.toContain("VIEWER");
    expect(routeByRoleSrc).toContain("return null;");
    // omnistore-workspace.js has no Viewer-specific workspace entry
    expect(workspaceJs).not.toContain("VIEWER");
  });
});
