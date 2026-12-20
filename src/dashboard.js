import { $, $$, esc, cedi, toast, api } from './ui.js';

// popsy-dashboard: one page, five tabs. Everything here goes through /api/admin,
// which checks the admin session on every call.

const state = { tab: 'overview', days: 30, measure: 'revenue', fl: 'week', stats: null, orderFilter: '', statuses: [], seen: new Set(), firstLoad: true, fbType: '' };
const label = (s) => String(s).replace(/_/g, ' ');
const fmtDate = (d, o = { dateStyle: 'medium' }) => new Date(d).toLocaleString('en-GB', o);
const num = (n) => Number(n || 0).toLocaleString('en-GH');
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
const short = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));

function waLink(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `233${d.slice(1)}`;
  return `https://wa.me/${d}`;
}

// ───────── tooltip (shared by every chart)
const tip = $('#tip');
function showTip(html, x, y) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2))}px`;
  tip.style.top = `${Math.max(8, y - r.height - 12)}px`;
}
const hideTip = () => { tip.hidden = true; };
document.addEventListener('scroll', hideTip, { passive: true });

function bindTips(root) {
  root.querySelectorAll('[data-tip]').forEach((el) => {
    const on = () => { const r = el.getBoundingClientRect(); showTip(el.dataset.tip, r.left + r.width / 2, r.top); };
    el.addEventListener('pointerenter', on);
    el.addEventListener('focus', on);
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('blur', hideTip);
  });
}

// ───────── tabs
function setTab(tab) {
  state.tab = tab;
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $$('.tab').forEach((s) => { s.hidden = s.id !== `tab-${tab}`; });
  history.replaceState(null, '', `#${tab}`);
  hideTip();
  ({ overview: loadStats, orders: loadOrders, customers: loadUsers, feedback: loadFeedback, promos: loadPromos })[tab]();
}
$('.dnav__tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });

// ───────── OVERVIEW
async function loadStats() {
  try {
    state.stats = await api(`/api/admin?action=stats&days=${state.days}`);
    renderStats();
  } catch (x) { toast(x.message); }
}

function delta(now, prev) {
  const d = pct(now, prev);
  if (d === null) return '<span class="delta">new</span>';
  const cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
  return `<span class="delta delta--${cls}">${d > 0 ? '▲' : d < 0 ? '▼' : '•'} ${Math.abs(d)}%</span>`;
}

function renderStats() {
  const s = state.stats;
  const k = s.kpis;
  const rangeTxt = state.days === 1 ? 'today' : `last ${state.days} days`;
  $('#live').innerHTML = [
    ['paid', 'Paid, to prepare'], ['pay_on_delivery', 'Pay on delivery'], ['preparing', 'Preparing'], ['out_for_delivery', 'With the rider'],
  ].map(([key, l]) => `<button type="button" class="live__item ${s.live[key] ? 'is-hot' : ''}" data-go-status="${key}"><b>${s.live[key] || 0}</b><span>${l}</span></button>`).join('');

  const tiles = [
    ['Revenue', cedi(k.revenue), delta(k.revenue, k.prevRevenue), `vs previous ${state.days === 1 ? 'day' : `${state.days} days`}`],
    ['Orders', num(k.orders), delta(k.orders, k.prevOrders), `${num(k.cups)} cups sold`],
    ['Average order', cedi(Math.round(k.aov || 0)), '', `${cedi(k.deliveryFees)} in delivery fees`],
    ['Customers', num(k.customers), '', `${num(k.repeatCustomers)} came back more than once`],
    ['Signups', num(k.usersNew), '', `${num(k.usersTotal)} accounts in total`],
    ['Rating', k.reviews ? `${k.rating.toFixed(1)}★` : '—', '', `${num(k.reviews)} approved review${k.reviews === 1 ? '' : 's'}`],
    ['Open issues', num(k.openIssues), '', 'complaints and reports to handle', k.openIssues ? 'feedback' : ''],
  ];
  $('#kpis').innerHTML = tiles.map(([t, v, d, sub, go]) => `<div class="kpi ${go ? 'kpi--alert' : ''}" ${go ? `data-go="${go}" role="button" tabindex="0"` : ''}><span class="kpi__t">${t}</span><b class="kpi__v">${v}</b>${d}<small>${sub}</small></div>`).join('');
  $('#kpis').setAttribute('aria-label', `Key numbers, ${rangeTxt}`);

  renderDaily();
  renderFlavours();
  renderHBars($('#zones'), s.zones.slice(0, 8), (z) => z.orders, (z) => `${num(z.orders)} orders · ${cedi(z.revenue)}`, 'No delivery orders yet.');
  renderHours();
  renderSplits();
}

function renderDaily() {
  const s = state.stats;
  const m = state.measure;
  const series = s.series;
  const el = $('#chartDaily');
  if (!series.length) { el.innerHTML = '<p class="empty">No orders in this range yet.</p>'; return; }
  const max = Math.max(1, ...series.map((d) => d[m]));
  const fmt = m === 'revenue' ? cedi : num;
  const total = series.reduce((a, d) => a + d[m], 0);
  const ticks = [max, max / 2].map((v) => `<span style="bottom:${(v / max) * 100}%">${m === 'revenue' ? `GH₵${short(v)}` : short(v)}</span>`).join('');
  const every = Math.ceil(series.length / 8);
  el.innerHTML = `<p class="chart__total">${fmt(total)} <small>${m === 'revenue' ? 'net to Popsy' : m}</small></p>
    <div class="bars" style="--n:${series.length}">
      <div class="bars__grid">${ticks}</div>
      ${series.map((d, i) => {
        const day = new Date(`${d.day}T12:00:00Z`);
        const tipHtml = `<b>${fmtDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}</b>${cedi(d.revenue)} · ${d.orders} order${d.orders === 1 ? '' : 's'} · ${d.signups} signup${d.signups === 1 ? '' : 's'}`;
        return `<div class="bars__col" tabindex="0" data-tip="${esc(tipHtml)}" aria-label="${esc(tipHtml.replace(/<[^>]+>/g, ' '))}"><i style="height:${Math.max(d[m] ? 2 : 0, (d[m] / max) * 100)}%"></i>${i % every === 0 ? `<em>${day.getUTCDate()}/${day.getUTCMonth() + 1}</em>` : ''}</div>`;
      }).join('')}
    </div>`;
  bindTips(el);
}

function renderFlavours() {
  const list = (state.stats.flavours[state.fl] || []).slice(0, 8);
  renderHBars($('#flavours'), list, (f) => f.qty, (f) => `${num(f.qty)} cups · ${cedi(f.revenue)}`, 'No cups sold in this period yet.', true);
}

function renderHBars(el, rows, val, tipText, emptyText, crown) {
  if (!rows.length) { el.innerHTML = `<p class="empty">${emptyText}</p>`; return; }
  const max = Math.max(1, ...rows.map(val));
  el.innerHTML = rows.map((r, i) => `<div class="hbar" tabindex="0" data-tip="${esc(`<b>${esc(r.name)}</b>${tipText(r)}`)}">
      <span class="hbar__name">${crown && i === 0 ? '<span aria-label="Top seller">👑</span> ' : ''}${esc(r.name)}</span>
      <span class="hbar__track"><i style="width:${(val(r) / max) * 100}%"></i></span>
      <span class="hbar__val">${num(val(r))}</span>
    </div>`).join('');
  bindTips(el);
}

function renderHours() {
  const h = state.stats.hourly;
  const max = Math.max(1, ...h);
  const peak = h.indexOf(Math.max(...h));
  const hr = (i) => `${(i % 12) || 12}${i < 12 ? 'am' : 'pm'}`;
  const el = $('#chartHours');
  el.innerHTML = `<p class="chart__total">${h[peak] ? `Peak: ${hr(peak)} to ${hr((peak + 1) % 24)}` : 'No orders yet'}</p>
    <div class="bars bars--hours" style="--n:24">${h.map((v, i) => `<div class="bars__col ${i === peak && v ? 'is-peak' : ''}" tabindex="0" data-tip="${esc(`<b>${hr(i)} to ${hr((i + 1) % 24)}</b>${v} order${v === 1 ? '' : 's'}`)}"><i style="height:${Math.max(v ? 3 : 0, (v / max) * 100)}%"></i>${i % 6 === 0 ? `<em>${hr(i)}</em>` : ''}</div>`).join('')}</div>`;
  bindTips(el);
}

function renderSplits() {
  const s = state.stats;
  const block = (title, rows, val, sub) => {
    const total = rows.reduce((a, r) => a + val(r), 0) || 1;
    return `<div class="split"><h3>${title}</h3>${rows.map((r) => {
      const p = Math.round((val(r) / total) * 100);
      return `<div class="split__row" tabindex="0" data-tip="${esc(`<b>${esc(r.name)}</b>${sub(r)}`)}"><span>${esc(r.name)}</span><span class="split__track"><i style="width:${p}%"></i></span><b>${p}%</b></div>`;
    }).join('') || '<p class="empty">No data yet.</p>'}</div>`;
  };
  $('#splits').innerHTML = block('Cup sizes', s.sizes, (r) => r.qty, (r) => `${num(r.qty)} cups`)
    + block('Payment', s.methods, (r) => r.orders, (r) => `${num(r.orders)} orders · ${cedi(r.revenue)}`);
  bindTips($('#splits'));
}

$('.range').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  state.days = Number(b.dataset.days);
  $$('.range button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  loadStats();
});
document.addEventListener('click', (e) => {
  const m = e.target.closest('[data-measure]');
  if (m) { state.measure = m.dataset.measure; $$('[data-measure]').forEach((x) => x.setAttribute('aria-pressed', String(x === m))); renderDaily(); }
  const f = e.target.closest('[data-fl]');
  if (f) { state.fl = f.dataset.fl; $$('[data-fl]').forEach((x) => x.setAttribute('aria-pressed', String(x === f))); renderFlavours(); }
  const go = e.target.closest('[data-go-status]');
  if (go) { state.orderFilter = go.dataset.goStatus; setTab('orders'); }
  const g2 = e.target.closest('[data-go]');
  if (g2) { state.fbStatusNew = true; setTab(g2.dataset.go); }
});

