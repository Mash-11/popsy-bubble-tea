// Cart, size picker, checkout, Paystack and WhatsApp ordering.
import { MENU, SIZES, DELIVERY_ZONES, PAYSTACK_FEE_RATE, priceOrder } from '../shared/store.js';
import { BRAND } from './content.js';
import { $, $$, cedi, esc, toast, overlay, api, turnstile } from './ui.js';

const KEY = 'popsy-cart-v1';
let cart = load();
let me = null; // logged-in user, if any
let promo = null; // promo the server confirmed { code, type, value, maxDiscount, minSubtotal }

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY)) || [];
    return raw.filter((l) => MENU.some((m) => m.id === l.id) && SIZES[l.size]);
  } catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(cart)); }

export function addToCart(id, size, qty = 1) {
  const line = cart.find((l) => l.id === id && l.size === size);
  if (line) line.qty = Math.min(20, line.qty + qty);
  else cart.push({ id, size, qty });
  save();
  render();
  const count = $('#cartCount');
  count.classList.remove('bump');
  void count.offsetWidth;
  count.classList.add('bump');
  const p = MENU.find((m) => m.id === id);
  toast(`${p.name} (${SIZES[size].label}) added`);
}

// ─── size picker
let picking = null;
let pickQty = 1;
const sizeSheet = overlay($('#sizeSheet'));

export function openSizePicker(id) {
  picking = MENU.find((m) => m.id === id);
  if (!picking) return;
  pickQty = 1;
  const el = $('#sizeSheet');
  el.style.setProperty('--flavor', picking.color);
  $('#sizeTitle').textContent = picking.name;
  $('#sizeTagline').textContent = picking.tagline;
  $('#sizeQty').textContent = pickQty;
  el.querySelector('input[value="large"]').checked = true;
  updatePickTotal();
  sizeSheet.open();
  window.dispatchEvent(new CustomEvent('popsy:flavor', { detail: picking }));
}
function updatePickTotal() {
  const size = $('#sizeSheet input[name="size"]:checked').value;
  $('#sizeTotal').textContent = cedi(SIZES[size].price * pickQty);
}

// ─── drawer
const drawerEl = $('#drawer');
const drawer = overlay(drawerEl, { onClose: () => showStep('cart') });
const form = $('#checkoutForm');
const ts = turnstile($('#tsCheckout'));
let step = 'cart';

function showStep(s) {
  step = s;
  $('#cartView').hidden = s !== 'cart';
  form.hidden = s !== 'checkout';
  $('#backToCart').hidden = s !== 'checkout';
  $('#drawerTitle').textContent = s === 'cart' ? 'Your cart' : 'Delivery details';
  render();
}

function currentMethod() { return form.elements.method.value || 'paystack'; }

function render() {
  const count = cart.reduce((s, l) => s + l.qty, 0);
  $('#cartCount').textContent = count;

  $('#cartLines').innerHTML = cart.map((l, i) => {
    const p = MENU.find((m) => m.id === l.id);
    const size = SIZES[l.size];
    return `<li class="cart__line" style="--c:${p.color}">
      <span class="cart__dot"></span>
      <div><b>${esc(p.name)}</b><small>${size.label} · ${cedi(size.price)}</small></div>
      <div class="cart__ctrl">
        <button type="button" data-line="${i}" data-d="-1" aria-label="Remove one">−</button>
        <span>${l.qty}</span>
        <button type="button" data-line="${i}" data-d="1" aria-label="Add one">+</button>
      </div>
    </li>`;
  }).join('');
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
    $('#promoMsg').textContent = `Add GH₵${promo.minSubtotal - sub} more in drinks to use ${promo.code}.`;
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
  if (step === 'cart') btn.textContent = 'Checkout';
  else btn.textContent = method === 'paystack' ? `Pay ${cedi(total)}` : 'Send order on WhatsApp';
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
  };
  const errors = [];
  $$('.is-invalid', form).forEach((el) => el.classList.remove('is-invalid'));
  if (data.name.length < 2) errors.push(['name', 'Add your name.']);
  if (!/^\+?[0-9\s-]{9,15}$/.test(data.phone)) errors.push(['phone', 'Add a phone number the rider can call.']);
  if (!data.zone) errors.push(['zone', 'Pick your delivery location.']);
  if (data.zone !== 'pickup' && data.address.length < 3) errors.push(['address', 'Tell the rider where exactly to come.']);
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push(['email', 'That email looks off.']);
  if (data.method === 'paystack' && !data.email) errors.push(['email', 'Paystack needs an email for your receipt.']);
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
  const sub = priceOrder({ items: cart, zoneId: 'pickup', method: 'delivery' }).subtotal;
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
      body: { items: cart, customer: data, zoneId: data.zone, method: data.method, promoCode: promo?.code, turnstileToken: ts.token() },
    });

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

export function openCart() { showStep('cart'); drawer.open(); }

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
      form.elements.name.focus({ preventScroll: true });
    } else submit();
  });
  $('#backToCart').addEventListener('click', () => showStep('cart'));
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
    addToCart(picking.id, size, pickQty);
    sizeSheet.close();
  });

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
