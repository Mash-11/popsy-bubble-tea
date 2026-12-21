import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { MENU, SIZES, DELIVERY_ZONES, PASTRIES, TOPPINGS } from '../shared/store.js';
import { BRAND, REVIEWS, VIBES, AMBASSADOR, PRECIOUS_TIKTOKS, MOTION_MENU_VIDEO, MOTION_MENU_POSTER } from './content.js';
import { $, $$, cedi, esc, api } from './ui.js';
import { initCart, openSizePicker, setUser } from './cart.js';
import { initJingle } from './jingle.js';
import { initSite, openTrack } from './site.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch = window.matchMedia('(hover: none)').matches;

// ───────────────── content injection
function cupSVG(p) {
  // a little Popsy can for the menu cards
  return `<svg viewBox="0 0 120 220" aria-hidden="true">
    <defs><linearGradient id="g-${p.id}" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".25"/></linearGradient></defs>
    <rect x="66" y="0" width="9" height="60" rx="4" fill="#fff" opacity=".9" transform="rotate(8 70 30)"/>
    <rect x="10" y="40" width="100" height="175" rx="14" fill="${p.accent}" opacity=".25"/>
    <rect x="13" y="60" width="94" height="152" rx="12" fill="${p.color}"/>
    <rect x="13" y="60" width="94" height="22" rx="10" fill="#fff6e8"/>
    ${[...Array(9)].map((_, i) => `<circle cx="${24 + (i % 5) * 18 + (i > 4 ? 9 : 0)}" cy="${i > 4 ? 186 : 200}" r="8" fill="#1a0d07"/>`).join('')}
    <circle cx="60" cy="130" r="27" fill="#fff" opacity=".95"/>
    <circle cx="60" cy="130" r="22" fill="none" stroke="#d58bc9" stroke-width="2" stroke-dasharray="20 9"/>
    <text x="60" y="126" text-anchor="middle" font-family="Arial" font-size="8" fill="#b77bc0">POPSY</text>
    <text x="60" y="136" text-anchor="middle" font-family="Arial" font-weight="700" font-size="9" fill="#f5a23d">BUBBLE</text>
    <text x="60" y="145" text-anchor="middle" font-family="Arial" font-size="8" fill="#45c1c6">TEA</text>
    <rect x="8" y="36" width="104" height="10" rx="5" fill="#dfe3e8"/>
    <rect x="10" y="40" width="100" height="175" rx="14" fill="url(#g-${p.id})"/>
  </svg>`;
}

// light card colours get dark text so names and prices stay readable
function isLight(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4;
}

function renderMenu() {
  $('#menuTrack').innerHTML = MENU.map((p, i) => `
    <article class="card ${isLight(p.color) ? 'card--light' : ''}" style="--c:${p.color};--a:${p.accent}" data-id="${p.id}" data-cursor="Add" tabindex="0" role="button" aria-label="Add ${esc(p.name)} to cart">
      <span class="card__num">${String(i + 1).padStart(2, '0')}</span>
      ${p.tag ? `<span class="card__tag">${esc(p.tag)}</span>` : ''}
      <div class="card__art"><div class="card__cup">${cupSVG(p)}</div></div>
      <div>
        <h3 class="card__name">${esc(p.name)}</h3>
        <p class="card__tagline">${esc(p.tagline)}</p>
        <div class="card__row"><span class="card__price">From ${cedi(SIZES.medium.price)}</span><span class="card__add" aria-hidden="true">+</span></div>
      </div>
    </article>`).join('');
  $('#menuTrack').addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (c) openSizePicker(c.dataset.id);
  });
  $('#menuTrack').addEventListener('keydown', (e) => {
    const c = e.target.closest('.card');
    if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openSizePicker(c.dataset.id); }
  });
  $('#pastryList').innerHTML = PASTRIES.map((x) => `<li>${esc(x)}</li>`).join('');
  $('#toppingList').innerHTML = TOPPINGS.map((x) => `<li>${esc(x)}</li>`).join('');
}

function renderZones() {
  $('#zoneList').innerHTML = DELIVERY_ZONES.map((z) => `<li><span>${esc(z.name)}</span><b>${z.fee ? cedi(z.fee) : 'Free'}</b></li>`).join('');
}

