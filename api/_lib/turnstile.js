import { HttpError } from './http.js';

// Cloudflare Turnstile check. Skipped when TURNSTILE_SECRET_KEY isn't set (local dev).
export async function checkTurnstile(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return;
  if (!token) throw new HttpError(400, 'Please complete the security check.');
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const data = await r.json().catch(() => ({}));
  if (!data.success) throw new HttpError(400, 'Security check failed. Refresh and try again.');
}
