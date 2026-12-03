/* gateway.js — Education Gateway page runtime.
 *
 * SCOPE. The Education Gateway is the entry point to education centers and
 * teacher/student workspaces. It runs after authentication and is responsible
 * for:
 *   1. Fetching the current user profile from /api/v1/auth/me (bearer token
 *      comes from the HttpOnly access_token cookie sent automatically).
 *   2. Rendering the tenant context (company name) and welcome message.
 *   3. Wiring the logout button (clears session cookie, redirects to login).
 *   4. Wiring the language toggle buttons (Arabic <-> English).
 *   5. Showing/hiding education navigation entries based on the user's
 *      effective education role (Owner/Admin/Teacher/Student/none).
 *
 * CONTRACT. Never invent endpoints. Never send tenant headers/body/query keys
 * — the server resolves tenant identity from the signed JWT claim. All DOM
 * updates use only elements that exist in gateway.html.
 */
(function () {
  'use strict';

  var API_BASE = '/api/v1';

  var tenantNameEl = document.getElementById('tenantName');
  var userWelcomeEl = document.getElementById('userWelcome');
  var logoutBtn = document.getElementById('logoutBtn');
  var tenantContextEl = document.getElementById('tenantContext');
  var langBtns = document.querySelectorAll('.os-lang-btn[data-lang]');

  function escapeHtml(text) {
    if (text == null) return '';
    var div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
  }

  function setWelcome(name, role) {
    if (!userWelcomeEl) return;
    var label = role === 'Owner' ? 'صاحب العمل' : role === 'Admin' ? 'المدير' : role === 'Teacher' ? 'المعلم' : role === 'Student' ? 'الطالب' : 'مستخدم';
    userWelcomeEl.textContent = 'مرحباً، ' + escapeHtml(name) + ' (' + label + ')';
  }

  function setTenant(name) {
    if (!tenantNameEl) return;
    tenantNameEl.textContent = escapeHtml(name || '—');
    if (tenantContextEl) tenantContextEl.style.display = name ? '' : 'none';
  }

  function loadUser() {
    return fetch(API_BASE + '/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' }
    }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        setTenant('—');
        setWelcome('زائر', 'none');
        if (logoutBtn) logoutBtn.style.display = 'none';
        return null;
      }
      if (!res.ok) return null;
      return res.json();
    }).then(function (data) {
      if (!data || !data.data || !data.data.user) return;
      var user = data.data.user;
      setWelcome(user.fullName || user.username, user.role);
      // Tenant name: derive from effective tenant context if available,
      // otherwise fall back to the user's first tenant id.
      var tenantLabel = (data.data.effectiveRole && user.tenantIds && user.tenantIds[0])
        ? user.tenantIds[0]
        : '—';
      setTenant(tenantLabel);
    }).catch(function () {
      setTenant('—');
      setWelcome('زائر', 'none');
    });
  }

  function handleLogout() {
    if (!logoutBtn) return;
    logoutBtn.addEventListener('click', function (e) {
      e.preventDefault();
      fetch(API_BASE + '/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' }
      }).then(function () {
        window.location.href = '/auth/login.html';
      }).catch(function () {
        window.location.href = '/auth/login.html';
      });
    });
  }

  function handleLangToggle() {
    langBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lang = btn.getAttribute('data-lang');
        if (!lang) return;
        try {
          localStorage.setItem('omnistore_language', lang);
          localStorage.setItem('omnistore_platform_lang', lang);
        } catch (e) {}
        var dir = lang === 'ar' ? 'rtl' : 'ltr';
        if (document.documentElement) {
          document.documentElement.setAttribute('dir', dir);
          document.documentElement.setAttribute('lang', lang);
        }
        langBtns.forEach(function (b) {
          var bLang = b.getAttribute('data-lang');
          if (bLang === lang) {
            b.classList.add('os-active');
            b.setAttribute('aria-pressed', 'true');
          } else {
            b.classList.remove('os-active');
            b.setAttribute('aria-pressed', 'false');
          }
        });
      });
    });
  }

  function init() {
    loadUser();
    handleLogout();
    handleLangToggle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
