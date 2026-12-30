/* NEXORA shared theme controller — dark by default, with persistent local preference. */
(() => {
  'use strict';
  const STORAGE_KEY = 'nexora-theme-preference';
  const validTheme = (value) => value === 'light' ? 'light' : 'dark';
  const getStoredTheme = () => {
    try { return validTheme(localStorage.getItem(STORAGE_KEY)); }
    catch (_) { return 'dark'; }
  };
  const applyTheme = (theme, persist = false) => {
    const selected = validTheme(theme);
    document.documentElement.dataset.theme = selected;
    document.documentElement.style.colorScheme = selected;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', selected === 'light' ? '#f4f7fb' : '#08111f');
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      const nextTheme = selected === 'dark' ? 'light' : 'dark';
      const label = nextTheme === 'light' ? 'الوضع النهاري' : 'الوضع الليلي';
      const symbol = nextTheme === 'light' ? '☀' : '☾';
      const icon = button.querySelector('.theme-toggle-symbol');
      const text = button.querySelector('.theme-toggle-label');
      if (icon) icon.textContent = symbol;
      if (text) text.textContent = label;
      button.setAttribute('aria-label', `التبديل إلى ${label}`);
      button.setAttribute('title', `التبديل إلى ${label}`);
      button.setAttribute('aria-pressed', String(selected === 'light'));
    });
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, selected); } catch (_) { /* Private browsing may block storage. */ }
    }
  };

  // Apply before styles paint to avoid a flash of the wrong theme.
  applyTheme(getStoredTheme(), false);
  const bindToggles = () => {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      if (button.dataset.themeBound === 'true') return;
      button.dataset.themeBound = 'true';
      button.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme || 'dark';
        applyTheme(current === 'dark' ? 'light' : 'dark', true);
      });
    });
    applyTheme(document.documentElement.dataset.theme || 'dark', false);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindToggles, { once: true });
  else bindToggles();
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) applyTheme(event.newValue, false);
  });
})();
