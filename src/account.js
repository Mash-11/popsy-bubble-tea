import { createClient } from '@supabase/supabase-js';
import { DELIVERY_ZONES, MENU } from '../shared/store.js';
import { $, $$, esc, cedi, toast, api, turnstile } from './ui.js';

const SB_URL = import.meta.env.VITE_SUPABASE_URL;
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = SB_URL && SB_KEY ? createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true } }) : null;

const ts = turnstile($('#tsAuth'));
let me = null;
let otpEmail = '';

function show(view) {
  $('#loadingView').hidden = view !== 'loading';
  $('#authView').hidden = view !== 'auth';
  $('#profileView').hidden = view !== 'profile';
}

function err(id, msg) { $(id).textContent = msg || ''; }

async function busy(btn, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Hold on…';
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; ts.reset(); }
}

// ───────── auth UI
function initAuth() {
  $$('.tabs [data-tab]').forEach((t) => t.addEventListener('click', () => {
    $$('.tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    $$('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t.dataset.tab; });
    $('#otpForm').hidden = true;
    err('#authError');
  }));

  const pw = $('#pwForm');
  pw.addEventListener('change', () => {
    const reg = pw.elements.mode.value === 'register';
    $('[data-reg]', pw).hidden = !reg;
    pw.elements.password.autocomplete = reg ? 'new-password' : 'current-password';
    $('button[type="submit"]', pw).textContent = reg ? 'Create account' : 'Log in';
  });
  pw.addEventListener('submit', (e) => {
    e.preventDefault();
    err('#authError');
    const f = pw.elements;
    const reg = f.mode.value === 'register';
    busy(e.submitter || $('button[type="submit"]', pw), async () => {
      try {
        const res = await api(`/api/auth?action=${reg ? 'register' : 'login'}`, {
          method: 'POST',
          body: { name: f.name.value, email: f.email.value, password: f.password.value, turnstileToken: ts.token() },
        });
        if (res.needsVerification) return askOtp(res.email);
        loggedIn(res.user);
      } catch (x) { err('#authError', x.message); }
    });
  });

  $('#codeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    err('#authError');
    const email = e.target.elements.email.value.trim();
    busy($('button[type="submit"]', e.target), async () => {
      try {
        await api('/api/auth?action=otp-request', { method: 'POST', body: { email, turnstileToken: ts.token() } });
        askOtp(email);
      } catch (x) { err('#authError', x.message); }
    });
  });

  // OTP boxes: auto-advance, backspace, paste
  const boxes = $$('#otpBoxes input');
  boxes.forEach((b, i) => {
    b.addEventListener('input', () => {
      b.value = b.value.replace(/\D/g, '').slice(-1);
      if (b.value && boxes[i + 1]) boxes[i + 1].focus();
      if (boxes.every((x) => x.value)) $('#otpForm').requestSubmit();
    });
    b.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !b.value && boxes[i - 1]) boxes[i - 1].focus(); });
    b.addEventListener('paste', (e) => {
      const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
      if (!digits) return;
      e.preventDefault();
      boxes.forEach((x, j) => { x.value = digits[j] || ''; });
      (boxes[digits.length] || boxes[5]).focus();
      if (digits.length === 6) $('#otpForm').requestSubmit();
    });
  });
  $('#otpForm').addEventListener('submit', (e) => {
    e.preventDefault();
    err('#authError');
    const code = boxes.map((b) => b.value).join('');
    if (code.length !== 6) return err('#authError', 'Enter all 6 digits.');
    busy($('button[type="submit"]', e.target), async () => {
      try {
        const res = await api('/api/auth?action=otp-verify', { method: 'POST', body: { email: otpEmail, code } });
        loggedIn(res.user);
      } catch (x) {
        err('#authError', x.message);
        boxes.forEach((b) => { b.value = ''; });
        boxes[0].focus();
      }
    });
  });
  $('#resendBtn').addEventListener('click', (e) => {
    busy(e.currentTarget, async () => {
      try {
        await api('/api/auth?action=otp-request', { method: 'POST', body: { email: otpEmail, turnstileToken: ts.token() } });
        toast('New code sent');
      } catch (x) { err('#authError', x.message); }
    });
  });

  $('#googleBtn').addEventListener('click', async () => {
    if (!supabase) return err('#authError', 'Google sign-in is not configured yet (Supabase keys missing).');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/account.html` },
    });
    if (error) err('#authError', error.message);
  });
}

function askOtp(email) {
  otpEmail = email;
  $('#otpEmail').textContent = email;
  $$('[data-pane]').forEach((p) => { p.hidden = true; });
  $('#otpForm').hidden = false;
  $$('#otpBoxes input').forEach((b) => { b.value = ''; });
  $('#otpBoxes input').focus();
}

// Returning from Google: exchange the Supabase session for our own session cookie.
async function finishGoogle() {
  if (!supabase) return null;
  const params = new URLSearchParams(location.search);
  if (!params.get('code') && !location.hash.includes('access_token')) return null;
  try {
    const code = params.get('code');
    const { data, error } = code ? await supabase.auth.exchangeCodeForSession(code) : await supabase.auth.getSession();
    if (error) throw error;
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await api('/api/auth?action=google', { method: 'POST', body: { accessToken: token } });
    await supabase.auth.signOut().catch(() => {});
    return res.user;
  } catch (x) {
    err('#authError', x.message || 'Google sign-in failed.');
    return null;
  } finally {
    history.replaceState(null, '', location.pathname);
  }
}

// ───────── profile
function loggedIn(user) {
  const next = sessionStorage.getItem('popsy-next');
  if (next) {
    sessionStorage.removeItem('popsy-next');
    location.replace(next);
    return;
  }
  me = user;
  renderProfile();
  show('profile');
  loadOrders();
}

function renderProfile() {
  const first = (me.name || me.email).split(/[\s@]/)[0];
  $('#hello').textContent = `Hey ${first}!`;
  $('#meEmail').textContent = me.email + (me.google ? ' · Google' : '');
  const img = $('#avatarImg');
  img.hidden = !me.avatar;
  if (me.avatar) img.src = me.avatar;
  $('#avatarInitial').textContent = me.avatar ? '' : first[0]?.toUpperCase() || '🧋';
  $('#adminLink').hidden = !me.isAdmin;

  const f = $('#detailsForm').elements;
  f.name.value = me.name;
  f.phone.value = me.phone;
  f.zone.value = me.zone;
  f.address.value = me.address;
  f.favouriteDrink.value = me.favouriteDrink;
  f.bio.value = me.bio;

  $('#pwTitle').textContent = me.hasPassword ? 'Change password' : 'Set a password';
  $('#curPwWrap').hidden = !me.hasPassword;

  $('#gallery').innerHTML = me.photos.map((p) => `<figure><img src="${esc(thumb(p.url))}" alt="Your Popsy photo" loading="lazy"/><button type="button" data-del="${esc(p.id)}" aria-label="Delete photo">×</button></figure>`).join('');
  $('#galleryEmpty').hidden = me.photos.length > 0;
}

// Cloudinary on-the-fly thumbnail
const thumb = (url) => url.replace('/image/upload/', '/image/upload/c_fill,w_400,h_400,q_auto,f_auto/');

async function loadOrders() {
  try {
    const { orders } = await api('/api/orders');
    $('#ordersList').innerHTML = orders.map((o) => `<li>
      <div class="o-top"><span>${esc(o.ref)}</span><span>${cedi(o.total)}</span></div>
      <small>${o.lines.map((l) => `${l.qty}× ${esc(l.name)} (${esc(l.sizeLabel)})`).join(', ')}</small>
      <div><span class="pill pill--${esc(o.status)}">${esc(o.status.replace(/_/g, ' '))}</span> <small>${new Date(o.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
    </li>`).join('');
    $('#ordersEmpty').hidden = orders.length > 0;
  } catch { /* ignore */ }
}

async function upload(file, kind) {
  if (!file.type.startsWith('image/')) throw new Error('Pick an image file.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Images must be under 10 MB.');
  const sig = await api('/api/profile?action=sign', { method: 'POST' });
  const fd = new FormData();
  fd.append('file', file);
  fd.append('api_key', sig.apiKey);
  fd.append('timestamp', sig.timestamp);
  fd.append('signature', sig.signature);
  fd.append('folder', sig.folder);
  fd.append('allowed_formats', sig.allowed_formats);
  fd.append('transformation', sig.transformation);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: 'POST', body: fd });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || 'Upload failed.');
  const res = await api(`/api/profile?action=${kind}`, { method: 'POST', body: { url: data.secure_url, publicId: data.public_id } });
  me = res.user;
  renderProfile();
}

function initProfile() {
  $('#pZone').innerHTML = '<option value="">Choose…</option>' + DELIVERY_ZONES.map((z) => `<option value="${z.id}">${esc(z.name)}</option>`).join('');
  $('#pFav').innerHTML = '<option value="">Choose…</option>' + MENU.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');

  $('#detailsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    err('#detailsError');
    const f = e.target.elements;
    busy($('button[type="submit"]', e.target), async () => {
      try {
        const res = await api('/api/profile', { method: 'PATCH', body: { name: f.name.value, phone: f.phone.value, zone: f.zone.value, address: f.address.value, favouriteDrink: f.favouriteDrink.value, bio: f.bio.value } });
        me = res.user;
        renderProfile();
        toast('Saved ✓');
      } catch (x) { err('#detailsError', x.message); }
    });
  });

  $('#passwordForm').addEventListener('submit', (e) => {
    e.preventDefault();
    err('#pwError');
    const f = e.target.elements;
    busy($('button[type="submit"]', e.target), async () => {
      try {
        const res = await api('/api/auth?action=set-password', { method: 'POST', body: { current: f.current.value, password: f.password.value } });
        me = res.user;
        e.target.reset();
        renderProfile();
        toast('Password saved ✓');
      } catch (x) { err('#pwError', x.message); }
    });
  });

  const input = $('#fileInput');
  let kind = 'photo';
  $('#avatarBtn').addEventListener('click', () => { kind = 'avatar'; input.click(); });
  $('#addPhotoBtn').addEventListener('click', () => { kind = 'photo'; input.click(); });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const ph = document.createElement('figure');
    ph.className = 'is-uploading';
    ph.textContent = 'Uploading…';
    if (kind === 'photo') { $('#gallery').prepend(ph); $('#galleryEmpty').hidden = true; }
    toast('Uploading…');
    try {
      await upload(file, kind);
      toast(kind === 'avatar' ? 'Looking good ✓' : 'Photo added ✓');
    } catch (x) {
      toast(x.message);
      ph.remove();
    }
  });

  $('#gallery').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    b.disabled = true;
    try {
      const res = await api(`/api/profile?action=photo&id=${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' });
      me = res.user;
      renderProfile();
    } catch (x) { toast(x.message); b.disabled = false; }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    await api('/api/auth?action=logout', { method: 'POST' }).catch(() => {});
    me = null;
    show('auth');
  });
}

// ───────── boot
{
  // ?next=/popsy-dashboard sends people back after they sign in (kept across the Google redirect).
  const next = new URLSearchParams(location.search).get('next');
  if (next && /^\/[\w-]*$/.test(next)) sessionStorage.setItem('popsy-next', next);
}
initAuth();
initProfile();
show('loading');
(async () => {
  const googleUser = await finishGoogle();
  if (googleUser) return loggedIn(googleUser);
  try {
    const { user } = await api('/api/auth?action=me');
    if (user) return loggedIn(user);
  } catch { /* API not running */ }
  show('auth');
})();
