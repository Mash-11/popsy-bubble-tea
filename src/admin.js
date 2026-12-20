import { $, esc, cedi, toast, api } from './ui.js';

let statuses = [];
let filter = '';
let seen = new Set();
let first = true;

const label = (s) => s.replace(/_/g, ' ');

function renderFilters() {
  const opts = [['', 'Active'], ...statuses.map((s) => [s, label(s)])];
  $('#filters').innerHTML = opts.map(([v, l]) => `<button type="button" data-f="${v}" aria-pressed="${v === filter}">${esc(l)}</button>`).join('');
}

function waLink(phone) {
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('0')) d = `233${d.slice(1)}`;
  return `https://wa.me/${d}`;
}

function render(orders) {
  $('#orders').innerHTML = orders.map((o) => {
    const isNew = !first && !seen.has(o.ref);
    const c = o.customer || {};
    return `<article class="ord ${isNew ? 'ord--new' : ''}">
      <div class="ord__top"><span>${esc(o.ref)}</span><span class="pill pill--${esc(o.status)}">${esc(label(o.status))}</span></div>
      <small>${new Date(o.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · ${o.method === 'paystack' ? 'Paystack' : 'Pay on delivery'}</small>
      <ul class="ord__lines">${o.lines.map((l) => `<li>${l.qty}× ${esc(l.name)} (${esc(l.sizeLabel)})</li>`).join('')}</ul>
      <div class="ord__cust">${esc(c.name)} · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br/>📍 ${esc(o.zone?.name)}${c.address ? ` · ${esc(c.address)}` : ''}${c.notes ? `<br/>📝 ${esc(c.notes)}` : ''}</div>
      <div class="ord__money"><span>Total ${cedi(o.total)}</span><span>Delivery ${cedi(o.deliveryFee)}</span></div>
      <div class="ord__actions">
        <select data-ref="${esc(o.ref)}" aria-label="Status">${statuses.map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${esc(label(s))}</option>`).join('')}</select>
        <a href="${waLink(c.phone)}" target="_blank" rel="noopener">WhatsApp customer</a>
      </div>
    </article>`;
  }).join('');
  $('#admEmpty').hidden = orders.length > 0;
  const fresh = orders.filter((o) => !seen.has(o.ref));
  if (!first && fresh.length) {
    toast(`🧋 ${fresh.length} new order${fresh.length > 1 ? 's' : ''}`);
  }
  orders.forEach((o) => seen.add(o.ref));
  first = false;
}

async function load() {
  try {
    const data = await api(`/api/admin${filter ? `?status=${filter}` : ''}`);
    statuses = data.statuses;
    $('#statCount').textContent = data.last24h.count;
    $('#statRev').textContent = cedi(data.last24h.revenue);
    $('#admError').textContent = '';
    renderFilters();
    render(data.orders);
  } catch (e) {
    $('#admError').textContent = e.status === 401 ? 'Log in first (Account page) with an admin email.' : e.status === 403 ? 'This account is not an admin. Add your email to ADMIN_EMAILS in Vercel.' : e.message;
  }
}

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  filter = b.dataset.f;
  first = true;
  load();
});
$('#orders').addEventListener('change', async (e) => {
  const s = e.target.closest('select[data-ref]');
  if (!s) return;
  try {
    await api('/api/admin', { method: 'PATCH', body: { ref: s.dataset.ref, status: s.value } });
    toast('Status updated');
    load();
  } catch (x) { toast(x.message); }
});
setInterval(() => { if ($('#autoRefresh').checked && !document.hidden) load(); }, 20000);
load();
