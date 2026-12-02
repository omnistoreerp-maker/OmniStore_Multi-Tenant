(function () {
  'use strict';

  const API = '/api/v1/services';
  const STORAGE_KEY = 'omnistore_language';
  const LEGACY_STORAGE_KEY = 'omnistore_platform_lang';
  const SESSION_USER_KEY = 'cairo_session_user';
  const AUTH_API = '/api/v1/auth';
  const PLATFORM_API = '/api/v1/platform';

  // Scope labels for the badge.
  const SCOPE_LABELS = {
    public: { ar: 'عام', en: 'Public' },
    tenant: { ar: 'مستأجر', en: 'Tenant' },
    master: { ar: 'ماستر', en: 'Master' },
    internal: { ar: 'داخلي', en: 'Internal' }
  };

  const STATUS_LABELS = {
    READY: { ar: 'جاهز', en: 'Ready' },
    PARTIAL: { ar: 'جزئي', en: 'Partial' },
    BACKEND_ONLY: { ar: 'خلفي فقط', en: 'Backend Only' },
    NOT_VERIFIED: { ar: 'غيرSpielbericht', en: 'Not Verified' }
  };

  const TRANSLATIONS = {
    en: {
      services_title: 'My Services — OmniStore',
      brand_tag: 'Unified Workspace',
      hero_badge_auth: 'Unified Workspace',
      hero_pill_auth: 'For activities needing login, data, company or permissions',
      services_desc: 'Unified workspace for every activity needing login, email identity, user identity, company or branch, permissions or subscription, and saved workspace or transactions.',
      my_services_title: 'My Services — Available Activities',
      auth_required_title: 'Authentication Required',
      auth_required_desc: 'You must sign in to access your services. Games, Reels, Store and Marketplace remain browsable from the home page without login.',
      cta_back_home: 'Back to Home',
      nav_my_services: 'My Services',
      nav_my_services_short: 'My Services',
      cta_title_services: 'Need a service not shown here?',
      cta_sub_services: 'Review the full activity list or contact your company service owner.',
      auth_title: 'Sign in',
      auth_sub: 'Use your account to reach your dashboards.',
      auth_user: 'Username or email',
      auth_pass: 'Password',
      auth_submit: 'Sign in',
      auth_error_invalid: 'Incorrect username or password.',
      auth_error_denied: 'Your account cannot access this company.',
      auth_error_network: 'Network error. Please try again.',
      nav_login: 'Sign in',
      nav_home: 'Home',
      nav_market: 'Market',
      nav_business: 'Business Solutions',
      nav_online_games: 'Online Games',
      nav_market_short: 'Market',
      nav_business_short: 'Business',
      nav_online_games_short: 'Online Games',
      status_ready: 'Ready',
      status_partial: 'Partial',
      status_backend_only: 'Backend Only',
      status_not_verified: 'Not Verified',
      status_internal: 'Internal Only',
      status_internal: 'Internal Only',
      scope_public: 'Public',
      scope_tenant: 'Tenant',
      scope_master: 'Master',
      scope_internal: 'Internal',
      footer_rights: 'All rights reserved'
    },
    ar: {
      services_title: 'خدماتي — OmniStore',
      brand_tag: 'مساحة العمل الموحدة',
      hero_badge_auth: 'مساحة العمل الموحدة',
      hero_pill_auth: 'لكل نشاط يحتاج دخولاً أو بيانات أو شركة أو صلاحيات',
      services_desc: 'مساحة العمل الموحدة لكل نشاط يحتاج تسجيل دخول، بريد إلكتروني، هوية مستخدم، شركة أو فرعًا، صلاحيات أو اشتراكًا، ومساحة عمل أو معاملات محفوظة.',
      my_services_title: 'خدماتي — الأنشطة المتاحة',
      auth_required_title: 'تسجيل الدخول مطلوب',
      auth_required_desc: 'يجب تسجيل الدخول للوصول إلى خدماتك. الألعاب، الريلز، المتجر والسوق تظل قابلة للتصفح من الصفحة الرئيسية دون تسجيل دخول.',
      cta_back_home: 'العودة للرئيسية',
      nav_my_services: 'خدماتي',
      nav_my_services_short: 'خدماتي',
      cta_title_services: 'هل تحتاج إلى خدمة غير معروضة هنا؟',
      cta_sub_services: 'راجع قائمة الأنشطة الكاملة أو تواصل مع مسؤول الخدمات في شركتك.',
      auth_title: 'تسجيل الدخول',
      auth_sub: 'ادخل بيانات حسابك للوصول إلى لوحاتك.',
      auth_user: 'اسم المستخدم أو البريد الإلكتروني',
      auth_pass: 'كلمة المرور',
      auth_submit: 'دخول',
      auth_error_invalid: 'بيانات الدخول غير صحيحة.',
      auth_error_denied: 'لا يملك حسابك صلاحية الوصول.',
      auth_error_network: 'تعذر الاتصال. حاول مجددًا.',
      nav_login: 'تسجيل الدخول',
      nav_home: 'الرئيسية',
      nav_market: 'السوق',
      nav_business: 'حلول الأعمال',
      nav_online_games: 'ألعاب أونلاين',
      nav_market_short: 'الماركت',
      nav_business_short: 'الأعمال',
      nav_online_games_short: 'ألعاب أونلاين',
      status_ready: 'جاهز',
      status_partial: 'جزئي',
      status_backend_only: 'خلفي فقط',
      status_not_verified: 'غير مؤهل',
      status_internal: 'داخلي فقط',
      status_internal: 'داخلي فقط',
      scope_public: 'عام',
      scope_tenant: 'مستأجر',
      scope_master: 'ماستر',
      scope_internal: 'داخلي',
      footer_rights: 'جميع الحقوق محفوظة'
    }
  };

  function getLang() {
    if (window.OmniLang) return window.OmniLang.get();
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (saved === 'ar' || saved === 'en') return saved;
    } catch (_) {}
    return 'en';
  }

  function t(key) {
    const lang = getLang();
    const table = TRANSLATIONS[lang] || TRANSLATIONS.en;
    return table[key] !== undefined ? table[key] : (TRANSLATIONS.en[key] || key);
  }

  function applyLang() {
    const lang = getLang();
    const table = TRANSLATIONS[lang] || TRANSLATIONS.en;
    const html = document.documentElement;
    html.setAttribute('lang', table.lang || 'ar');
    html.setAttribute('dir', table.dir || 'rtl');
    document.querySelectorAll('[data-i18n]').forEach(function (node) {
      const key = node.getAttribute('data-i18n');
      if (table[key] !== undefined) node.textContent = table[key];
    });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function scopeClass(scope) {
    return 'scope-' + scope;
  }

  function statusBadge(status) {
    const lang = getLang();
    const label = STATUS_LABELS[status];
    const text = label ? (label[lang] || label.en) : status;
    const span = el('span', 'status-badge status-' + status.toLowerCase().replace(/_/g, '-'), text);
    return span;
  }

  function scopeBadge(scope) {
    const lang = getLang();
    const label = SCOPE_LABELS[scope];
    const text = label ? (label[lang] || label.en) : scope;
    const span = el('span', 'scope-badge ' + scopeClass(scope), text);
    return span;
  }

  function titleFor(activity, lang) {
    const title = activity.title;
    if (!title) return activity.id;
    if (typeof title === 'string') return title;
    return title[lang] || title.en || activity.id;
  }

  function descFor(activity, lang) {
    const desc = activity.description;
    if (!desc) return '';
    if (typeof desc === 'string') return desc;
    return desc[lang] || desc.en || '';
  }

  // Check if the current user can access this activity based on role/scope.
  // This is a client-side hint only; the server enforces the real gate.
  function canAccessActivity(activity, authState) {
    // Public activities are always accessible (but may not be in My Services).
    if (activity.scope === 'public') return true;
    // Tenant, master, internal require authentication.
    if (!authState || !authState.authenticated) return false;
    // Master-only activities require platform role.
    if (activity.scope === 'master') {
      return authState.platformRole !== null && authState.platformRole !== undefined;
    }
    // Internal-only activities require platform admin.
    if (activity.scope === 'internal') {
      return authState.platformRole === 'MASTER_OWNER' || authState.platformRole === 'PLATFORM_ADMIN';
    }
    // Tenant activities: any authenticated user.
    return true;
  }

  async function loadJSON(path) {
    const res = await fetch(API + path, { method: 'GET', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('Failed to load ' + path + ': ' + res.status);
    const json = await res.json();
    if (!json || !json.success) throw new Error('Invalid envelope for ' + path);
    return json.data;
  }

  async function checkAuth() {
    try {
      const res = await fetch(PLATFORM_API + '/me', {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('access_token') || '') },
        credentials: 'same-origin'
      });
      const data = await res.json().catch(() => null);
      if (data && data.success && data.data) {
        return {
          authenticated: true,
          username: data.data.username,
          platformRole: data.data.platformRole,
          role: data.data.role
        };
      }
    } catch (_) {}
    return { authenticated: false };
  }

  function renderServices(activities, authState) {
    const root = document.getElementById('services-grid');
    const countRoot = document.getElementById('services-count');
    const authGate = document.getElementById('auth-gate');
    if (!root) return;

    root.innerHTML = '';

    // Filter: only tenant, master, internal scopes for My Services.
    // Public activities (games, reels, store, marketplace) are excluded.
    const myServices = activities.filter(a => a.scope !== 'public');

    if (countRoot) countRoot.textContent = myServices.length + ' ' + (getLang() === 'ar' ? 'نشاط' : 'activities');

    // Auth gate visibility.
    if (authGate) {
      if (authState && authState.authenticated) {
        authGate.setAttribute('hidden', '');
      } else {
        authGate.removeAttribute('hidden');
      }
    }

    if (myServices.length === 0) {
      root.appendChild(el('p', 'empty-state', t('services_desc')));
      return;
    }

    for (const a of myServices) {
      const accessible = canAccessActivity(a, authState);
      const card = el('div', 'service-card ' + (accessible ? 'accessible' : 'locked'));
      card.setAttribute('data-activity-id', a.id);

      // Icon
      const iconWrap = el('div', 'service-icon');
      iconWrap.appendChild((function () {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '24');
        svg.setAttribute('height', '24');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        // Use a generic circle path; real icons come from CSS classes.
        path.setAttribute('d', 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5');
        svg.appendChild(path);
        return svg;
      })());
      card.appendChild(iconWrap);

      // Header
      const header = el('div', 'service-header');
      const title = el('h3', 'service-title', titleFor(a, getLang()));
      header.appendChild(title);
      header.appendChild(scopeBadge(a.scope));
      header.appendChild(statusBadge(a.status));
      card.appendChild(header);

      // Description
      card.appendChild(el('p', 'service-desc', descFor(a, getLang())));

      // Meta: requirements
      const meta = el('div', 'service-meta');
      const reqs = [];
      if (a.requiresAuth) reqs.push(t('nav_login'));
      if (a.requiresCompany) reqs.push(t('scope_tenant') + ' (Company)');
      if (a.requiresBranch) reqs.push(t('scope_tenant') + ' (Branch)');
      if (a.permission) reqs.push('Permission: ' + a.permission);
      meta.textContent = reqs.length ? reqs.join(' · ') : 'No requirements';
      card.appendChild(meta);

      // Launch button or lock message
      const actions = el('div', 'service-actions');
      if (!accessible) {
        const locked = el('span', 'service-locked', t('auth_required_title'));
        actions.appendChild(locked);
      } else if (a.status === 'BACKEND_ONLY' || a.status === 'INTERNAL') {
        const info = el('span', 'service-info', t('status_' + a.status.toLowerCase()));
        actions.appendChild(info);
      } else if (a.url) {
        const btn = el('a', 'service-link', t('cta_open') || 'Open');
        btn.href = a.url;
        btn.setAttribute('aria-label', 'Open ' + titleFor(a, getLang()));
        actions.appendChild(btn);
      } else {
        const disabled = el('span', 'service-link service-link-disabled', t('status_coming_soon') || 'Coming Soon');
        actions.appendChild(disabled);
      }
      card.appendChild(actions);

      root.appendChild(card);
    }
  }

  async function init() {
    applyLang();

    let authState = null;
    try {
      authState = await checkAuth();
    } catch (_) {
      authState = { authenticated: false };
    }

    try {
      const data = await loadJSON('/catalog');
      renderServices(data.activities || [], authState);
    } catch (err) {
      console.error('services.js init error:', err);
      const root = document.getElementById('services-grid');
      if (root) {
        root.innerHTML = '<p style="color:#b91c1c">Unable to load services catalog. Please try again later.</p>';
      }
    }

    // Auth drawer wiring (compact, non-blocking).
    const openBtn = document.getElementById('openAuthDrawer');
    const closeBtn = document.getElementById('servicesAuthClose');
    const overlay = document.getElementById('servicesAuthOverlay');
    const drawer = document.getElementById('servicesAuthDrawer');
    const form = document.getElementById('servicesAuthForm');
    const errorEl = document.getElementById('servicesAuthError');

    function openDrawer() { if (overlay) overlay.removeAttribute('hidden'); if (drawer) drawer.removeAttribute('hidden'); }
    function closeDrawer() { if (overlay) overlay.setAttribute('hidden', ''); if (drawer) drawer.setAttribute('hidden', ''); if (errorEl) { errorEl.setAttribute('hidden', ''); errorEl.textContent = ''; } }

    if (openBtn) openBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (overlay) overlay.addEventListener('click', closeDrawer);

    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        const userEl = document.getElementById('servicesAuthUser');
        const passEl = document.getElementById('servicesAuthPass');
        const username = userEl ? userEl.value : '';
        const password = passEl ? passEl.value : '';
        fetch(AUTH_API + '/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d && d.success && d.data && d.data.accessToken) {
              localStorage.setItem('access_token', d.data.accessToken);
              if (d.data.refreshToken) localStorage.setItem('refresh_token', d.data.refreshToken);
              closeDrawer();
              // Re-render with auth state.
              init();
            } else {
              if (errorEl) { errorEl.removeAttribute('hidden'); errorEl.textContent = t('auth_error_invalid'); }
            }
          })
          .catch(function () {
            if (errorEl) { errorEl.removeAttribute('hidden'); errorEl.textContent = t('auth_error_network'); }
          });
      });
    }

    // Language switcher (minimal inline toggle).
    const langSlot = document.getElementById('lang-switch');
    if (langSlot) {
      langSlot.innerHTML = '';
      ['ar', 'en'].forEach(function (code) {
        const btn = el('button', 'lang-btn' + (getLang() === code ? ' is-active' : ''), code.toUpperCase());
        btn.addEventListener('click', function () {
          try { localStorage.setItem(STORAGE_KEY, code); } catch (_) {}
          applyLang();
          // Re-render to update titles/descriptions.
          init();
        });
        langSlot.appendChild(btn);
      });
    }
  }

  // Bootstrap.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
