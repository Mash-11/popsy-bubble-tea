import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { MENU, SIZES, DELIVERY_ZONES, BITES } from '../shared/store.js';
import { BRAND, REVIEWS, VIBES, AMBASSADOR, PRECIOUS_TIKTOKS, MOTION_MENU_VIDEO, MOTION_MENU_POSTER } from './content.js';
import { $, $$, cedi, esc, api } from './ui.js';
import { initCart, openSizePicker, setUser, addToCart, cartQty, changeQty } from './cart.js';
import { cupSVG, biteSVG, hydrateCans } from './art.js';
import { PHOTO_CANS } from './config.js';
import { initAnatomy } from './anatomy.js';
import { initTheme } from './theme.js';
import { initJingle } from './jingle.js';
import { initSite, openTrack } from './site.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch = window.matchMedia('(hover: none)').matches;

// ───────────────── content injection
// ── the shelf: four floating cans per page. All pages live side by side in one
// track and slide with a single GPU transform, so paging never rebuilds the DOM.
const PER_PAGE = 4;
const PAGES = Math.ceil(MENU.length / PER_PAGE);
let shelfPage = 0;

function drinkHTML(p, i) {
  return `<article class="drink" style="--c:${p.color};--a:${p.accent};--d:${(i % PER_PAGE) * -1.05}s" data-id="${p.id}">
    <button class="drink__hit" type="button" aria-label="Choose ${esc(p.name)}"></button>
    <div class="drink__stage" aria-hidden="true">
      <span class="drink__glow"></span>
      <span class="drink__pearl drink__pearl--a"></span><span class="drink__pearl drink__pearl--b"></span>
      <div class="drink__float"><div class="drink__can" data-can="${p.id}">${cupSVG(p)}</div></div>
    </div>
    <div class="drink__info">
      ${p.tag ? `<span class="drink__tag">${esc(p.tag)}</span>` : ''}
      <h3 class="drink__name">${esc(p.name)}</h3>
      <p class="drink__tagline">${esc(p.tagline)}</p>
      <div class="drink__row"><span class="drink__price">From ${cedi(SIZES.medium.price)}</span><span class="drink__add" aria-hidden="true">+</span></div>
    </div>
  </article>`;
}

const pageX = (i = shelfPage) => -($('#shelfStage').children[i]?.offsetLeft || 0);

function updateShelfUI() {
  const from = shelfPage * PER_PAGE + 1;
  const to = Math.min(MENU.length, from + PER_PAGE - 1);
  $('#shelfCount').textContent = `${String(from).padStart(2, '0')}–${String(to).padStart(2, '0')} of ${MENU.length}`;
  $$('#shelfDots button').forEach((d, i) => { d.classList.toggle('is-on', i === shelfPage); d.setAttribute('aria-selected', String(i === shelfPage)); });
  $('#shelfMore').firstChild.textContent = shelfPage === PAGES - 1 ? 'Start again ' : 'More flavours ';
  $$('.shelf__page').forEach((pg, i) => { pg.inert = i !== shelfPage; pg.classList.toggle('is-on', i === shelfPage); });
}

function goShelf(next, { velocity = 0 } = {}) {
  shelfPage = (next + PAGES) % PAGES;
  updateShelfUI();
  gsap.to('#shelfStage', { x: pageX(), duration: Math.max(0.35, 0.6 - Math.abs(velocity) * 0.1), ease: 'power3.out', overwrite: true });
}

