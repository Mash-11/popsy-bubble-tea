// Shop info features: open/closed status, socials, menu overlay, reviews,
// complaints, order tracking and the map.
import gsap from 'gsap';
import { MENU } from '../shared/store.js';
import { BRAND } from './content.js';
import { $, $$, esc, cedi, toast, overlay, api, turnstile } from './ui.js';
import { icon, BRAND_COLORS } from './icons.js';

// ── opening hours: 11:00 to 05:00 every day, Accra time (UTC+0)
const OPEN_H = 11;
const CLOSE_H = 5;
function accraHour(d = new Date()) { return d.getUTCHours() + d.getUTCMinutes() / 60; }
export function isOpen(d = new Date()) { const h = accraHour(d); return h >= OPEN_H || h < CLOSE_H; }
function openText() {
  const h = accraHour();
  if (isOpen()) {
    const left = h < CLOSE_H ? CLOSE_H - h : 24 - h + CLOSE_H;
    return left <= 1 ? { open: true, short: 'Closing soon', long: `Open now · closing at 5am, last orders please` } : { open: true, short: 'Open now', long: 'Open now · till 5am tonight' };
  }
  return { open: false, short: 'Closed', long: 'Closed right now · we open at 11am' };
}

function renderStatus() {
  const t = openText();
  const el = $('#openStatus');
  if (el) {
    el.classList.toggle('is-closed', !t.open);
    el.innerHTML = `<i></i><b>${t.short}</b> ${t.open ? 'till 5am' : '· opens 11am'}`;
  }
  $$('[data-open-text]').forEach((n) => { n.textContent = t.long; n.classList.toggle('is-closed', !t.open); });
}

function renderHours() {
  const tb = $('#hoursTable');
  if (!tb) return;
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const today = (new Date().getUTCDay() + 6) % 7;
  tb.innerHTML = days.map((d, i) => `<tr class="${i === today ? 'is-today' : ''}"><th>${d}</th><td>11:00 am – 5:00 am</td></tr>`).join('');
}

