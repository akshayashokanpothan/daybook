// Dark unless picked otherwise: light, dark or whatever the phone uses. Runs before the page draws, so it never flashes the wrong one.
(() => {
  const phone = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    let pick;
    try { pick = localStorage.getItem('theme'); } catch { /* private mode */ }
    const dark = !pick || pick === 'dark' || (pick === 'auto' && phone.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#0E0F12' : '#FFFFFF';
  };
  apply();
  phone.addEventListener('change', apply);
  window.applyTheme = apply;
  // The New Year look, 31 December to the end of 3 January in India (newyear.js).
  if (Date.now() >= Date.parse('2026-12-31T00:00+05:30') && Date.now() < Date.parse('2027-01-04T00:00+05:30')) document.documentElement.dataset.newyear = '';
})();
