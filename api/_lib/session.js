import jwt from 'jsonwebtoken';
import { parseCookies, HttpError, configError } from './http.js';
import { User } from './models.js';

const COOKIE = 'popsy_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw configError('Login (JWT_SECRET, 32+ characters)');
  return s;
}

export function setSession(res, user) {
  const token = jwt.sign({ sub: user._id.toString() }, secret(), { expiresIn: MAX_AGE });
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`);
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export async function currentUser(req, { select } = {}) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  try {
    const { sub } = jwt.verify(token, secret());
    const q = User.findById(sub);
    if (select) q.select(select);
    return await q;
  } catch {
    return null;
  }
}

export async function requireUser(req, opts) {
  const user = await currentUser(req, opts);
  if (!user) throw new HttpError(401, 'Please log in first.');
  return user;
}

export function isAdmin(user) {
  const list = String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(user && list.includes(user.email));
}
