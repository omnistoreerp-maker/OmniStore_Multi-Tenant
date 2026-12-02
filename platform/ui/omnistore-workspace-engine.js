/* OmniStore Workspace Engine — shared module for role-based workspace pages.
   Reused by: admin-workspace.html, manager-workspace.html,
              branch-manager-workspace.html, employee-workspace.html.
   Scoped: no global CSS/JS impact beyond the including page. */

(function () {
  'use strict';

  window.OmniWorkspaceEngine = window.OmniWorkspaceEngine || {};

  // ---- i18n helper ----
  function t(key, fallback) {
    if (window.OmniLang && window.OmniLang.t) {
      return window.OmniLang.t(key) || fallback || key;
    }
    return fallback || key;
  }

  window.OmniWorkspaceEngine.t = t;

  // ---- Escape HTML ----
  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  window.OmniWorkspaceEngine.escapeHtml = escapeHtml;

  // ---- Fetch with auth (reuses existing cookie-based JWT session) ----
  async function apiGet(path) {
    const res = await fetch('/api/v1' + path, {
      credentials: 'include',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  window.OmniWorkspaceEngine.apiGet = apiGet;

  // ---- Check access: verifies user role from /auth/me ----
  async function checkAccess(allowedRoles, onGranted, onDenied) {
    try {
      const data = await apiGet('/auth/me');
      const userData = data.data || {};
      const userObj = userData.user || {};
      // Backend stores role in PascalCase (e.g. 'Admin'); normalize to UPPERCASE
      // so the UPPERCASE allowedRoles passed by workspace pages match reliably.
      const userRole = String(userObj.role || '').toUpperCase();

      if (!allowedRoles.includes(userRole)) {
        if (onDenied) onDenied(userObj);
        return false;
      }

      if (onGranted) onGranted(userObj, userData);
      return true;
    } catch (err) {
      console.warn('Workspace engine: access check failed', err.message);
      if (onDenied) onDenied(null);
      return false;
    }
  }

  window.OmniWorkspaceEngine.checkAccess = checkAccess;

  // ---- Render user avatar + name in topbar ----
  function renderUser(actor, containerId) {
    const el = document.getElementById(containerId);
    if (!el || !actor) return;
    const initials = (actor.username || 'U').charAt(0).toUpperCase();
    el.innerHTML =
      '<div class="ws-user-avatar">' + initials + '</div>' +
      '<div style="text-align:right;">' +
      '<div style="font-size:13px; font-weight:600;">' + escapeHtml(actor.username) + '</div>' +
      '<div style="font-size:11px; color:var(--ws-muted);">' + escapeHtml(actor.role || '') + '</div>' +
      '</div>';
  }

  window.OmniWorkspaceEngine.renderUser = renderUser;

  // ---- Render navigation sidebar items ----
  function renderNav(items, containerId) {
    const nav = document.getElementById(containerId);
    if (!nav) return;
    let html = '';
    items.forEach(function (item) {
      html += '<a class="ws-nav-item" href="' + escapeHtml(item.href || '#') + '" data-i18n="' + (item.i18nKey || '') + '">' +
        '<i class="ti ' + escapeHtml(item.icon || 'ti-layout-2') + '"></i>' +
        '<span>' + escapeHtml(item.label) + '</span>' +
        '</a>';
    });
    nav.innerHTML = html;
  }

  window.OmniWorkspaceEngine.renderNav = renderNav;

  // ---- Render stat cards grid ----
  function renderStats(cards, containerId) {
    const grid = document.getElementById(containerId);
    if (!grid) return;
    let html = '';
    cards.forEach(function (card) {
      const showValue = card.value !== null && card.value !== undefined;
      html += '<div class="ws-card">' +
        '<div class="ws-card-title" data-i18n="' + (card.i18nKey || '') + '">' + escapeHtml(card.title) + '</div>' +
        (showValue
          ? '<div class="ws-card-value">' + card.value + '</div>'
          : '<div class="ws-card-value ws-card-unavailable">—</div>') +
        (card.subtitle
          ? '<div style="font-size:12px; color:var(--ws-muted); margin-top:6px;" data-i18n="' + (card.subtitleKey || '') + '">' + escapeHtml(card.subtitle) + '</div>'
          : '') +
        '<div style="margin-top:12px;"><i class="ti ' + escapeHtml(card.icon || 'ti-layout-2') + '" style="opacity:0.3;"></i></div>' +
        '</div>';
    });
    grid.innerHTML = html;
  }

  window.OmniWorkspaceEngine.renderStats = renderStats;

  // ---- Init sidebar toggle (mobile) ----
  function initSidebar(toggleId, sidebarId, navId) {
    const toggle = document.getElementById(toggleId);
    const sidebar = document.getElementById(sidebarId);
    const nav = document.getElementById(navId);
    if (!toggle || !sidebar) return;
    toggle.addEventListener('click', function () {
      sidebar.classList.toggle('open');
    });
    if (nav) {
      nav.addEventListener('click', function (e) {
        if (e.target.closest('.ws-nav-item')) {
          sidebar.classList.remove('open');
        }
      });
    }
  }

  window.OmniWorkspaceEngine.initSidebar = initSidebar;

  // ---- Set RTL document attributes ----
  function setRTL() {
    document.documentElement.setAttribute('dir', 'rtl');
    document.documentElement.lang = 'ar';
  }

  window.OmniWorkspaceEngine.setRTL = setRTL;

  // ---- Initialize Tabler if available ----
  function initTabler() {
    if (window.tabler && typeof window.tabler.init === 'function') {
      try { window.tabler.init(document.body); } catch (e) {}
    }
  }

  window.OmniWorkspaceEngine.initTabler = initTabler;

})();
