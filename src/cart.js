// Cart, size picker, checkout, Paystack and WhatsApp ordering.
import gsap from 'gsap';
import { MENU, BITES, SIZES, TOPPINGS, MAX_TOPPINGS, DELIVERY_ZONES, PAYSTACK_FEE_RATE, priceOrder, momoNetwork, MOMO_NAMES } from '../shared/store.js';
import { BRAND } from './content.js';
import { $, $$, cedi, esc, toast, overlay, api, turnstile } from './ui.js';
import { thumb, canImage, cupSVG, hydrateCans } from './art.js';

const KEY = 'popsy-cart-v1';
let cart = load();
let me = null; // logged-in user, if any
let promo = null; // promo the server confirmed { code, type, value, maxDiscount, minSubtotal }

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY)) || [];
    return raw.filter((l) => (MENU.some((m) => m.id === l.id) && SIZES[l.size]) || (BITES.some((b) => b.id === l.id) && l.size === 'each'))
      .map((l) => ({ ...l, toppings: (l.toppings || []).filter((t) => TOPPINGS.some((x) => x.id === t)) }));
  } catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(cart)); }

export const cartQty = (id) => cart.filter((l) => l.id === id).reduce((n, l) => n + l.qty, 0);
export function changeQty(id, size, d) {
  const i = cart.findIndex((l) => l.id === id && l.size === size);
  if (i < 0) return;
  cart[i].qty += d;
  if (cart[i].qty <= 0) cart.splice(i, 1);
  save();
  render();
}
const sameTops = (a = [], b = []) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const itemOf = (id) => MENU.find((m) => m.id === id) || BITES.find((b) => b.id === id);
const lineLabel = (l) => {
  if (l.size === 'each') return 'Bite';
  const tops = (l.toppings || []).map((t) => TOPPINGS.find((x) => x.id === t)?.name).filter(Boolean);
  return SIZES[l.size].label + (tops.length ? ` · ${tops.join(', ')}` : '');
};
const unitPrice = (l) => {
  if (l.size === 'each') return BITES.find((b) => b.id === l.id)?.price || 0;
  return SIZES[l.size].price + (l.toppings || []).reduce((s, t) => s + (TOPPINGS.find((x) => x.id === t)?.price || 0), 0);
};

export function addToCart(id, size, qty = 1, toppings = []) {
  const line = cart.find((l) => l.id === id && l.size === size && sameTops(l.toppings, toppings));
  if (line) line.qty = Math.min(20, line.qty + qty);
  else cart.push({ id, size, qty, toppings: [...toppings] });
  save();
  render();
  const count = $('#cartCount');
  count.classList.remove('bump');
  void count.offsetWidth;
  count.classList.add('bump');
  island({ id, size, qty, toppings });
}

// ─── "added" pill: grows out of the top of the screen, sized to its content
let islandTimer;
function island(l) {
  const el = $('#island');
  const p = itemOf(l.id);
  el.innerHTML = `${thumb(l.id)}<span class="island__txt"><b>${l.qty > 1 ? `${l.qty}× ` : ''}${esc(p.name)} added</b><small>${esc(lineLabel(l))} · ${cedi(unitPrice(l) * l.qty)}</small></span><button type="button" class="island__btn">View cart</button>`;
  el.querySelector('.island__btn').onclick = () => { hideIsland(); openCart(); };
  hydrateCans(el);
  clearTimeout(islandTimer);
  const wasHidden = el.hidden;
  el.hidden = false;
  gsap.killTweensOf(el);
  if (wasHidden) {
    gsap.fromTo(el, { y: -30, scaleX: 0.35, scaleY: 0.6, opacity: 0, borderRadius: 40 },
      { y: 0, scaleX: 1, scaleY: 1, opacity: 1, duration: 0.75, ease: 'elastic.out(1, 0.7)' });
    gsap.fromTo(el.children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, delay: 0.15, stagger: 0.05 });
  } else {
    gsap.fromTo(el, { scale: 0.94 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.5)' });
  }
  islandTimer = setTimeout(hideIsland, 3200);
}
function hideIsland() {
  const el = $('#island');
  if (el.hidden) return;
  gsap.to(el, { y: -20, scaleX: 0.4, scaleY: 0.6, opacity: 0, duration: 0.35, ease: 'power3.in', onComplete: () => { el.hidden = true; } });
}