// Videos only load if the file exists, so empty slots fall back to a styled placeholder.
function attachVideo(video, src, { onReady, onMissing } = {}) {
  if (!src) { onMissing?.(); return; } // no clip yet: keep the photo/poster
  video.addEventListener('loadeddata', () => { video.dataset.ready = '1'; onReady?.(); }, { once: true });
  video.addEventListener('error', () => onMissing?.(), { once: true });
  video.src = src;
  video.preload = 'metadata';
}

function autoplayWhenVisible(videos) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting && target.dataset.ready) target.play().catch(() => {});
      else target.pause();
    });
  }, { threshold: 0.35 });
  videos.forEach((v) => io.observe(v));
}

// TikTok's own player: plays in place, sound on tap.
const tiktokPlayer = (id, title) => `<iframe src="https://www.tiktok.com/player/v1/${encodeURIComponent(id)}?controls=1&progress_bar=1&play_button=1&volume_control=1&fullscreen_button=1&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0" title="${esc(title)}" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`;

function renderPreciousReel() {
  const rail = $('#preciousRail');
  if (!rail) return;
  rail.innerHTML = PRECIOUS_TIKTOKS.map((t) => `<figure class="phone phone--tiktok">${tiktokPlayer(t.id, `Precious Cunningham: ${t.caption}`)}
      <a class="phone__open" href="https://www.tiktok.com/@precious.cunningham/video/${t.id}" target="_blank" rel="noopener">${esc(t.caption)} · ${esc(t.views)} views ↗</a></figure>`).join('');
}

function renderReviews() {
  const rail = $('#reviewsRail');
  rail.innerHTML = REVIEWS.map((r, i) => {
    const media = r.type === 'tiktok'
      ? `${tiktokPlayer(r.id, `TikTok review by ${r.creator}`)}
         <a class="phone__open" href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.handle)} ↗</a>`
      : `<a class="phone__ph" href="${esc(r.link || BRAND.socials.tiktok)}" target="_blank" rel="noopener"><span class="phone__play" aria-hidden="true"></span><b>${esc(r.caption)}</b><small>Watch on TikTok</small></a>
         <video muted loop playsinline data-review="${i}"></video>
         <button class="phone__sound" type="button" aria-label="Unmute" hidden>🔇</button>`;
    return `<figure class="phone ${r.type === 'tiktok' ? 'phone--tiktok' : ''}">${media}
      <figcaption class="phone__meta"><b>${esc(r.creator)} <span>${esc(r.handle)}</span></b><span>${esc(r.caption)}</span></figcaption>
    </figure>`;
  }).join('');

  const vids = $$('video[data-review]', rail);
  vids.forEach((v) => {
    const r = REVIEWS[v.dataset.review];
    const btn = v.parentElement.querySelector('.phone__sound');
    attachVideo(v, r.src, {
      onReady: () => { v.previousElementSibling?.remove(); btn.hidden = false; },
    });
    const toggle = () => {
      const unmute = v.muted;
      vids.forEach((o) => { o.muted = true; o.parentElement.querySelector('.phone__sound').textContent = '🔇'; });
      v.muted = !unmute;
      btn.textContent = v.muted ? '🔇' : '🔊';
      if (!v.muted) v.play().catch(() => {});
    };
    btn.addEventListener('click', toggle);
    v.addEventListener('click', toggle);
  });
  autoplayWhenVisible(vids);

  // drag to scroll on desktop
  let down = false, sx = 0, sl = 0;
  rail.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; down = true; sx = e.clientX; sl = rail.scrollLeft; rail.style.scrollSnapType = 'none'; });
  window.addEventListener('pointerup', () => { down = false; rail.style.scrollSnapType = ''; });
  rail.addEventListener('pointermove', (e) => { if (down) rail.scrollLeft = sl - (e.clientX - sx); });
}

