// /api/auth?action=register|login|otp-request|otp-verify|google|me|logout|set-password
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from './_lib/db.js';
import { User, Otp } from './_lib/models.js';
import { handler, send, readJson, HttpError, rateLimit, clientIp, isEmail, clean, configError } from './_lib/http.js';
import { setSession, clearSession, currentUser, requireUser, isAdmin } from './_lib/session.js';
import { sendMail, otpEmail } from './_lib/mail.js';
import { checkTurnstile } from './_lib/turnstile.js';

const OTP_TTL_MIN = 10;
const MAX_OTP_ATTEMPTS = 5;

const hashCode = (email, code) => crypto.createHmac('sha256', process.env.JWT_SECRET || 'dev').update(`${email}:${code}`).digest('hex');

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (pw.length > 72) throw new HttpError(400, 'Password is too long.'); // bcrypt limit
}

async function issueOtp(email, purpose) {
  await rateLimit(`otp:${email}`, 1, 45); // one code per 45s
  await rateLimit(`otp-hour:${email}`, 6, 3600);
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await Otp.deleteMany({ email });
  await Otp.create({ email, purpose, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60_000) });
  await sendMail({ to: email, subject: `${code} is your Popsy code`, html: otpEmail(code), text: `Your Popsy code is ${code}. It expires in ${OTP_TTL_MIN} minutes.` });
}

function out(user) {
  return { user: { ...user.toPublic(), isAdmin: isAdmin(user) } };
}

export default handler({
  async 'GET me'(req, res) {
    await db();
    const user = await currentUser(req, { select: '+passwordHash' });
    send(res, 200, user ? out(user) : { user: null });
  },

  async 'POST logout'(req, res) {
    clearSession(res);
    send(res, 200, { ok: true });
  },

  async 'POST register'(req, res) {
    const body = await readJson(req);
    const email = clean(body.email, 254).toLowerCase();
    const name = clean(body.name, 80);
    if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email.');
    if (name.length < 2) throw new HttpError(400, 'Enter your name.');
    checkPassword(body.password);
    await checkTurnstile(body.turnstileToken, clientIp(req));
    await db();
    await rateLimit(`reg:${clientIp(req)}`, 10, 3600);

    let user = await User.findOne({ email }).select('+passwordHash');
    if (user?.passwordHash) throw new HttpError(409, 'That email already has an account. Log in instead.');
    const passwordHash = await bcrypt.hash(body.password, 12);
    if (user) {
      user.passwordHash = passwordHash;
      user.name ||= name;
      await user.save();
    } else {
      user = await User.create({ email, name, passwordHash });
    }
    await issueOtp(email, 'verify');
    send(res, 200, { needsVerification: true, email });
  },

  async 'POST login'(req, res) {
    const body = await readJson(req);
    const email = clean(body.email, 254).toLowerCase();
    if (!isEmail(email) || typeof body.password !== 'string') throw new HttpError(400, 'Enter your email and password.');
    await checkTurnstile(body.turnstileToken, clientIp(req));
    await db();
    await rateLimit(`login:${email}`, 8, 900);
    await rateLimit(`login-ip:${clientIp(req)}`, 30, 900);
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = user?.passwordHash && (await bcrypt.compare(body.password, user.passwordHash));
    if (!ok) throw new HttpError(401, 'Wrong email or password.');
    if (!user.emailVerified) {
      // a code may already be on its way (e.g. right after registering)
      await issueOtp(email, 'verify').catch((e) => { if (e.status !== 429) throw e; });
      return send(res, 200, { needsVerification: true, email });
    }
    user.lastLoginAt = new Date();
    await user.save();
    setSession(res, user);
    send(res, 200, out(user));
  },

  // Passwordless: email me a 6-digit code (creates the account on first use).
  async 'POST otp-request'(req, res) {
    const body = await readJson(req);
    const email = clean(body.email, 254).toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email.');
    await checkTurnstile(body.turnstileToken, clientIp(req));
    await db();
    await rateLimit(`otp-ip:${clientIp(req)}`, 20, 3600);
    await issueOtp(email, body.purpose === 'verify' ? 'verify' : 'login');
    send(res, 200, { ok: true, email });
  },

  async 'POST otp-verify'(req, res) {
    const body = await readJson(req);
    const email = clean(body.email, 254).toLowerCase();
    const code = String(body.code || '').replace(/\D/g, '');
    if (!isEmail(email) || code.length !== 6) throw new HttpError(400, 'Enter the 6-digit code.');
    await db();
    const otp = await Otp.findOne({ email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
    if (!otp) throw new HttpError(400, 'That code has expired. Request a new one.');
    if (otp.attempts >= MAX_OTP_ATTEMPTS) {
      await otp.deleteOne();
      throw new HttpError(429, 'Too many wrong tries. Request a new code.');
    }
    const a = Buffer.from(otp.codeHash, 'hex');
    const b = Buffer.from(hashCode(email, code), 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      otp.attempts += 1;
      await otp.save();
      throw new HttpError(400, `Wrong code. ${MAX_OTP_ATTEMPTS - otp.attempts} tries left.`);
    }
    await Otp.deleteMany({ email });
    let user = await User.findOne({ email }).select('+passwordHash');
    if (!user) user = new User({ email, name: clean(body.name, 80) || undefined });
    user.emailVerified = true;
    user.lastLoginAt = new Date();
    await user.save();
    setSession(res, user);
    send(res, 200, out(user));
  },

  // Google via Supabase Auth: the browser sends the Supabase access token,
  // we confirm it with Supabase and create our own session + Mongo profile.
  async 'POST google'(req, res) {
    const { accessToken } = await readJson(req);
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) throw configError('Google sign-in (Supabase)');
    if (typeof accessToken !== 'string' || accessToken.length < 20) throw new HttpError(400, 'Missing Google session.');
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${accessToken}` } });
    if (!r.ok) throw new HttpError(401, 'Google sign-in expired. Try again.');
    const sb = await r.json();
    const email = String(sb.email || '').toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, 'Your Google account has no email.');
    const meta = sb.user_metadata || {};
    await db();
    let user = await User.findOne({ email }).select('+passwordHash');
    if (!user) user = new User({ email });
    user.googleId ||= sb.id;
    user.emailVerified = true;
    user.name ||= clean(meta.full_name || meta.name, 80) || undefined;
    if (!user.avatar?.url && meta.avatar_url) user.avatar = { url: String(meta.avatar_url) };
    user.lastLoginAt = new Date();
    await user.save();
    setSession(res, user);
    send(res, 200, out(user));
  },

  async 'POST set-password'(req, res) {
    const body = await readJson(req);
    checkPassword(body.password);
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    if (user.passwordHash) {
      const ok = typeof body.current === 'string' && (await bcrypt.compare(body.current, user.passwordHash));
      if (!ok) throw new HttpError(401, 'Your current password is wrong.');
    }
    user.passwordHash = await bcrypt.hash(body.password, 12);
    await user.save();
    send(res, 200, out(user));
  },
});