// ─── drink sheet: size, toppings, quantity
let picking = null;
let pickQty = 1;
let pickTops = [];
const sizeSheet = overlay($('#sizeSheet'));

export function openSizePicker(id) {
  picking = MENU.find((m) => m.id === id);
  if (!picking) return;
  pickQty = 1;
  pickTops = [];
  const el = $('#sizeSheet');
  el.style.setProperty('--flavor', picking.color);
  el.style.setProperty('--flavor-2', picking.accent);
  $('#sizeTitle').textContent = picking.name;
  $('#sizeTagline').textContent = picking.tagline;
  $('#sizeQty').textContent = pickQty;
  const can = $('#sizeSwatch');
  can.innerHTML = cupSVG(picking);
  canImage(picking).then((src) => { if (src && picking && $('#sizeTitle').textContent === picking.name) can.innerHTML = `<img class="can-img" src="${src}" alt="">`; });
  el.querySelector('input[value="large"]').checked = true;
  $$('#topOptions input').forEach((i) => { i.checked = false; i.disabled = false; });
  updatePickTotal();
  sizeSheet.open();
  window.dispatchEvent(new CustomEvent('popsy:flavor', { detail: picking }));
}
function updatePickTotal() {
  const size = $('#sizeSheet input[name="size"]:checked').value;
  pickTops = $$('#topOptions input:checked').map((i) => i.value);
  const full = pickTops.length >= MAX_TOPPINGS;
  $$('#topOptions input').forEach((i) => { i.disabled = full && !i.checked; });
  $('#topNote').textContent = pickTops.length ? `${pickTops.length} of ${MAX_TOPPINGS}` : `Up to ${MAX_TOPPINGS}`;
  $('#sizeTotal').textContent = cedi(unitPrice({ size, toppings: pickTops }) * pickQty);
}

// ─── drawer
const drawerEl = $('#drawer');
const drawer = overlay(drawerEl, { onClose: () => { stopMomo(); showStep('cart'); } });
const form = $('#checkoutForm');
const ts = turnstile($('#tsCheckout'));
let step = 'cart';

function showStep(s) {
  step = s;
  $('#cartView').hidden = s !== 'cart';
  form.hidden = s !== 'checkout';
  $('#momoWait').hidden = s !== 'momo';
  $('.drawer__foot').hidden = s === 'momo';
  $('#drawerBack').hidden = s !== 'checkout';
  $('#drawerTitle').textContent = s === 'cart' ? 'Your cart' : s === 'momo' ? 'Approve payment' : 'Delivery details';
  render();
}

// card and MoMo both go through Paystack (and carry its fee); 'delivery' is pay on delivery
const payChoice = () => form.elements.method.value || 'momo';
function currentMethod() { return payChoice() === 'delivery' ? 'delivery' : 'paystack'; }

function renderMomo() {
  const on = step === 'checkout' && payChoice() === 'momo';
  $('#momoField').hidden = !on;
  if (!on) return;
  const input = form.elements.momoPhone;
  const net = momoNetwork(input.value || form.elements.phone.value);
  const digits = (input.value || '').replace(/\D/g, '');
  $$('#momoNets span').forEach((el) => el.classList.toggle('is-on', el.dataset.n === net));
  $('#momoNets').classList.toggle('has-net', !!net);
  const bad = !net && digits.length >= 10;
  $('#momoHint').textContent = net ? `${MOMO_NAMES[net]} will send the prompt to this number.`
    : bad ? 'That number is not on MTN, Telecel or AT.' : "We'll send a payment prompt to this number.";
  $('#momoHint').classList.toggle('is-bad', bad);
  if (!input.value && form.elements.phone.value) input.placeholder = form.elements.phone.value;
}