// ───────── ORDERS
let orderTimer;
async function loadOrders() {
  const q = $('#orderSearch').value.trim();
  const params = new URLSearchParams({ action: 'orders' });
  if (state.orderFilter) params.set('status', state.orderFilter);
  if (q) params.set('q', q);
  try {
    const data = await api(`/api/admin?${params}`);
    state.statuses = data.statuses;
    renderOrderFilters();
    renderOrders(data.orders);
  } catch (x) { toast(x.message); }
}

function renderOrderFilters() {
  const opts = [['', 'Active'], ...state.statuses.filter((s) => s !== 'pending_payment').map((s) => [s, label(s)])];
  $('#filters').innerHTML = opts.map(([v, l]) => `<button type="button" data-f="${v}" aria-pressed="${v === state.orderFilter}">${esc(l)}</button>`).join('');
}

function renderOrders(orders) {
  const fresh = orders.filter((o) => !state.seen.has(o.ref));
  $('#orders').innerHTML = orders.map((o) => {
    const c = o.customer || {};
    const isNew = !state.firstLoad && !state.seen.has(o.ref);
    return `<article class="ord ${isNew ? 'ord--new' : ''}">
      <div class="ord__top"><span>${esc(o.ref)}</span><span class="pill pill--${esc(o.status)}">${esc(label(o.status))}</span></div>
      <small>${fmtDate(o.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} · ${o.method === 'paystack' ? 'Paystack' : 'Pay on delivery'}</small>
      <ul class="ord__lines">${o.lines.map((l) => `<li>${l.qty}× ${esc(l.name)} <span>(${esc(l.sizeLabel)})</span></li>`).join('')}</ul>
      <div class="ord__cust"><b>${esc(c.name)}</b> · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br/>📍 ${esc(o.zone?.name)}${c.address ? ` · ${esc(c.address)}` : ''}${c.notes ? `<br/>📝 ${esc(c.notes)}` : ''}</div>
      <div class="ord__money"><span>Total ${cedi(o.total)}</span>${o.promoCode ? `<span class="tag">${esc(o.promoCode)} −${cedi(o.discount)}</span>` : ''}<span>Delivery ${cedi(o.deliveryFee)}</span></div>
      <div class="ord__actions">
        <select data-ref="${esc(o.ref)}" aria-label="Order status">${state.statuses.map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${esc(label(s))}</option>`).join('')}</select>
        <a href="${waLink(c.phone)}" target="_blank" rel="noopener">WhatsApp</a>
        <a href="tel:${esc(c.phone)}">Call</a>
      </div>
    </article>`;
  }).join('');
  $('#ordersEmpty').hidden = orders.length > 0;
  if (!state.firstLoad && fresh.length) {
    toast(`🧋 ${fresh.length} new order${fresh.length > 1 ? 's' : ''}`);
    chime();
  }
  orders.forEach((o) => state.seen.add(o.ref));
  state.firstLoad = false;
}

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.14);
      o.stop(ctx.currentTime + i * 0.14 + 0.32);
    });
  } catch { /* no audio */ }
}

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  state.orderFilter = b.dataset.f;
  loadOrders();
});
$('#orderSearch').addEventListener('input', () => { clearTimeout(orderTimer); orderTimer = setTimeout(loadOrders, 300); });
$('#orders').addEventListener('change', async (e) => {
  const s = e.target.closest('select[data-ref]');
  if (!s) return;
  try {
    await api('/api/admin?action=orders', { method: 'PATCH', body: { ref: s.dataset.ref, status: s.value } });
    toast(`${s.dataset.ref} is now ${label(s.value)}`);
    loadOrders();
  } catch (x) { toast(x.message); }
});

// Background check for new orders so the tab badge lights up wherever you are.
async function poll() {
  if (document.hidden || !$('#autoRefresh').checked) return;
  if (state.tab === 'orders') return loadOrders();
  try {
    const { live } = await api('/api/admin?action=stats&days=1');
    const waiting = (live.paid || 0) + (live.pay_on_delivery || 0);
    $('#badgeOrders').hidden = !waiting;
    $('#badgeOrders').textContent = waiting;
  } catch { /* ignore */ }
}

// ───────── CUSTOMERS
let userTimer;
async function loadUsers() {
  const q = $('#userSearch').value.trim();
  try {
    const { users } = await api(`/api/admin?action=users${q ? `&q=${encodeURIComponent(q)}` : ''}`);
    $('#userCount').textContent = `${users.length} shown`;
    $('#users tbody').innerHTML = users.map((u) => `<tr class="${u.disabled ? 'is-off' : ''}">
      <td><b>${esc(u.name || '—')}</b><small>${esc(u.email)}${u.google ? ' · Google' : ''}${u.verified ? '' : ' · not verified'}</small></td>
      <td>${u.phone ? `<a href="tel:${esc(u.phone)}">${esc(u.phone)}</a>` : '—'}</td>
      <td><span class="role role--${u.role}">${u.role === 'admin' ? 'staff' : u.role}</span>${u.disabled ? ' <span class="role role--off">disabled</span>' : ''}</td>
      <td class="num">${u.orders}</td>
      <td class="num">${cedi(u.spent)}</td>
      <td>${fmtDate(u.createdAt)}</td>
      <td class="row-actions">${u.role === 'owner' ? '<small>Owner</small>' : `
        <button type="button" data-uid="${u.id}" data-role="${u.role === 'admin' ? 'customer' : 'admin'}">${u.role === 'admin' ? 'Remove staff' : 'Make staff'}</button>
        <button type="button" data-uid="${u.id}" data-disabled="${u.disabled ? '' : '1'}">${u.disabled ? 'Enable' : 'Disable'}</button>`}
      </td></tr>`).join('') || '<tr><td colspan="7" class="empty">No accounts found.</td></tr>';
  } catch (x) { toast(x.message); }
}
$('#userSearch').addEventListener('input', () => { clearTimeout(userTimer); userTimer = setTimeout(loadUsers, 300); });
$('#users').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-uid]');
  if (!b) return;
  const body = { id: b.dataset.uid };
  if ('role' in b.dataset) body.role = b.dataset.role;
  if ('disabled' in b.dataset) body.disabled = Boolean(b.dataset.disabled);
  b.disabled = true;
  try { await api('/api/admin?action=users', { method: 'PATCH', body }); toast('Saved'); loadUsers(); } catch (x) { toast(x.message); b.disabled = false; }
});
function toggleForm(form, btn, show) {
  form.hidden = !show;
  btn.hidden = show;
  if (show) form.querySelector('input')?.focus();
}
$('#newUserBtn').addEventListener('click', () => toggleForm($('#userForm'), $('#newUserBtn'), true));
$('#userForm [data-cancel]').addEventListener('click', () => toggleForm($('#userForm'), $('#newUserBtn'), false));
$('#userForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('button:not([type])');
  btn.disabled = true;
  $('#userError').textContent = '';
  try {
    const body = { email: f.email.value.trim(), name: f.name.value.trim(), phone: f.phone.value.trim(), role: f.role.value, notify: f.notify.checked };
    await api('/api/admin?action=users', { method: 'POST', body });
    toast(`Account created for ${body.email}`);
    f.reset();
    toggleForm(f, $('#newUserBtn'), false);
    loadUsers();
  } catch (x) { $('#userError').textContent = x.message; } finally { btn.disabled = false; }
});

// ───────── FEEDBACK
const TYPE_LABEL = { review: 'Review', complaint: 'Complaint', report: 'Report', suggestion: 'Idea' };
async function loadFeedback() {
  if (state.fbStatusNew) { $('#fbStatus').value = 'new'; state.fbStatusNew = false; }
  const params = new URLSearchParams({ action: 'feedback' });
  if (state.fbType) params.set('type', state.fbType);
  if ($('#fbStatus').value) params.set('status', $('#fbStatus').value);
  try {
    const { items } = await api(`/api/admin?${params}`);
    $('#feedback').innerHTML = items.map((f) => `<article class="fb fb--${f.type} ${f.status === 'new' ? 'is-new' : ''}" data-id="${f._id}">
      <header><span class="tag tag--${f.type}">${TYPE_LABEL[f.type] || f.type}</span>${f.rating ? `<span class="stars" aria-label="${f.rating} out of 5">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</span>` : ''}<span class="pill pill--fb-${f.status}">${f.status === 'approved' ? 'on the site' : f.status}</span></header>
      <p class="fb__msg">${esc(f.message)}</p>
      <p class="fb__meta">${esc(f.name || 'Anonymous')}${f.phone ? ` · <a href="tel:${esc(f.phone)}">${esc(f.phone)}</a>` : ''}${f.email ? ` · <a href="mailto:${esc(f.email)}">${esc(f.email)}</a>` : ''}${f.flavour ? ` · ${esc(f.flavour)}` : ''}${f.orderRef ? ` · order ${esc(f.orderRef)}` : ''}<br/><small>${fmtDate(f.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</small></p>
      <textarea rows="2" placeholder="${f.type === 'review' ? 'Public reply (shows under the review)' : 'Notes on how this was handled'}">${esc(f.reply || '')}</textarea>
      <div class="fb__btns">
        ${f.type === 'review' ? `<button type="button" data-st="approved" ${f.status === 'approved' ? 'disabled' : ''}>Show on site</button><button type="button" data-st="hidden" ${f.status === 'hidden' ? 'disabled' : ''}>Hide</button>` : `<button type="button" data-st="resolved" ${f.status === 'resolved' ? 'disabled' : ''}>Mark resolved</button>`}
        <button type="button" data-reply>Save note</button>
        ${f.phone ? `<a href="${waLink(f.phone)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div>
    </article>`).join('');
    $('#fbEmpty').hidden = items.length > 0;
  } catch (x) { toast(x.message); }
}
$('#fbType').addEventListener('click', (e) => {
  const b = e.target.closest('[data-type]');
  if (!b) return;
  state.fbType = b.dataset.type;
  $$('#fbType button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  loadFeedback();
});
$('#fbStatus').addEventListener('change', loadFeedback);
$('#feedback').addEventListener('click', async (e) => {
  const card = e.target.closest('.fb');
  const b = e.target.closest('button');
  if (!card || !b) return;
  const body = { id: card.dataset.id };
  if (b.dataset.st) body.status = b.dataset.st;
  if ('reply' in b.dataset) body.reply = card.querySelector('textarea').value;
  b.disabled = true;
  try { await api('/api/admin?action=feedback', { method: 'PATCH', body }); toast('Saved'); loadFeedback(); refreshBadges(); } catch (x) { toast(x.message); b.disabled = false; }
});

// ───────── PROMOS
async function loadPromos() {
  try {
    const { promos } = await api('/api/admin?action=promos');
    const now = Date.now();
    $('#promos').innerHTML = promos.map((p) => {
      const ended = p.expiresAt && new Date(p.expiresAt) < now;
      const notYet = p.startsAt && new Date(p.startsAt) > now;
      const usedUp = p.maxUses && p.usedCount >= p.maxUses;
      const status = !p.active ? ['paused', 'off'] : ended ? ['expired', 'off'] : usedUp ? ['used up', 'off'] : notYet ? ['scheduled', 'soon'] : ['live', 'live'];
      const off = p.type === 'percent' ? `${p.value}% off${p.maxDiscount ? `, max ${cedi(p.maxDiscount)}` : ''}` : `${cedi(p.value)} off`;
      const usePct = p.maxUses ? Math.min(100, (p.usedCount / p.maxUses) * 100) : 0;
      return `<article class="promo-card" data-id="${p.id}">
        <header><b class="promo-card__code">${esc(p.code)}</b><span class="state state--${status[1]}">${status[0]}</span></header>
        <p class="promo-card__off">${off}</p>
        ${p.description ? `<p class="promo-card__desc">${esc(p.description)}</p>` : ''}
        <ul class="promo-card__rules">
          <li>${p.minSubtotal ? `Min ${cedi(p.minSubtotal)} in drinks` : 'No minimum'}</li>
          <li>${p.perCustomer} use${p.perCustomer > 1 ? 's' : ''} per customer</li>
          <li>${p.startsAt ? `From ${fmtDate(p.startsAt, { dateStyle: 'medium', timeStyle: 'short' })}` : 'Starts now'}</li>
          <li>${p.expiresAt ? `${ended ? 'Ended' : 'Ends'} ${fmtDate(p.expiresAt, { dateStyle: 'medium', timeStyle: 'short' })}` : 'No end date'}</li>
        </ul>
        <div class="promo-card__use">
          <span>${num(p.usedCount)} ${p.maxUses ? `of ${num(p.maxUses)} ` : ''}used</span>
          ${p.maxUses ? `<span class="split__track"><i style="width:${usePct}%"></i></span>` : ''}
        </div>
        <div class="promo-card__money"><span>Discount given <b>${cedi(p.discountGiven)}</b></span><span>Sales with code <b>${cedi(p.revenue)}</b></span></div>
        <div class="fb__btns">
          <button type="button" data-active="${p.active ? '' : '1'}">${p.active ? 'Pause' : 'Resume'}</button>
          <button type="button" data-copy="${esc(p.code)}">Copy code</button>
        </div>
      </article>`;
    }).join('');
    $('#promosEmpty').hidden = promos.length > 0;
  } catch (x) { toast(x.message); }
}
$('#newPromoBtn').addEventListener('click', () => toggleForm($('#promoForm'), $('#newPromoBtn'), true));
$('#promoForm [data-cancel]').addEventListener('click', () => toggleForm($('#promoForm'), $('#newPromoBtn'), false));
$('#promoForm').type.addEventListener('change', (e) => { $('#promoForm [data-only="percent"]').hidden = e.target.value !== 'percent'; });
$('#promoForm').code.addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); });
$('#promoForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('button:not([type])');
  $('#promoError').textContent = '';
  const body = Object.fromEntries(new FormData(f));
  if (body.type !== 'percent') delete body.maxDiscount;
  ['startsAt', 'expiresAt'].forEach((k) => { body[k] = body[k] ? new Date(body[k]).toISOString() : ''; });
  btn.disabled = true;
  try {
    await api('/api/admin?action=promos', { method: 'POST', body });
    toast(`${body.code} is live`);
    f.reset();
    toggleForm(f, $('#newPromoBtn'), false);
    loadPromos();
  } catch (x) { $('#promoError').textContent = x.message; } finally { btn.disabled = false; }
});
$('#promos').addEventListener('click', async (e) => {
  const card = e.target.closest('.promo-card');
  const b = e.target.closest('button');
  if (!card || !b) return;
  if (b.dataset.copy) { navigator.clipboard?.writeText(b.dataset.copy).then(() => toast('Copied')); return; }
  b.disabled = true;
  try { await api('/api/admin?action=promos', { method: 'PATCH', body: { id: card.dataset.id, active: Boolean(b.dataset.active) } }); loadPromos(); } catch (x) { toast(x.message); b.disabled = false; }
});

