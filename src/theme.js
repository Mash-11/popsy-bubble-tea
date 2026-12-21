// Light / dark theme. The first paint is set by a tiny script in each page's <head>;
// this wires the toggle, remembers the choice and follows the system until one is made.
const KEY = 'popsy-theme';
const root = document.documentElement;
const sys = matchMedia('(prefers-color-scheme: dark)');

function paint(theme, animate) {
  if (animate) {
    root.classList.add('theme-anim');
    clearTimeout(paint.t);
    paint.t = setTimeout(() => root.classList.remove('theme-anim'), 500);
  }
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#140a06' : '#22110b';
  const btn = document.getElementById('themeBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(theme === 'dark'));
    btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
}

export function initTheme() {
  paint(root.dataset.theme === 'dark' ? 'dark' : 'light', false);
  document.getElementById('themeBtn')?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch {}
    paint(next, true);
  });
  sys.addEventListener('change', (e) => {
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch {}
    if (!saved) paint(e.matches ? 'dark' : 'light', true);
  });
}