function render() {
  const count = cart.reduce((s, l) => s + l.qty, 0);
  window.dispatchEvent(new CustomEvent('popsy:cart'));
  $('#cartCount').textContent = count;

  $('#cartLines').innerHTML = cart.map((l, i) => {
    const p = itemOf(l.id);
    return `<li class="cart__line">
      ${thumb(l.id)}
      <div class="cart__info"><b>${esc(p.name)}</b><small>${esc(lineLabel(l))}</small><em>${cedi(unitPrice(l) * l.qty)}</em></div>
      <div class="cart__ctrl">
        <button type="button" data-line="${i}" data-d="-1" aria-label="${l.qty === 1 ? 'Remove' : 'Remove one'}">${l.qty === 1 ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>' : '−'}</button>
        <span>${l.qty}</span>
        <button type="button" data-line="${i}" data-d="1" aria-label="Add one">+</button>
      </div>
    </li>`;
  }).join('');
  $('#checkoutSummary').innerHTML = cart.length ? `<div class="summary__thumbs">${cart.slice(0, 5).map((l) => thumb(l.id)).join('')}${cart.length > 5 ? `<span class="summary__more">+${cart.length - 5}</span>` : ''}</div>
    <div class="summary__txt"><b>${cart.reduce((n, l) => n + l.qty, 0)} item${cart.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'}</b><small>${esc(cart.map((l) => itemOf(l.id).name).slice(0, 3).join(', '))}${cart.length > 3 ? '…' : ''}</small></div>
    <button type="button" class="summary__edit" data-edit-cart>Edit</button>` : '';
  hydrateCans($('#drawer'));
  $('#cartEmpty').hidden = cart.length > 0;

  // totals (same maths as the server)
  const zoneId = form.elements.zone.value;
  const showZone = step === 'checkout' && zoneId;
  const method = currentMethod();
  let sub = 0, del = 0, fee = 0, total = 0, disc = 0;
  if (cart.length) {
    try {
      const q = priceOrder({ items: cart, zoneId: showZone ? zoneId : 'pickup', method: step === 'checkout' ? method : 'delivery', promo: step === 'checkout' ? promo : null });
      sub = q.subtotal; del = showZone ? q.deliveryFee : 0; fee = q.processingFee; total = q.total; disc = q.discount;
    } catch { /* ignore */ }
  }
  $('.totals__promo').hidden = !disc;
  $('#tPromo').textContent = `−${cedi(disc)}`;
  if (promo) $('#tPromoLabel').textContent = `Promo ${promo.code}`;
  if (promo && step === 'checkout' && !disc && sub) {
    const drinks = priceOrder({ items: cart, zoneId: 'pickup', method: 'delivery' }).drinksSubtotal;
    $('#promoMsg').textContent = `Add ${cedi(promo.minSubtotal - drinks)} more in drinks to use ${promo.code}.`;
    $('#promoMsg').className = 'promo__msg is-bad';
  }
  $('#tSub').textContent = cedi(sub);
  $('#tDel').textContent = cedi(del);
  $('#tFee').textContent = cedi(fee);
  $('#tTotal').textContent = cedi(total);
  $('.totals__del').hidden = !showZone;
  $('.totals__fee').hidden = !(step === 'checkout' && method === 'paystack' && fee > 0);

  const btn = $('#checkoutBtn');
  btn.disabled = cart.length === 0;
  $('#clearCart').hidden = step !== 'cart' || cart.length === 0;
  renderMomo();
  if (step === 'cart') btn.textContent = 'Checkout';
  else btn.textContent = payChoice() === 'momo' ? `Pay ${cedi(total)} with MoMo` : method === 'paystack' ? `Pay ${cedi(total)} by card` : 'Send order on WhatsApp';
}

// ─── validation
function readForm() {
  const f = form.elements;
  const data = {
    name: f.name.value.trim(),
    phone: f.phone.value.trim(),
    email: f.email.value.trim(),
    zone: f.zone.value,
    address: f.address.value.trim(),
    notes: f.notes.value.trim(),
    method: currentMethod(),
    channel: payChoice() === 'momo' ? 'momo' : payChoice() === 'card' ? 'card' : undefined,
    momoPhone: (f.momoPhone.value || f.phone.value).trim(),
  };
  const errors = [];
  $$('.is-invalid', form).forEach((el) => el.classList.remove('is-invalid'));
  if (data.name.length < 2) errors.push(['name', 'Add your name.']);
  if (!/^\+?[0-9\s-]{9,15}$/.test(data.phone)) errors.push(['phone', 'Add a phone number the rider can call.']);
  if (!data.zone) errors.push(['zone', 'Pick your delivery location.']);
  if (data.zone !== 'pickup' && data.address.length < 3) errors.push(['address', 'Tell the rider where exactly to come.']);
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push(['email', 'That email looks off.']);
  if (data.method === 'paystack' && !data.email) errors.push(['email', 'Add an email for your payment receipt.']);
  if (data.channel === 'momo' && !momoNetwork(data.momoPhone)) errors.push([f.momoPhone.value ? 'momoPhone' : 'phone', 'Use an MTN, Telecel or AT mobile money number.']);
  errors.forEach(([n]) => f[n].classList.add('is-invalid'));
  return { data, error: errors[0]?.[1] };
}