// drag: the track follows the finger 1:1, resists past the first/last page, then glides into place
function shelfDrag() {
  const vp = $('#shelfViewport');
  const track = $('#shelfStage');
  let x0 = 0, y0 = 0, dx = 0, start = 0, lastX = 0, lastT = 0, vel = 0, dragging = false, decided = false, moved = false;
  vp.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    x0 = lastX = e.clientX; y0 = e.clientY; dx = 0; vel = 0; lastT = performance.now();
    dragging = true; decided = false; moved = false;
    start = gsap.getProperty(track, 'x');
  });
  vp.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const mx = e.clientX - x0;
    const my = e.clientY - y0;
    if (!decided) {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      decided = true;
      if (Math.abs(my) > Math.abs(mx)) { dragging = false; return; } // vertical: page scrolls
      vp.setPointerCapture?.(e.pointerId);
      gsap.killTweensOf(track);
      vp.classList.add('is-dragging');
    }
    moved = true;
    const now = performance.now();
    vel = (e.clientX - lastX) / Math.max(1, now - lastT);
    lastX = e.clientX; lastT = now;
    dx = mx;
    let x = start + dx;
    const min = pageX(PAGES - 1);
    if (x > 0) x = x * 0.3; else if (x < min) x = min + (x - min) * 0.3; // edge resistance
    gsap.set(track, { x });
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    vp.classList.remove('is-dragging');
    if (!decided) return;
    const w = track.clientWidth;
    let next = shelfPage;
    if (dx < -w * 0.18 || vel < -0.45) next = Math.min(PAGES - 1, shelfPage + 1);
    else if (dx > w * 0.18 || vel > 0.45) next = Math.max(0, shelfPage - 1);
    goShelf(next, { velocity: vel });
  };
  vp.addEventListener('pointerup', end);
  vp.addEventListener('pointercancel', end);
  vp.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  window.addEventListener('resize', () => gsap.set(track, { x: pageX() }), { passive: true });
}

function biteHTML(b) {
  return `<article class="bite" style="--c:${b.color};--a:${b.accent}" data-bite-card="${b.id}">
      <div class="bite__art">${biteSVG(b)}</div>
      <div class="bite__info"><h4>${esc(b.name)}</h4><p>${esc(b.tagline)}</p><b class="bite__price">${cedi(b.price)}</b></div>
      <div class="step" data-step="${b.id}">
        <button type="button" class="step__btn step__minus" data-bite="${b.id}" data-d="-1" aria-label="One less ${esc(b.name)}">−</button>
        <span class="step__n" aria-live="polite">0</span>
        <button type="button" class="step__btn step__plus" data-bite="${b.id}" data-d="1" aria-label="Add ${esc(b.name)}">+</button>
      </div>
    </article>`;
}

function syncBites() {
  BITES.forEach((b) => {
    const n = cartQty(b.id);
    const step = $(`[data-step="${b.id}"]`);
    if (!step) return;
    const prev = Number(step.dataset.n || 0);
    step.dataset.n = n;
    step.classList.toggle('has-qty', n > 0);
    const el = step.querySelector('.step__n');
    el.textContent = n;
    if (n !== prev && n > 0) gsap.fromTo(el, { scale: 0.6 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
  });
}

function renderMenu() {
  const track = $('#shelfStage');
  track.innerHTML = [...Array(PAGES)].map((_, pg) => `<div class="shelf__page">${MENU.slice(pg * PER_PAGE, pg * PER_PAGE + PER_PAGE).map((p, i) => drinkHTML(p, pg * PER_PAGE + i)).join('')}</div>`).join('');
  $('#shelfDots').innerHTML = [...Array(PAGES)].map((_, i) => `<button type="button" role="tab" aria-label="Flavours ${i * PER_PAGE + 1} to ${Math.min(MENU.length, i * PER_PAGE + PER_PAGE)}"></button>`).join('');
  updateShelfUI();
  track.addEventListener('click', (e) => {
    const d = e.target.closest('.drink');
    if (d) openSizePicker(d.dataset.id);
  });
  $('#shelfMore').addEventListener('click', () => goShelf(shelfPage + 1));
  $('#shelfPrev').addEventListener('click', () => goShelf(shelfPage - 1));
  $('#shelfDots').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) goShelf($$('#shelfDots button').indexOf(b));
  });
  shelfDrag();
  // render the 3D cans (all pages, quietly in the background) once the menu is close
  new IntersectionObserver(([en], io) => { if (en.isIntersecting) { hydrateCans(track); io.disconnect(); } }, { rootMargin: '800px 0px' }).observe(track);

  $('#biteGrid').innerHTML = BITES.map(biteHTML).join('');
  $('#biteGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bite]');
    if (!b) return;
    const d = Number(b.dataset.d);
    if (d > 0) addToCart(b.dataset.bite, 'each', 1);
    else changeQty(b.dataset.bite, 'each', -1);
  });
  window.addEventListener('popsy:cart', syncBites);
  syncBites();
}

