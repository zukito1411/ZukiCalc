/* Loaded before styles so the saved appearance is applied before the first paint. */
(() => {
  const storageKey = 'zukicalc.theme';
  const options = Object.freeze([
    { id: 'automatic', name: 'Automatic', scheme: 'system' },
    { id: 'light', name: 'Light', scheme: 'light' },
    { id: 'dark', name: 'Dark', scheme: 'dark' },
    { id: 'corporate-blue', name: 'Corporate Blue', scheme: 'light' },
    { id: 'forest-green', name: 'Forest Green', scheme: 'light' },
    { id: 'royal-purple', name: 'Royal Purple', scheme: 'light' },
    { id: 'ocean-teal', name: 'Ocean Teal', scheme: 'light' },
    { id: 'rose-gold', name: 'Rose Gold', scheme: 'light' },
    { id: 'sunset-amber', name: 'Sunset Amber', scheme: 'light' },
    { id: 'midnight-blue', name: 'Midnight Blue', scheme: 'dark' },
    { id: 'graphite', name: 'Graphite', scheme: 'light' },
  ].map(option => Object.freeze(option)));
  const normalise = value => options.some(option => option.id === value) ? value : 'automatic';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = 'automatic';
  try { preference = normalise(localStorage.getItem(storageKey)); } catch { /* Device saving may be disabled. */ }

  function resolvedTheme() {
    return preference === 'automatic' ? (systemTheme.matches ? 'dark' : 'light') : preference;
  }

  function updateBrowserColor() {
    const color = getComputedStyle(document.documentElement).getPropertyValue('--header').trim();
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }

  function apply() {
    const resolved = resolvedTheme();
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.colorScheme = options.find(option => option.id === resolved).scheme;
    if (document.readyState !== 'loading') updateBrowserColor();
    window.dispatchEvent(new CustomEvent('zukicalc:themechange', { detail: { preference, resolved } }));
  }

  window.ZukiCalcAppearance = Object.freeze({
    options,
    getPreference: () => preference,
    getResolvedTheme: resolvedTheme,
    setPreference(value) {
      preference = normalise(value);
      let saved = true;
      try { localStorage.setItem(storageKey, preference); } catch { saved = false; }
      apply();
      return saved;
    },
  });

  systemTheme.addEventListener('change', () => { if (preference === 'automatic') apply(); });
  window.addEventListener('storage', event => {
    if ((event.key === storageKey || event.key === null) && event.storageArea === localStorage) {
      preference = normalise(event.newValue);
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', updateBrowserColor, { once: true });
  apply();
})();