// ─── WhatsApp message (used as a fallback if the API is unreachable)
function whatsappText(d, quote, ref) {
  const lines = quote.lines.map((l) => `• ${l.qty}× ${l.name} (${l.sizeLabel}) = ${cedi(l.lineTotal)}`).join('\n');
  return `Hi Popsy! New order${ref ? ` ${ref}` : ''} 🧋\n\n${lines}\n\nSubtotal: ${cedi(quote.subtotal)}${quote.discount ? `\nPromo ${quote.promoCode}: -${cedi(quote.discount)}` : ''}\nDelivery (${quote.zone.name}): ${cedi(quote.deliveryFee)}\nTotal: ${cedi(quote.total)}\nPayment: on delivery\n\nName: ${d.name}\nPhone: ${d.phone}\nLocation: ${d.address || quote.zone.name}${d.notes ? `\nNotes: ${d.notes}` : ''}`;
}

// ─── Paystack
let paystackLoading;
function loadPaystack() {
  paystackLoading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://js.paystack.co/v2/inline.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return paystackLoading;
}

async function verifyPayment(reference) {
  const res = await api(`/api/paystack?action=verify&reference=${encodeURIComponent(reference)}`);
  if (res.status === 'paid') {
    clearCart();
    showDone('Payment received!', 'Popsy has your order and is shaking it up now. The rider will call you when they are outside.', res.ref);
  } else {
    toast('Payment not confirmed yet. If you were charged, message us on WhatsApp.');
  }
}

function clearCart() { cart = []; promo = null; $('#promoInput').value = ''; $('#promoMsg').textContent = ''; save(); render(); }

async function applyPromo() {
  const input = $('#promoInput');
  const msg = $('#promoMsg');
  const code = input.value.trim().toUpperCase();
  if (!code) { promo = null; msg.textContent = ''; render(); return; }
  const sub = priceOrder({ items: cart, zoneId: 'pickup', method: 'delivery' }).drinksSubtotal;
  const btn = $('#promoBtn');
  btn.disabled = true;
  try {
    const res = await api(`/api/orders?action=promo&code=${encodeURIComponent(code)}&subtotal=${sub}&phone=${encodeURIComponent(form.elements.phone.value)}`);
    promo = res.promo;
    input.value = promo.code;
    const what = promo.type === 'percent' ? `${promo.value}% off your drinks${promo.maxDiscount ? ` (up to ${cedi(promo.maxDiscount)})` : ''}` : `${cedi(promo.value)} off your drinks`;
    msg.textContent = `✓ ${promo.code} applied: ${what}`;
    msg.className = 'promo__msg is-good';
  } catch (x) {
    promo = null;
    msg.textContent = x.message;
    msg.className = 'promo__msg is-bad';
  } finally { btn.disabled = false; render(); msg.scrollIntoView({ block: 'nearest' }); }
}

const doneSheet = overlay($('#doneSheet'));
let lastPhone = '';
function showDone(title, text, ref) {
  drawer.close();
  $('#doneTitle').textContent = title;
  $('#doneText').textContent = text;
  $('#doneRef').textContent = ref || '';
  $('.done__ref').hidden = !ref;
  $('#doneTrack').hidden = !ref;
  $('#doneTrack').onclick = () => { doneSheet.close(); import('./site.js').then((m) => m.openTrack(ref, lastPhone)); };
  doneSheet.open();
  window.dispatchEvent(new CustomEvent('popsy:done'));
}