function renderPrecious() {
  $('#preciousQuote').textContent = `“${AMBASSADOR.quote}”`;
  const fav = MENU.find((m) => m.id === AMBASSADOR.favourite);
  if (fav) {
    $('#preciousCta').textContent = `Order her pick: ${fav.name}`;
    $('#preciousCta').addEventListener('click', (e) => { e.preventDefault(); openSizePicker(fav.id); });
  }
  const credit = $('#preciousCredit');
  credit.textContent = AMBASSADOR.credit.name;
  credit.href = AMBASSADOR.credit.url;

  const slides = $('#preciousSlides');
  slides.innerHTML = AMBASSADOR.photos.map((src, i) => `<img src="${src}" alt="${esc(AMBASSADOR.name)} holding a Popsy can" loading="${i ? 'lazy' : 'eager'}" ${i === 0 ? 'class="is-on"' : ''}/>`).join('');
  const imgs = $$('img', slides);
  let idx = 0;
  setInterval(() => {
    if (document.hidden) return;
    const prev = imgs[idx];
    idx = (idx + 1) % imgs.length;
    const next = imgs[idx];
    gsap.fromTo(next, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 1.1, ease: 'power3.out', onStart: () => next.classList.add('is-on') });
    gsap.to(prev, { opacity: 0, duration: 1.1, onComplete: () => prev.classList.remove('is-on') });
  }, 3200);

  const v = $('#preciousVideo');
  attachVideo(v, AMBASSADOR.video, { onReady: () => { slides.remove(); } });
  autoplayWhenVisible([v]);
}

function renderVibes() {
  $('#vibesGrid').innerHTML = VIBES.map((v) => `
    <div class="vibe">
      ${v.poster ? `<img class="vibe__poster" src="${v.poster}" alt="" loading="lazy"/>` : '<div class="vibe__ph"></div>'}
      <video muted loop playsinline data-vibe="${esc(v.src)}"></video>
      <span class="vibe__label">${esc(v.label)}</span>
    </div>`).join('');
  const vids = $$('video[data-vibe]');
  vids.forEach((v) => attachVideo(v, v.dataset.vibe, { onReady: () => v.previousElementSibling?.remove() }));
  autoplayWhenVisible(vids);
}

function renderMotionMenu() {
  const v = $('#motionVideo');
  v.poster = MOTION_MENU_POSTER;
  attachVideo(v, MOTION_MENU_VIDEO, { onReady: () => { $('#motionFallback').remove(); $('#motionCredit').hidden = false; } });
  autoplayWhenVisible([v]);

  // Animated fallback: the real flavour list as a looping motion board.
  const list = $('#motionList');
  list.innerHTML = MENU.map((p) => `<button class="motion__item" type="button" data-id="${p.id}" style="--dot:${p.color}"><span>${esc(p.name)}</span><small>${cedi(SIZES.medium.price)} / ${cedi(SIZES.large.price)}</small><i></i></button>`).join('');
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) openSizePicker(b.dataset.id); });
  if (!reduced) {
    const items = $$('.motion__item', list);
    const tl = gsap.timeline({ repeat: -1, paused: true });
    tl.to(list, { yPercent: -50, duration: 18, ease: 'none' });
    gsap.set(items, { transformOrigin: 'left center' });
    items.forEach((it, i) => {
      gsap.to(it, { x: 10, repeat: -1, yoyo: true, duration: 1.4, delay: i * 0.12, ease: 'sine.inOut' });
    });
    ScrollTrigger.create({ trigger: '#motion', start: 'top bottom', end: 'bottom top', onToggle: (s) => (s.isActive ? tl.play() : tl.pause()) });
  }
}

function renderFooter() {
  $('#footLocation').innerHTML = `<a href="${BRAND.mapUrl}" target="_blank" rel="noopener">${esc(BRAND.location)}</a>`;
  $('#footHours').textContent = BRAND.hours;
  const wa = $('#footWhatsapp');
  wa.href = `https://wa.me/${BRAND.whatsapp}`;
  wa.textContent = `WhatsApp ${BRAND.whatsapp.replace(/^233(\d{2})(\d{3})(\d{4})$/, '0$1 $2 $3')}`;
  const ph = $('#footPhone');
  ph.href = `tel:${BRAND.phoneDisplay.replace(/\s/g, '')}`;
  ph.textContent = `Call ${BRAND.phoneDisplay}`;
  const em = $('#footEmail');
  if (BRAND.email) { em.href = `mailto:${BRAND.email}`; em.textContent = BRAND.email; } else em.parentElement.remove();
  $('#year').textContent = new Date().getFullYear();
}

// ───────────────── motion
function initLenis() {
  if (reduced) return;
  const lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
  window.__lenis = lenis;
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const target = $(id);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target, { offset: -60 });
  }));
}

function initNav() {
  const nav = $('#nav');
  let last = 0;
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate: (self) => {
      const y = self.scroll();
      nav.classList.toggle('is-scrolled', y > 40);
      nav.classList.toggle('is-hidden', y > 400 && y > last);
      last = y;
    },
  });
}

