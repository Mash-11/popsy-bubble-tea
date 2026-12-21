// "Inside every can": the Blender layers of the can come apart on scroll, each part
// gets a label, then they slide back together.
//
// Built for smoothness: the layers are decoded before the scene is wired, nothing is
// measured while scrolling (label spots are worked out once per resize from the
// layout box), only transform and opacity animate, and the finished render dissolves
// into its layers while they start to move, so there is no hard swap.
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ANATOMY } from './anatomy-data.js';
import { canPhoto } from './config.js';

gsap.registerPlugin(ScrollTrigger);

// x, y: where each part travels to, as a share of the can's box. r: a slight turn on
// the way. at: when it leaves (0..1 of the explode), so the can opens top-down.
// Drawn bottom to top.
const PARTS = [
  { id: 'tea', no: '04', name: 'Milk tea + brown sugar', note: 'Shaken fresh, syrup down the walls', x: 0, y: 0.05, r: 0, at: 0.3 },
  { id: 'pearls', no: '05', name: 'Chewy boba', note: 'Slow-cooked tapioca pearls', x: 0, y: 0.28, r: 0, at: 0.45 },
  { id: 'shell', no: '02', name: 'Clear 500ml can', note: 'See every swirl before you sip', x: 0, y: -0.12, r: 0, at: 0.12 },
  { id: 'badge', no: '03', name: 'The Popsy print', note: 'Printed right on the can', x: -0.62, y: -0.02, r: -5, at: 0.2, side: 'top' },
  { id: 'lid', no: '01', name: 'Ring-pull lid', note: 'Sealed fresh, opens with a pop', x: 0, y: -0.3, r: -3, at: 0 },
];
const ORDER = ['lid', 'shell', 'badge', 'tea', 'pearls']; // label reading order

const src = (id) => `/assets/anatomy/${ANATOMY.set}/${id}.webp`;

function loadImg(url, cls) {
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  img.className = cls;
  img.src = url;
  return img;
}