async function submit() {
  const { data, error } = readForm();
  const errEl = $('#checkoutError');
  errEl.textContent = error || '';
  if (error) return;

  const btn = $('#checkoutBtn');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Placing order…';

  // Open the WhatsApp tab synchronously so pop-up blockers allow it.
  const waWin = data.method === 'delivery' ? window.open('', '_blank') : null;
  lastPhone = data.phone;

  try {
    const res = await api('/api/orders', {
      method: 'POST',
      body: { items: cart, customer: data, zoneId: data.zone, method: data.method, channel: data.channel, momoPhone: data.momoPhone, promoCode: promo?.code, turnstileToken: ts.token() },
    });

    if (res.momo) { startMomoWait(res); return; }

    if (data.method === 'delivery') {
      if (waWin) waWin.location.href = res.whatsappUrl; else window.open(res.whatsappUrl, '_blank');
      clearCart();
      showDone('Order sent!', 'Hit send in WhatsApp so Popsy gets your order. Pay the rider when your boba arrives.', res.ref);
      return;
    }

    // Paystack popup, falling back to the hosted checkout page.
    try {
      await loadPaystack();
      const popup = new window.PaystackPop();
      popup.resumeTransaction(res.paystack.accessCode, {
        onSuccess: (tx) => verifyPayment(tx.reference),
        onCancel: () => toast('Payment cancelled. Your cart is still here.'),
      });
    } catch {
      window.location.href = res.paystack.authorizationUrl;
    }
  } catch (err) {
    if (data.method === 'delivery' && (!err.status || err.status >= 500 || err.status === 404)) {
      // Backend not reachable (e.g. static preview): still let them order on WhatsApp.
      const quote = priceOrder({ items: cart, zoneId: data.zone, method: 'delivery', promo });
      const url = `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(whatsappText(data, quote))}`;
      if (waWin) waWin.location.href = url; else window.open(url, '_blank');
      clearCart();
      showDone('Order sent!', 'Hit send in WhatsApp so Popsy gets your order.', '');
      return;
    }
    waWin?.close();
    errEl.textContent = err.message || 'Something went wrong. Try again.';
  } finally {
    ts.reset();
    btn.disabled = cart.length === 0;
    btn.textContent = label;
    render();
  }
}