function initCursor() {
  if (isTouch) return;
  const c = $('#cursor');
  const label = $('#cursorLabel');
  const xTo = gsap.quickTo(c, 'x', { duration: 0.35, ease: 'power3' });
  const yTo = gsap.quickTo(c, 'y', { duration: 0.35, ease: 'power3' });
  window.addEventListener('pointermove', (e) => { xTo(e.clientX); yTo(e.clientY); });
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-cursor]');
    c.classList.toggle('is-big', !!t);
    label.textContent = t ? t.dataset.cursor : '';
  });
}

function initMagnetic() {
  if (isTouch || reduced) return;
  $$('.magnetic').forEach((el) => {
    const xTo = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - r.left - r.width / 2) * 0.35);
      yTo((e.clientY - r.top - r.height / 2) * 0.35);
    });
    el.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
  });
}

function initReveals() {
  if (reduced) return;
  $$('[data-split]').forEach((el) => {
    if (el.closest('.hero')) return;
    SplitText.create(el, {
      type: 'lines,words,chars', linesClass: 'split-line', wordsClass: 'split-word', autoSplit: true,
      onSplit: (self) => gsap.from(self.chars, {
        yPercent: 110, rotate: 8, duration: 0.9, ease: 'expo.out', stagger: 0.025,
        scrollTrigger: { trigger: el, start: 'top 85%' },
      }),
    });
  });
  $$('[data-reveal]').forEach((el) => {
    if (el.closest('.hero')) return;
    gsap.from(el, { y: 50, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  // statement: words light up as you scroll
  const st = $('[data-words]');
  const split = SplitText.create(st, { type: 'words', wordsClass: 'word' });
  gsap.to(split.words, { opacity: 1, stagger: 0.1, ease: 'none', scrollTrigger: { trigger: st, start: 'top 75%', end: 'bottom 45%', scrub: true } });

  $$('[data-count]').forEach((el) => {
    const n = { v: 0 };
    gsap.to(n, { v: Number(el.dataset.count), duration: 1.8, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 90%' }, onUpdate: () => { el.textContent = Math.round(n.v); } });
  });

  // marquee speeds up with scroll velocity
  const track = $('#marquee');
  track.innerHTML += track.innerHTML;
  const loop = gsap.to(track, { xPercent: -50, duration: 22, ease: 'none', repeat: -1 });
  ScrollTrigger.create({
    onUpdate: (self) => {
      const v = Math.min(4, 1 + Math.abs(self.getVelocity()) / 600);
      gsap.to(loop, { timeScale: self.direction * v, duration: 0.3, overwrite: true });
    },
  });

  // menu: pinned horizontal scroll on desktop
  const mm = gsap.matchMedia();
  mm.add('(min-width: 761px)', () => {
    const track = $('#menuTrack');
    const dist = () => track.scrollWidth - window.innerWidth;
    gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: { trigger: '.menu__viewport', start: 'center center', end: () => `+=${dist()}`, pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1 },
    });
  });
  gsap.from('.card', { y: 80, opacity: 0, stagger: 0.05, duration: 0.9, ease: 'expo.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: '.menu', start: 'top 75%', once: true } });

  // phones fan in
  gsap.from('.phone', { y: 160, rotate: (i) => (i % 2 ? 6 : -6), opacity: 0, stagger: 0.08, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '#reviews', start: 'top 70%' } });

  // vibes parallax
  $$('.vibe').forEach((v, i) => gsap.to(v, { yPercent: i % 2 ? -12 : 8, ease: 'none', scrollTrigger: { trigger: '.vibes', start: 'top bottom', end: 'bottom top', scrub: true } }));

  // precious phone tilt
  gsap.fromTo('.precious__phone', { rotate: -10, y: 80 }, { rotate: 3, y: -40, ease: 'none', scrollTrigger: { trigger: '.precious', start: 'top bottom', end: 'bottom top', scrub: true } });

  // giant footer word
  gsap.from('.footer__word', { yPercent: 60, scale: 0.8, ease: 'none', scrollTrigger: { trigger: '.footer__word', start: 'top bottom', end: 'bottom bottom', scrub: true } });
}

async function initHero() {
  const canvas = $('#cupCanvas');
  let can = null;
  try {
    const { initCan } = await import('./can3d.js');
    can = initCan(canvas, { color: MENU[0].color });
  } catch (e) {
    console.warn('3D disabled', e);
    canvas.remove();
  }

  // cycle flavours in the hero
  let i = 0;
  const nameEl = $('#heroFlavorName');
  const cycle = () => {
    i = (i + 1) % MENU.length;
    const p = MENU[i];
    can?.setFlavor(p.color);
    gsap.to(nameEl, { yPercent: -100, opacity: 0, duration: 0.3, onComplete: () => {
      nameEl.textContent = p.name;
      gsap.fromTo(nameEl, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4 });
    } });
  };
  const timer = setInterval(() => { if (!document.hidden && window.scrollY < window.innerHeight) cycle(); }, 2800);
  window.addEventListener('popsy:flavor', (e) => can?.setFlavor(e.detail.color));

  if (can) {
    ScrollTrigger.create({ trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true, onUpdate: (s) => can.setScroll(s.progress) });
  }
  return { can, timer };
}

function heroIntro(can) {
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  if (reduced) { if (can) can.state.intro = 1; return tl; }
  const lines = $$('.hero__line');
  lines.forEach((l) => SplitText.create(l, { type: 'chars', charsClass: 'hchar' }));
  tl.from('.hchar', { yPercent: 120, rotate: 12, opacity: 0, duration: 1.2, stagger: 0.04 })
    .to(can ? can.state : { intro: 0 }, { intro: 1, duration: 1.8, ease: 'elastic.out(1, 0.6)' }, 0.2)
    .from('.hero [data-reveal]', { y: 40, opacity: 0, duration: 1, stagger: 0.1 }, 0.6)
    .from('.hero__flavor, .hero__scroll', { opacity: 0, duration: 1 }, 1);
  // hero type drifts apart on scroll
  gsap.to('.hero__line:nth-child(1)', { xPercent: -15, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.hero__line:nth-child(2)', { xPercent: 12, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.hero__line:nth-child(3)', { xPercent: -8, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  return tl;
}

function runLoader() {
  return new Promise((resolve) => {
    const count = $('#loaderCount');
    const fill = $('#loaderFill');
    const p = { v: 0 };
    const done = () => {
      gsap.to('#loader', {
        clipPath: 'circle(0% at 50% 50%)', duration: 0.9, ease: 'expo.inOut',
        onComplete: () => { $('#loader').remove(); document.body.classList.remove('is-loading'); },
      });
      resolve();
    };
    if (reduced) { done(); return; }
    gsap.set('#loader', { clipPath: 'circle(150% at 50% 50%)' });
    gsap.from('.loader__pearl', { y: -140, stagger: 0.15, duration: 0.8, ease: 'bounce.out' });
    const fontsReady = document.fonts?.ready || Promise.resolve();
    gsap.to(p, {
      v: 100, duration: 1.6, ease: 'power2.inOut',
      onUpdate: () => { count.textContent = Math.round(p.v); fill.style.height = `${p.v}%`; },
      onComplete: () => fontsReady.then(done),
    });
  });
}

async function initAuthNav() {
  try {
    const { user } = await api('/api/auth?action=me');
    if (!user) return;
    setUser(user);
    const link = $('#accountLink');
    if (user.avatar) link.innerHTML = `<img src="${esc(user.avatar)}" alt="Your profile"/>`;
    link.setAttribute('aria-label', `Your account (${user.name || user.email})`);
  } catch { /* logged out or API not running */ }
}

// ───────────────── boot
renderMenu();
renderZones();
renderReviews();
renderPreciousReel();
renderPrecious();
renderVibes();
renderMotionMenu();
renderFooter();
initCart();
initSite();
initJingle($('#jingleBtn'));
initAuthNav();

const loaderDone = runLoader();
const heroReady = initHero();
initLenis();
initNav();
initCursor();
initMagnetic();
initReveals();

Promise.all([loaderDone, heroReady]).then(([, { can }]) => {
  heroIntro(can);
  ScrollTrigger.refresh();
});

window.addEventListener('popsy:done', () => {
  if (reduced) return;
  gsap.fromTo('.done__burst', { scale: 0, rotate: -90 }, { scale: 1, rotate: 0, duration: 0.9, ease: 'elastic.out(1, 0.5)' });
});
