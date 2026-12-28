'use strict';

// Center Owner Workspace JS Foundation — OmniStore ERP.
//
// Shared i18n, navigation, theme, and role-gating for workspaces (see omnistore-workspace.js).
// Roles permitted in this workspace: CenterOwner, Teacher, Student.
// Owner/Admin bypasses every permission check; they manage all centers and students.
window.omniWorkspace = {
  t: null,
  setLang: null,
  toggleDark: null,
  toggleSidebar: null,
  closeSidebar: null,
  setRole: function(role) { state.role = role; },
  init: null,
  esc: null,
  workspaceForRole: function(role) { return ROLE_WORKSPACE[role] || null; },
  isEmployeeRole: function() { return false; },
  state: { lang: 'ar', dark: false, sidebarOpen: false, role: null }
};

(function () {
  'use strict';

  // ---- Init ----
  function init(root) {
    if (!root) return;
    try {
      const savedTheme = localStorage.getItem('omni_workspace_theme');
      if (savedTheme === 'dark') toggleDark(root);
    } catch (e) {}

    try {
      const savedLang = localStorage.getItem('omni_workspace_lang');
      if (savedLang) setLang(root, savedLang);
      else setLang(root, 'ar');
    } catch (e) {
      setLang(root, 'ar');
    }

    const { qa } = $scope(root);
    qa('.os-lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const lang = this.dataset.lang;
        setLang(root, lang);
        try { localStorage.setItem('omni_workspace_lang', lang); } catch (e) {}
      });
    });

    const themeBtn = root.querySelector('.os-theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', function () { toggleDark(root); });

    const sidebarBtn = root.querySelector('.os-mobile-menu-btn');
    if (sidebarBtn) sidebarBtn.addEventListener('click', function () { toggleSidebar(root); });

    const overlay = root.querySelector('.os-sidebar-overlay');
    if (overlay) overlay.addEventListener('click', function () { closeSidebar(root); });

    const navCollapse = root.querySelector('.os-nav-collapse');
    if (navCollapse) navCollapse.addEventListener('click', function () {
      const sidebar = root.querySelector('.os-sidebar');
      if (sidebar) sidebar.classList.toggle('os-collapsed');
    });

    qa('.os-nav-link').forEach(function (link) {
      link.addEventListener('click', function () {
        qa('.os-nav-link').forEach(function (l) { l.classList.remove('is-active'); });
        this.classList.add('is-active');
        closeSidebar(root);
      });
    });

    setRole(state.role || 'centerowner');

    window.omniWorkspace.setRole('centerowner');
  }

  function toggleDark(root) {
    state.dark = !state.dark;
    const html = document.documentElement;
    if (html) html.classList.toggle('os-dark', state.dark);
    root.classList.toggle('os-dark', state.dark);
    try { localStorage.setItem('omni_workspace_theme', state.dark ? 'dark' : 'light'); } catch (e) {}
  }

  function toggleSidebar(root) {
    state.sidebarOpen = !state.sidebarOpen;
    const sidebar = root.querySelector('.os-sidebar');
    const overlay = root.querySelector('.os-sidebar-overlay');
    if (sidebar) sidebar.classList.toggle('os-open', state.sidebarOpen);
    if (overlay) overlay.classList.toggle('os-open', state.sidebarOpen);
  }

  function closeSidebar(root) {
    state.sidebarOpen = false;
    const sidebar = root.querySelector('.os-sidebar');
    const overlay = root.querySelector('.os-sidebar-overlay');
    if (sidebar) sidebar.classList.remove('os-open');
    if (overlay) overlay.classList.remove('os-open');
  }

  function setRole(role) {
    state.role = role;
    const root = document.querySelector('[data-omni-workspace]');
    if (!root) return;
    const { qa } = $scope(root);
    qa('[data-role]').forEach(function (el) {
      const roles = el.getAttribute('data-role').split(' ');
      el.style.display = roles.includes(role) ? '' : 'none';
    });
  }

  function workspaceForRole(role) {
    return ROLE_WORKSPACE[role] || null;
  }

  function isEmployeeRole(role) {
    return false;
  }

  // Expose
  window.omniWorkspace = {
    t: null,
    setLang: null,
    toggleDark: toggleDark,
    toggleSidebar: toggleSidebar,
    closeSidebar: closeSidebar,
    setRole: setRole,
    init: init,
    esc: esc,
    workspaceForRole: workspaceForRole,
    isEmployeeRole: isEmployeeRole,
    state: state
  };

  // Auto-init on the nearest [data-omni-workspace] root
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      const root = document.querySelector('[data-omni-workspace]');
      if (root) init(root);
    });
  } else {
    const root = document.querySelector('[data-omni-workspace]');
    if (root) init(root);
  }
})();