// ───────── boot
async function refreshBadges() {
  try {
    const { items } = await api('/api/admin?action=feedback&status=new');
    const open = items.filter((i) => i.type !== 'review').length;
    const n = items.length;
    $('#badgeFeedback').hidden = !n;
    $('#badgeFeedback').textContent = n;
    $('#badgeFeedback').classList.toggle('is-alert', open > 0);
  } catch { /* ignore */ }
}

$('#logout').addEventListener('click', async () => {
  await api('/api/auth?action=logout', { method: 'POST' }).catch(() => {});
  location.reload();
});

(async () => {
  let user = null;
  try { ({ user } = await api('/api/auth?action=me')); } catch { /* offline */ }
  $('#loading').hidden = true;
  if (!user || !user.isAdmin) {
    $('#gate').hidden = false;
    if (user) {
      $('#gateText').textContent = `You're signed in as ${user.email}, which isn't a staff account. Ask the owner to make you staff, or sign in with another email.`;
      $('#gateBtn').textContent = 'Switch account';
      $('#gateBtn').addEventListener('click', async (e) => {
        e.preventDefault();
        await api('/api/auth?action=logout', { method: 'POST' }).catch(() => {});
        location.href = '/account.html?next=/popsy-dashboard';
      });
    }
    return;
  }
  $('.dnav__tabs').hidden = false;
  $('#me').hidden = false;
  $('#meName').textContent = user.name || user.email;
  $('#hello').textContent = user.name ? `, ${user.name.split(' ')[0]}` : '';
  const start = location.hash.slice(1);
  setTab(['overview', 'orders', 'customers', 'feedback', 'promos'].includes(start) ? start : 'overview');
  refreshBadges();
  poll();
  setInterval(poll, 20000);
  setInterval(refreshBadges, 60000);
})();