// ─── MoMo: wait on the phone prompt, poll Paystack until it is approved
let momoTimer = null;
let momoRef = '';
function stopMomo() { clearInterval(momoTimer); momoTimer = null; }
// wait | fail: drives the colour of the dial and which hints show
function setMomoState(state) {
  $('#momoWait').dataset.state = state;
  $('#momoSteps').hidden = state !== 'wait' || !$('#momoOtp').hidden;
  $('#momoTip').hidden = state !== 'wait';
}
function startMomoWait(res) {
  momoRef = res.ref;
  showStep('momo');
  const otp = res.momo.status === 'send_otp';
  $('#momoOtp').hidden = !otp;
  $('#momoTitle').textContent = otp ? 'Enter the code' : 'Check your phone';
  $('#momoText').textContent = otp
    ? `${res.momo.network} sent a code to ${res.momo.phone}. Enter it below to get your payment prompt.`
    : `Approve the ${res.momo.network || 'MoMo'} prompt with your PIN. Keep this screen open.`;
  $('#momoAmt').textContent = cedi(res.total);
  $('#momoTo').textContent = res.momo.phone || 'your phone';
  setMomoState('wait');
  const mtn = /mtn/i.test(res.momo.network || '');
  $('#momoTip').textContent = mtn ? 'No prompt? Dial *170#, choose My Wallet, then My Approvals.' : 'No prompt? Open your MoMo menu and look for pending approvals.';
  $('#momoDial').style.setProperty('--p', 1);
  if (!otp) pollMomo();
}
function pollMomo() {
  stopMomo();
  const until = Date.now() + 180_000; // networks give 3 minutes to approve
  const tick = async () => {
    const left = Math.max(0, Math.round((until - Date.now()) / 1000));
    $('#momoTimer').textContent = left ? `Waiting for approval · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '';
    $('#momoDial').style.setProperty('--p', left / 180);
    if (!left) {
      stopMomo();
      setMomoState('fail');
      $('#momoTitle').textContent = 'No approval yet';
      $('#momoText').textContent = 'The prompt timed out. If money left your wallet, message us on WhatsApp with your order number.';
      return;
    }
    if (left % 4) return;
    try {
      const r = await api(`/api/paystack?action=verify&reference=${encodeURIComponent(momoRef)}`);
      if (r.status === 'paid') {
        stopMomo();
        clearCart();
        showDone('Payment received!', 'Popsy has your order and is shaking it up now. The rider will call you when they are outside.', momoRef);
      } else if (r.status === 'failed') {
        stopMomo();
        setMomoState('fail');
        $('#momoTitle').textContent = 'Payment declined';
        $('#momoText').textContent = r.message || 'The network declined it. Check your balance and try again, or pay another way.';
        $('#momoTimer').textContent = '';
      }
    } catch { /* keep waiting */ }
  };
  tick();
  momoTimer = setInterval(tick, 1000);
}

export function openCart() { hideIsland(); showStep('cart'); drawer.open(); }

export function initCart() {
  // zones
  $('#zoneSelect').innerHTML = `<option value="">Choose your area…</option>` +
    DELIVERY_ZONES.map((z) => `<option value="${z.id}">${esc(z.name)} · ${z.fee ? cedi(z.fee) : 'Free'}</option>`).join('');

  $('#cartBtn').addEventListener('click', openCart);
  $('#cartLines').addEventListener('click', (e) => {
    const b = e.target.closest('[data-line]');
    if (!b) return;
    const i = Number(b.dataset.line);
    cart[i].qty += Number(b.dataset.d);
    if (cart[i].qty <= 0) cart.splice(i, 1);
    save();
    render();
  });

  $('#checkoutBtn').addEventListener('click', () => {
    if (step === 'cart') {
      showStep('checkout');
      prefill();
      form.scrollTop = 0;
      if (!window.matchMedia('(hover: none)').matches) form.elements.name.focus({ preventScroll: true });
    } else submit();
  });
  $('#drawerBack').addEventListener('click', () => showStep('cart'));
  $('#momoCancel').addEventListener('click', () => { stopMomo(); showStep('checkout'); });
  $('#momoOtp').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = e.currentTarget.querySelector('button');
    b.disabled = true;
    try {
      const r = await api('/api/paystack?action=otp', { method: 'POST', body: { reference: momoRef, otp: e.currentTarget.elements.otp.value } });
      $('#momoOtp').hidden = true;
      setMomoState('wait');
      $('#momoTitle').textContent = 'Check your phone';
      $('#momoText').textContent = r.message || 'Now approve the prompt on your phone with your PIN.';
      pollMomo();
    } catch (x) { toast(x.message); } finally { b.disabled = false; }
  });
  $('#clearCart').addEventListener('click', () => {
    const lines = $$('#cartLines .cart__line');
    gsap.to(lines, { x: 40, opacity: 0, duration: 0.25, stagger: 0.04, ease: 'power2.in', onComplete: () => { clearCart(); toast('Cart cleared'); } });
  });
  $('#promoBtn').addEventListener('click', applyPromo);
  $('#promoInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(); } });
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  // size sheet
  $('#sizeSheet').addEventListener('change', updatePickTotal);
  $('#sizeSheet').addEventListener('click', (e) => {
    const q = e.target.closest('[data-qty]');
    if (q) {
      pickQty = Math.max(1, Math.min(20, pickQty + Number(q.dataset.qty)));
      $('#sizeQty').textContent = pickQty;
      updatePickTotal();
    }
  });
  $('#sizeAdd').addEventListener('click', () => {
    const size = $('#sizeSheet input[name="size"]:checked').value;
    sizeSheet.close();
    addToCart(picking.id, size, pickQty, pickTops);
  });
  $('#topOptions').innerHTML = TOPPINGS.map((t) => `<label class="top"><input type="checkbox" value="${t.id}"><span>${esc(t.name)}</span><em>+${cedi(t.price)}</em></label>`).join('');
  $('#checkoutSummary').addEventListener('click', (e) => { if (e.target.closest('[data-edit-cart]')) showStep('cart'); });

  // fee note
  $('.totals__fee dt').textContent = `Paystack fee (${(PAYSTACK_FEE_RATE * 100).toFixed(2)}%)`;

  // returning from Paystack hosted checkout
  const params = new URLSearchParams(location.search);
  const ref = params.get('reference') || params.get('trxref');
  if (ref) {
    history.replaceState(null, '', location.pathname);
    verifyPayment(ref).catch(() => toast('Could not confirm payment. Message us on WhatsApp.'));
  }

  render();
}

export function setUser(user) { me = user; }

function prefill() {
  if (!me) return;
  const f = form.elements;
  if (!f.name.value && me.name) f.name.value = me.name;
  if (!f.email.value && me.email) f.email.value = me.email;
  if (!f.phone.value && me.phone) f.phone.value = me.phone;
  if (!f.address.value && me.address) f.address.value = me.address;
  if (!f.zone.value && me.zone) f.zone.value = me.zone;
  render();
}