// ── links & logos
export function waLink(text) {
  return `https://wa.me/${BRAND.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
function renderLinks() {
  $$('[data-wa]').forEach((a) => { a.href = waLink('Hi Popsy! 🧋'); });
  $$('[data-icon]').forEach((n) => { n.innerHTML = icon(n.dataset.icon, { size: 22 }); });
  const s = BRAND.socials;
  const list = [
    ['tiktok', 'TikTok', s.tiktok, '@popsybubbletea'],
    ['instagram', 'Instagram', s.instagram, '@popsy.bubbletea'],
    ['snapchat', 'Snapchat', s.snapchat, 'popsybubbletea'],
    ['whatsapp', 'WhatsApp', waLink('Hi Popsy! 🧋'), 'Chat with us'],
  ];
  $$('[data-socials]').forEach((n) => {
    n.innerHTML = list.map(([k, name, url, handle]) => `<a class="social social--${k}" href="${esc(url)}" target="_blank" rel="noopener" style="--brand:${BRAND_COLORS[k]}" aria-label="${name} ${handle}">${icon(k, { size: 20 })}<span>${name}</span></a>`).join('');
  });
  const call = $('#cCall');
  if (call) { call.href = `tel:${BRAND.phoneDisplay.replace(/\s/g, '')}`; $('#cCallNum').textContent = BRAND.phoneDisplay; }
  const { lat, lng } = BRAND.coords;
  const dir = $('#directionsBtn');
  if (dir) dir.href = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const map = $('#mapFrame');
  if (map) {
    // load the map only when it's about to be seen
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      map.src = `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`;
      io.disconnect();
    }, { rootMargin: '400px' });
    io.observe(map);
  }
}

// ── full-screen menu
function initMenu() {
  const btn = $('#burger');
  const menu = $('#mobileMenu');
  if (!btn || !menu) return;
  let open = false;
  const set = (v) => {
    open = v;
    btn.setAttribute('aria-expanded', String(v));
    btn.setAttribute('aria-label', v ? 'Close menu' : 'Open menu');
    document.body.classList.toggle('menu-open', v);
    if (v) {
      menu.hidden = false;
      window.__lenis?.stop();
      gsap.fromTo(menu, { clipPath: 'circle(0% at 100% 0%)' }, { clipPath: 'circle(150% at 100% 0%)', duration: 0.7, ease: 'expo.inOut' });
      gsap.from('.mmenu__links a', { yPercent: 120, opacity: 0, stagger: 0.05, duration: 0.8, ease: 'expo.out', delay: 0.2 });
      gsap.from('.mmenu__side > *', { y: 20, opacity: 0, stagger: 0.06, duration: 0.6, delay: 0.4 });
    } else {
      window.__lenis?.start();
      gsap.to(menu, { clipPath: 'circle(0% at 100% 0%)', duration: 0.5, ease: 'expo.inOut', onComplete: () => { menu.hidden = true; } });
    }
  };
  btn.addEventListener('click', () => set(!open));
  menu.addEventListener('click', (e) => { if (e.target.closest('a, [data-track]')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) set(false); });
}

// ── reviews from customers
function stars(n) { return '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n)); }
async function loadReviews() {
  try {
    const { summary, reviews } = await api('/api/feedback');
    if (summary.count) {
      $('#ratingAvg').textContent = summary.average.toFixed(1);
      $('#ratingStars').textContent = stars(summary.average);
      $('#ratingCount').textContent = `${summary.count} review${summary.count > 1 ? 's' : ''} from customers`;
    } else {
      $('#ratingAvg').textContent = 'New';
      $('#ratingStars').textContent = '';
      $('#ratingCount').textContent = 'Had a Popsy? Be the first to rate it.';
    }
    $('#reviewList').innerHTML = reviews.map((r) => `<figure class="rcard">
      <div class="rcard__stars" aria-label="${r.rating} out of 5">${stars(r.rating)}</div>
      <blockquote>${esc(r.message)}</blockquote>
      <figcaption><b>${esc(r.name)}</b>${r.flavour ? ` · ${esc(r.flavour)}` : ''}</figcaption>
      ${r.reply ? `<p class="rcard__reply"><b>Popsy:</b> ${esc(r.reply)}</p>` : ''}
    </figure>`).join('');
  } catch {
    $('#ratingAvg').textContent = 'New';
    $('#ratingStars').textContent = '';
    $('#ratingCount').textContent = 'Had a Popsy? Be the first to rate it.';
  }
}

// ── feedback modal (review / complaint / suggestion)
function initFeedback() {
  const sheet = overlay($('#feedbackSheet'));
  const form = $('#feedbackForm');
  const ts = turnstile($('#tsFeedback'));
  $('#fbFlavour').innerHTML = '<option value="">Pick a flavour…</option>' + MENU.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  const titles = { review: 'Write a review', complaint: 'Report a problem', suggestion: 'Make a suggestion' };
  const placeholders = { review: 'How was it? Pearls, sweetness, the rider…', complaint: 'Tell us what went wrong and we’ll make it right.', suggestion: 'A flavour you want, a place we should deliver to…' };
  const sync = () => {
    const type = form.elements.type.value;
    $('#fbTitle').textContent = titles[type];
    form.elements.message.placeholder = placeholders[type];
    $$('[data-for]', form).forEach((n) => { n.hidden = !n.dataset.for.split(' ').includes(type); });
  };
  form.addEventListener('change', sync);
  $$('[data-feedback]').forEach((b) => b.addEventListener('click', () => {
    form.reset();
    form.elements.type.value = b.dataset.feedback;
    $('#fbError').textContent = '';
    sync();
    sheet.open();
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const contact = f.phone.value.trim();
    const body = {
      type: f.type.value, rating: f.rating.value, flavour: f.flavour.value, orderRef: f.orderRef.value,
      message: f.message.value, name: f.name.value,
      phone: contact.includes('@') ? '' : contact, email: contact.includes('@') ? contact : '',
      turnstileToken: ts.token(),
    };
    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    try {
      await api('/api/feedback', { method: 'POST', body });
      sheet.close();
      toast(body.type === 'review' ? 'Thank you! Your review will show once it’s approved.' : 'Got it. Popsy will get back to you soon.');
    } catch (x) {
      $('#fbError').textContent = x.message;
    } finally { btn.disabled = false; ts.reset(); }
  });
}

// ── order tracking
const STEPS = [
  ['received', 'Order received'],
  ['preparing', 'Shaking it up'],
  ['out_for_delivery', 'On the way'],
  ['delivered', 'Delivered'],
];
const stepIndex = { pending_payment: -1, paid: 0, pay_on_delivery: 0, preparing: 1, out_for_delivery: 2, delivered: 3 };

let trackSheet;
export function openTrack(ref = '', phone = '') {
  const form = $('#trackForm');
  form.hidden = false;
  $('#trackResult').hidden = true;
  if (ref) form.elements.ref.value = ref;
  if (phone) form.elements.phone.value = phone;
  $('#trackError').textContent = '';
  trackSheet.open();
  if (ref && phone) form.requestSubmit();
}
function initTrack() {
  trackSheet = overlay($('#trackSheet'));
  $$('[data-track]').forEach((b) => b.addEventListener('click', () => openTrack()));
  $('#trackForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    $('#trackError').textContent = '';
    try {
      const { order: o } = await api(`/api/orders?action=track&ref=${encodeURIComponent(f.ref.value.trim())}&phone=${encodeURIComponent(f.phone.value)}`);
      const idx = stepIndex[o.status] ?? -1;
      const cancelled = o.status === 'cancelled' || o.status === 'failed';
      $('#trackResult').innerHTML = `
        <p class="track__ref">${esc(o.ref)} · ${cedi(o.total)}</p>
        <p class="track__items">${o.lines.map((l) => `${l.qty}× ${esc(l.name)} (${esc(l.sizeLabel)})`).join(', ')}</p>
        ${cancelled ? `<p class="track__bad">This order was ${o.status === 'failed' ? 'not completed (payment didn’t go through)' : 'cancelled'}. Message us on WhatsApp if that’s unexpected.</p>`
          : o.status === 'pending_payment' ? '<p class="track__bad">We’re still waiting for the payment to go through.</p>'
          : `<ol class="steps-track">${STEPS.map(([, label], i) => `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}"><i></i><span>${label}</span></li>`).join('')}</ol>`}
        <p class="track__meta">${o.zone ? `${esc(o.zone)} · ` : ''}${o.method === 'paystack' ? 'Paid online' : 'Pay on delivery'} · updated ${new Date(o.updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>
        <a class="btn btn--ghost btn--dark-ghost btn--block" href="${waLink(`Hi Popsy, checking on my order ${o.ref}`)}" target="_blank" rel="noopener">${icon('whatsapp', { size: 18 })} Ask about this order</a>`;
      e.target.hidden = true;
      $('#trackResult').hidden = false;
    } catch (x) { $('#trackError').textContent = x.message; }
  });
}

// highlight the header link for the section on screen
function initScrollSpy() {
  const links = $$('.nav__links a[href^="#"]');
  const map = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
  const seen = new Map();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0));
    let best = null; let max = 0;
    seen.forEach((r, id) => { if (r > max) { max = r; best = id; } });
    links.forEach((a) => a.classList.toggle('is-active', !!best && map.get(best) === a));
  }, { rootMargin: '-35% 0px -55% 0px', threshold: [0, 0.01, 0.5, 1] });
  map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
}

// keep the giant footer wordmark inside the viewport at any width
function fitFooterWord() {
  const box = $('.footer__word');
  const word = box?.firstElementChild;
  if (!word) return;
  const fit = () => {
    box.style.fontSize = '100px';
    const ratio = (box.clientWidth * 0.96) / word.scrollWidth;
    box.style.fontSize = `${Math.floor(100 * ratio)}px`;
  };
  fit();
  document.fonts?.ready.then(fit);
  window.addEventListener('resize', fit, { passive: true });
}

export function initSite() {
  initScrollSpy();
  fitFooterWord();
  renderStatus();
  setInterval(renderStatus, 60_000);
  renderHours();
  renderLinks();
  initMenu();
  initFeedback();
  initTrack();
  loadReviews();
  const about = $('#aboutVideo');
  if (about) {
    about.src = '/assets/video/akwaaba.mp4';
    new IntersectionObserver(([e]) => (e.isIntersecting ? about.play().catch(() => {}) : about.pause()), { threshold: 0.3 }).observe(about);
  }
}