export function initAnatomy() {
  const section = document.getElementById('inside');
  if (!section) return;
  const can = document.getElementById('anatomyCan');
  const list = document.getElementById('anatomyLabels');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the finished render first, so the section never looks empty
  const full = loadImg(canPhoto(ANATOMY.flavour, 'lg'), 'anatomy__full');
  can.appendChild(full);

  list.innerHTML = ORDER.map((id) => {
    const p = PARTS.find((x) => x.id === id);
    return `<li class="alabel" data-for="${id}" data-side="${p.side || 'right'}"><div class="alabel__box"><i class="alabel__line"></i><b>${p.no}</b><span><em>${p.name}</em><small>${p.note}</small></span></div></li>`;
  }).join('');
  const labels = [...list.children];

  if (reduced) { section.classList.add('is-static'); return; }

  // fetch and decode the layers well before the section arrives, then build the scene
  let started = false;
  const io = new IntersectionObserver((entries) => {
    if (started || !entries.some((e) => e.isIntersecting)) return;
    started = true;
    io.disconnect();
    const layers = {};
    PARTS.forEach((p) => {
      const img = loadImg(src(p.id), `anatomy__layer anatomy__layer--${p.id}`);
      can.insertBefore(img, full);
      layers[p.id] = img;
    });
    Promise.all(Object.values(layers).map((img) => img.decode().catch(() => {})))
      .then(() => build(layers));
  }, { rootMargin: '250% 0px' });
  io.observe(section);

  function build(layers) {
    const parts = PARTS.map((p) => layers[p.id]);
    const byLabel = Object.fromEntries(labels.map((li) => [li.dataset.for, li]));
    let geo = { scale: 0.66, xk: 1, yk: 1 };

    // where each label sits once the can is fully apart; pure layout maths, no rects
    function placeLabels() {
      const W = can.offsetWidth, H = can.offsetHeight;
      const L = can.offsetLeft, T = can.offsetTop;
      const cx = L + W / 2, cy = T + H / 2;
      const { scale, xk, yk } = geo;
      const at = (u, v, p) => [cx + (L + (u + p.x * xk) * W - cx) * scale, cy + (T + (v + p.y * yk) * H - cy) * scale];
      PARTS.forEach((p) => {
        const b = ANATOMY.bbox[p.id];
        const li = byLabel[p.id];
        const [x, y] = li.dataset.side === 'top' ? at((b[0] + b[2]) / 2, b[1], p) : at(b[2], (b[1] + b[3]) / 2, p);
        li.style.left = `${x}px`;
        li.style.top = `${y}px`;
      });
    }

    const mm = gsap.matchMedia();
    mm.add({ phone: '(max-width: 700px)', wide: '(min-width: 701px)' }, (ctx) => {
      const { phone } = ctx.conditions;
      geo = { scale: phone ? 0.72 : 0.66, xk: phone ? 0.7 : 1, yk: phone ? 0.8 : 1 };
      const lines = labels.map((li) => li.querySelector('.alabel__line'));
      const texts = labels.map((li) => li.querySelectorAll('b, em, small'));

      gsap.set(labels, { opacity: 1 });
      gsap.set(lines, { scaleX: 0, scaleY: 1 });
      labels.forEach((li, i) => {
        if (li.dataset.side === 'top') gsap.set(lines[i], { scaleX: 1, scaleY: 0, transformOrigin: '50% 100%' });
        else gsap.set(lines[i], { transformOrigin: '0% 50%' });
      });
      gsap.set(texts.flatMap((t) => [...t]), { opacity: 0, y: 8 });
      gsap.set(parts, { opacity: 1, force3D: true });

      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: section.querySelector('.anatomy__pin'),
          start: 'top top',
          end: phone ? '+=200%' : '+=240%',
          pin: true,
          scrub: 1,
          anticipatePin: 1,
          fastScrollEnd: true,
          invalidateOnRefresh: true,
          toggleClass: { targets: section, className: 'is-live' },
          onRefresh: placeLabels,
        },
      });

      // 0 → 0.40: open up. The can eases back while the parts drift out one by one.
      const OPEN = 0.04, SPAN = 0.34;
      tl.to(can, { scale: geo.scale, duration: SPAN, ease: 'power2.inOut' }, OPEN)
        .to(full, { opacity: 0, duration: 0.1, ease: 'power1.in' }, OPEN)
        .to('.anatomy__hint', { opacity: 0, duration: 0.06 }, OPEN);
      PARTS.forEach((p) => {
        tl.fromTo(layers[p.id], { xPercent: 0, yPercent: 0, rotation: 0 }, {
          xPercent: p.x * geo.xk * 100, yPercent: p.y * geo.yk * 100, rotation: p.r,
          duration: SPAN * (1 - p.at * 0.45), ease: 'expo.inOut',
        }, OPEN + p.at * SPAN * 0.45);
      });

      // 0.38 → 0.56: labels draw in, in reading order, once their part has landed
      labels.forEach((li, i) => {
        const t = 0.36 + i * 0.03;
        tl.to(lines[i], li.dataset.side === 'top' ? { scaleY: 1, duration: 0.06, ease: 'power2.out' } : { scaleX: 1, duration: 0.06, ease: 'power2.out' }, t)
          .to(texts[i], { opacity: 1, y: 0, duration: 0.06, stagger: 0.012, ease: 'power2.out' }, t + 0.03);
      });

      // hold, then 0.66 → 1: labels fold away and the can closes up again
      tl.to(texts.flatMap((t) => [...t]).reverse(), { opacity: 0, y: -6, duration: 0.05, stagger: 0.004, ease: 'power1.in' }, 0.66)
        .to(lines, { scaleX: 0, scaleY: 0, duration: 0.05, ease: 'power1.in' }, 0.7);
      [...PARTS].reverse().forEach((p, i) => {
        tl.to(layers[p.id], { xPercent: 0, yPercent: 0, rotation: 0, duration: 0.24, ease: 'expo.inOut' }, 0.72 + i * 0.012);
      });
      tl.to(can, { scale: 1, duration: 0.26, ease: 'power2.inOut' }, 0.72)
        .to(full, { opacity: 1, duration: 0.07, ease: 'power1.out' }, 0.92)
        .to({}, { duration: 0.01 }, 0.99);

      placeLabels();
      return () => { gsap.set([can, full, ...parts, ...labels, ...lines, ...texts.flatMap((t) => [...t])], { clearProps: 'all' }); };
    });
    ScrollTrigger.refresh();
  }
}
