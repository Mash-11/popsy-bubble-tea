// GET  /api/feedback            approved reviews + rating summary (public)
// POST /api/feedback            leave a review, complaint, report or suggestion
import { db } from './_lib/db.js';
import { Feedback } from './_lib/models.js';
import { handler, send, readJson, HttpError, rateLimit, clientIp, isEmail, clean } from './_lib/http.js';
import { currentUser } from './_lib/session.js';
import { checkTurnstile } from './_lib/turnstile.js';
import { sendMail, layout, esc } from './_lib/mail.js';
import { MENU } from '../shared/store.js';

const TYPES = ['review', 'complaint', 'report', 'suggestion'];

export default handler({
  async GET(req, res) {
    await db();
    const [reviews, [summary]] = await Promise.all([
      Feedback.find({ type: 'review', status: 'approved' }).sort({ createdAt: -1 }).limit(24).lean(),
      Feedback.aggregate([
        { $match: { type: 'review', status: 'approved' } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=60');
    send(res, 200, {
      summary: { average: summary ? Math.round(summary.avg * 10) / 10 : 0, count: summary?.count || 0 },
      reviews: reviews.map((r) => ({ name: r.name || 'Popsy fan', rating: r.rating, flavour: MENU.find((m) => m.id === r.flavour)?.name || '', message: r.message, reply: r.reply || '', createdAt: r.createdAt })),
    });
  },

  async POST(req, res) {
    const b = await readJson(req);
    const ip = clientIp(req);
    await checkTurnstile(b.turnstileToken, ip);
    const type = TYPES.includes(b.type) ? b.type : 'review';
    const message = clean(b.message, 1500);
    if (message.length < 4) throw new HttpError(400, 'Tell us a bit more.');
    const rating = Math.round(Number(b.rating));
    if (type === 'review' && !(rating >= 1 && rating <= 5)) throw new HttpError(400, 'Pick a star rating.');
    const email = clean(b.email, 254).toLowerCase();
    if (email && !isEmail(email)) throw new HttpError(400, 'That email looks off.');
    const phone = clean(b.phone, 20);
    if (type !== 'review' && !email && !phone) throw new HttpError(400, 'Leave a phone number or email so we can get back to you.');

    await db();
    await rateLimit(`fb:${ip}`, 8, 3600);
    const user = await currentUser(req);
    const fb = await Feedback.create({
      type,
      rating: type === 'review' ? rating : undefined,
      flavour: MENU.some((m) => m.id === b.flavour) ? b.flavour : undefined,
      message,
      name: clean(b.name, 80) || user?.name || undefined,
      email: email || user?.email || undefined,
      phone: phone || user?.phone || undefined,
      orderRef: clean(b.orderRef, 30).toUpperCase() || undefined,
      user: user?._id,
      ip,
    });

    // Complaints and reports go straight to the shop's inbox.
    if (type !== 'review' && process.env.ORDER_NOTIFY_EMAIL) {
      sendMail({
        to: process.env.ORDER_NOTIFY_EMAIL,
        replyTo: fb.email || undefined,
        subject: `⚠️ New ${type} from ${fb.name || 'a customer'}${fb.orderRef ? ` · ${fb.orderRef}` : ''}`,
        html: layout(`New ${type}`, `<p style="white-space:pre-wrap;margin:0 0 16px">${esc(message)}</p>
          <p style="margin:0;line-height:1.6;color:#7a6a60">${esc(fb.name || '')}${fb.phone ? ` · 📞 ${esc(fb.phone)}` : ''}${fb.email ? ` · ✉️ ${esc(fb.email)}` : ''}${fb.orderRef ? `<br/>Order ${esc(fb.orderRef)}` : ''}</p>`),
      }).catch((e) => console.error('feedback mail failed', e));
    }
    send(res, 201, { ok: true, type });
  },
});