function renderZones() {
  $('#zoneList').innerHTML = DELIVERY_ZONES.map((z) => `<li><span>${esc(z.name)}</span><b>${z.fee ? cedi(z.fee) : 'Free'}</b></li>`).join('');
}

// Videos only load if the file exists, so empty slots fall back to a styled placeholder.
function attachVideo(video, src, { onReady, onMissing } = {}) {
  if (!src) { onMissing?.(); return; } // no clip yet: keep the photo/poster
  // iOS never preloads video data, so treat metadata or the first frame playing as "ready"
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  let done = false;
  const ready = () => { if (done) return; done = true; video.dataset.ready = '1'; onReady?.(); };
  ['loadedmetadata', 'loadeddata', 'playing'].forEach((ev) => video.addEventListener(ev, ready, { once: true }));
  video.addEventListener('error', () => onMissing?.(), { once: true });
  video.preload = 'metadata';
  video.src = src;
}

function autoplayWhenVisible(videos) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting && target.src) target.play().catch(() => {});
      else target.pause();
    });
  }, { threshold: 0.25 });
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
  if (reduced || isTouch || !window.matchMedia('(pointer: fine)').matches) {
    // native scrolling on phones and tablets; anchors glide natively
    document.documentElement.style.scrollBehavior = 'smooth';
    document.documentElement.style.scrollPaddingTop = '96px';
    return;
  }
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

  // shelf drops in
  gsap.from('.shelf__page.is-on .drink', { y: 60, opacity: 0, stagger: 0.07, duration: 0.8, ease: 'power3.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: '.shelf', start: 'top 80%', once: true } });
  gsap.from('.bite', { y: 50, opacity: 0, stagger: 0.06, duration: 0.8, ease: 'expo.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: '.bites', start: 'top 85%', once: true } });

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
  let pearls = null;
  if (PHOTO_CANS) {
    // photoreal can renders, with the live 3D pearls still floating over the type
    const { initPhotoCan } = await import('./hero-can.js');
    can = initPhotoCan($('#heroCan'));
    import('./can3d.js').then(({ initCan }) => { pearls = initCan(canvas, { color: MENU[0].color, hideCan: true }); })
      .catch(() => canvas.remove());
  } else {
    $('#heroCan')?.remove();
    try {
      const { initCan } = await import('./can3d.js');
      can = initCan(canvas, { color: MENU[0].color });
    } catch (e) {
      console.warn('3D disabled', e);
      canvas.remove();
    }
  }
  const flavour = (p) => (PHOTO_CANS ? can?.setFlavor(p) : can?.setFlavor(p.color));

  // cycle flavours in the hero
  let i = 0;
  const nameEl = $('#heroFlavorName');
  const cycle = () => {
    i = (i + 1) % MENU.length;
    const p = MENU[i];
    flavour(p);
    gsap.to(nameEl, { yPercent: -100, opacity: 0, duration: 0.3, onComplete: () => {
      nameEl.textContent = p.name;
      gsap.fromTo(nameEl, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4 });
    } });
  };
  const timer = setInterval(() => { if (!document.hidden && window.scrollY < window.innerHeight) cycle(); }, 2800);
  window.addEventListener('popsy:flavor', (e) => flavour(e.detail));

  if (can) {
    ScrollTrigger.create({ trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true, onUpdate: (s) => { can.setScroll(s.progress); pearls?.setScroll(s.progress); } });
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
initAnatomy();
initTheme();

Promise.all([loaderDone, heroReady]).then(([, { can }]) => {
  heroIntro(can);
  ScrollTrigger.refresh();
});

window.addEventListener('popsy:done', () => {
  if (reduced) return;
  gsap.fromTo('.done__burst', { scale: 0, rotate: -90 }, { scale: 1, rotate: 0, duration: 0.9, ease: 'elastic.out(1, 0.5)' });
});
