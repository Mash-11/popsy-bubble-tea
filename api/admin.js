// Popsy dashboard API. Everything here needs an admin session
// (an email in ADMIN_EMAILS, or a user promoted to admin from the dashboard).
//
// GET   /api/admin?action=stats&days=30     KPIs and chart data
// GET   /api/admin?action=orders&status=    orders list
// PATCH /api/admin?action=orders            { ref, status }
// GET   /api/admin?action=export            orders CSV
// GET   /api/admin?action=users&q=          users list
// POST  /api/admin?action=users             { email, name, phone, role, notify }
// PATCH /api/admin?action=users             { id, role?, disabled?, name?, phone? }
// GET   /api/admin?action=feedback&type=&status=
// PATCH /api/admin?action=feedback          { id, status?, reply? }
// GET   /api/admin?action=promos
// POST  /api/admin?action=promos            create a promo code
// PATCH /api/admin?action=promos            { id, active?, maxUses?, expiresAt? }
import { db } from './_lib/db.js';
import { Order, User, Feedback, Promo } from './_lib/models.js';
import { handler, send, readJson, query, HttpError, isEmail, clean } from './_lib/http.js';
import { requireUser, isAdmin, ownerEmails } from './_lib/session.js';
import { sendMail, layout, esc } from './_lib/mail.js';

const STATUSES = ['pending_payment', 'paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered', 'cancelled', 'failed'];
const COUNTED = ['paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered'];
const TZ = 'Africa/Accra';
const DAY = 24 * 3600 * 1000;

async function requireAdmin(req) {
  await db();
  const user = await requireUser(req);
  if (!isAdmin(user)) throw new HttpError(403, 'Admins only.');
  return user;
}

const net = { $subtract: ['$total', { $ifNull: ['$processingFee', 0] }] };

async function topFlavours(since) {
  return Order.aggregate([
    { $match: { createdAt: { $gte: since }, status: { $in: COUNTED } } },
    { $unwind: '$lines' },
    { $match: { 'lines.kind': { $ne: 'bite' } } },
    { $group: { _id: '$lines.name', qty: { $sum: '$lines.qty' }, revenue: { $sum: '$lines.lineTotal' } } },
    { $sort: { qty: -1, revenue: -1 } },
    { $limit: 10 },
    { $project: { _id: 0, name: '$_id', qty: 1, revenue: 1 } },
  ]);
}

function userRow(u, orders = {}) {
  return {
    id: u._id.toString(), email: u.email, name: u.name || '', phone: u.phone || '',
    role: ownerEmails().includes(u.email) ? 'owner' : u.role || 'customer',
    disabled: Boolean(u.disabled), google: Boolean(u.googleId), verified: Boolean(u.emailVerified),
    createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    orders: orders.count || 0, spent: orders.spent || 0,
  };
}

export default handler({
  async 'GET stats'(req, res) {
    await requireAdmin(req);
    const days = Math.min(365, Math.max(1, Number(query(req).get('days')) || 30));
    const now = Date.now();
    const since = new Date(now - days * DAY);
    const prevSince = new Date(now - 2 * days * DAY);
    const match = { createdAt: { $gte: since }, status: { $in: COUNTED } };

    const [
      [kpi], [prevKpi], daily, zones, sizes, methods, hours, customers,
      week, month, inRange, usersTotal, usersNew, signupsDaily, [rating], openIssues, live,
    ] = await Promise.all([
      Order.aggregate([{ $match: match }, { $group: { _id: null, revenue: { $sum: net }, orders: { $sum: 1 }, cups: { $sum: { $sum: '$lines.qty' } }, delivery: { $sum: '$deliveryFee' } } }]),
      Order.aggregate([{ $match: { createdAt: { $gte: prevSince, $lt: since }, status: { $in: COUNTED } } }, { $group: { _id: null, revenue: { $sum: net }, orders: { $sum: 1 } } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, revenue: { $sum: net }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: '$zone.name', orders: { $sum: 1 }, revenue: { $sum: net } } }, { $sort: { orders: -1 } }, { $limit: 12 }]),
      Order.aggregate([{ $match: match }, { $unwind: '$lines' }, { $group: { _id: '$lines.sizeLabel', qty: { $sum: '$lines.qty' } } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: '$method', orders: { $sum: 1 }, revenue: { $sum: net } } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: { $hour: { date: '$createdAt', timezone: TZ } }, orders: { $sum: 1 } } }]),
      Order.aggregate([{ $match: match }, { $group: { _id: '$customer.phone', n: { $sum: 1 } } }, { $group: { _id: null, unique: { $sum: 1 }, repeat: { $sum: { $cond: [{ $gt: ['$n', 1] }, 1, 0] } } } }]),
      topFlavours(new Date(now - 7 * DAY)),
      topFlavours(new Date(now - 30 * DAY)),
      topFlavours(since),
      User.countDocuments({}),
      User.countDocuments({ createdAt: { $gte: since } }),
      User.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Feedback.aggregate([{ $match: { type: 'review', status: { $ne: 'hidden' } } }, { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }]),
      Feedback.countDocuments({ type: { $ne: 'review' }, status: 'new' }),
      Order.aggregate([{ $match: { status: { $in: ['paid', 'pay_on_delivery', 'preparing', 'out_for_delivery'] } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);

    // fill every day in range so the chart has no gaps
    const byDay = Object.fromEntries(daily.map((d) => [d._id, d]));
    const signByDay = Object.fromEntries(signupsDaily.map((d) => [d._id, d.n]));
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const key = new Date(now - i * DAY).toISOString().slice(0, 10); // Accra is UTC+0
      series.push({ day: key, revenue: byDay[key]?.revenue || 0, orders: byDay[key]?.orders || 0, signups: signByDay[key] || 0 });
    }
    const hourly = Array.from({ length: 24 }, (_, h) => hours.find((x) => x._id === h)?.orders || 0);
    const k = kpi || { revenue: 0, orders: 0, cups: 0, delivery: 0 };

    send(res, 200, {
      days,
      kpis: {
        revenue: k.revenue, orders: k.orders, cups: k.cups, deliveryFees: k.delivery,
        aov: k.orders ? k.revenue / k.orders : 0,
        prevRevenue: prevKpi?.revenue || 0, prevOrders: prevKpi?.orders || 0,
        customers: customers[0]?.unique || 0, repeatCustomers: customers[0]?.repeat || 0,
        usersTotal, usersNew,
        rating: rating ? Math.round(rating.avg * 10) / 10 : 0, reviews: rating?.count || 0,
        openIssues,
      },
      live: Object.fromEntries(live.map((l) => [l._id, l.n])),
      series, hourly,
      zones: zones.map((z) => ({ name: z._id || 'Unknown', orders: z.orders, revenue: z.revenue })),
      sizes: sizes.map((s) => ({ name: s._id, qty: s.qty })),
      methods: methods.map((m) => ({ name: m._id === 'paystack' ? 'Paystack' : 'Pay on delivery', orders: m.orders, revenue: m.revenue })),
      flavours: { week, month, range: inRange },
    });
  },

  async 'GET orders'(req, res) {
    await requireAdmin(req);
    const q = query(req);
    const status = q.get('status');
    const filter = status && STATUSES.includes(status) ? { status } : { status: { $ne: 'pending_payment' } };
    const search = clean(q.get('q'), 60);
    if (search) filter.$or = [{ ref: new RegExp(search.replace(/[^\w-]/g, ''), 'i') }, { 'customer.phone': new RegExp(search.replace(/\D/g, '') || '^$') }, { 'customer.name': new RegExp(search.replace(/[^\w\s]/g, ''), 'i') }];
    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(Math.min(500, Number(q.get('limit')) || 200)).lean();
    send(res, 200, { orders, statuses: STATUSES });
  },

  async 'PATCH orders'(req, res) {
    const { ref, status } = await readJson(req);
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    await requireAdmin(req);
    const order = await Order.findOneAndUpdate({ ref }, { $set: { status } }, { returnDocument: 'after' }).lean();
    if (!order) throw new HttpError(404, 'Order not found.');
    send(res, 200, { order });
  },

  async 'GET export'(req, res) {
    await requireAdmin(req);
    const orders = await Order.find({ status: { $in: COUNTED } }).sort({ createdAt: -1 }).limit(5000).lean();
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Ref', 'Status', 'Method', 'Items', 'Zone', 'Subtotal', 'Promo', 'Discount', 'Delivery', 'Paystack fee', 'Total', 'Customer', 'Phone', 'Email', 'Address', 'Notes']];
    orders.forEach((o) => rows.push([
      new Date(o.createdAt).toISOString(), o.ref, o.status, o.method,
      o.lines.map((l) => `${l.qty}x ${l.name} (${l.sizeLabel})`).join('; '),
      o.zone?.name, o.subtotal, o.promoCode || '', o.discount || 0, o.deliveryFee, o.processingFee, o.total,
      o.customer?.name, o.customer?.phone, o.customer?.email, o.customer?.address, o.customer?.notes,
    ]));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="popsy-orders-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.end(rows.map((r) => r.map(cell).join(',')).join('\n'));
  },

  async 'GET users'(req, res) {
    await requireAdmin(req);
    const q = clean(query(req).get('q'), 60);
    const filter = q ? { $or: [{ email: new RegExp(q.replace(/[^\w@.+-]/g, ''), 'i') }, { name: new RegExp(q.replace(/[^\w\s]/g, ''), 'i') }, { phone: new RegExp(q.replace(/\D/g, '') || '^$') }] } : {};
    const users = await User.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    const stats = await Order.aggregate([
      { $match: { user: { $in: users.map((u) => u._id) }, status: { $in: COUNTED } } },
      { $group: { _id: '$user', count: { $sum: 1 }, spent: { $sum: '$total' } } },
    ]);
    const byUser = Object.fromEntries(stats.map((s) => [s._id.toString(), s]));
    send(res, 200, { users: users.map((u) => userRow(u, byUser[u._id.toString()])) });
  },

  async 'POST users'(req, res) {
    const admin = await requireAdmin(req);
    const b = await readJson(req);
    const email = clean(b.email, 254).toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email.');
    if (await User.exists({ email })) throw new HttpError(409, 'A user with that email already exists.');
    const phone = clean(b.phone, 20);
    if (phone && !/^\+?[0-9\s-]{9,15}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number.');
    const user = await User.create({
      email, name: clean(b.name, 80), phone, role: b.role === 'admin' ? 'admin' : 'customer',
      emailVerified: false, createdBy: admin.email,
    });
    if (b.notify !== false) {
      const app = process.env.APP_URL || '';
      await sendMail({
        to: email,
        subject: 'Your Popsy Bubble Tea account is ready',
        html: layout('Akwaaba to Popsy 🧋', `<p style="margin:0 0 16px">Hi ${esc(user.name || 'there')}, an account has been created for you${user.role === 'admin' ? ' with access to the Popsy dashboard' : ''}.</p>
          <p style="margin:0 0 20px">Sign in with this email and we'll send you a 6-digit code. No password needed.</p>
          ${app ? `<a href="${esc(app)}/account.html" style="background:#22110b;color:#fff6e5;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">Sign in</a>` : ''}`),
      }).catch((e) => console.error('welcome mail failed', e));
    }
    send(res, 201, { user: userRow(user.toObject()) });
  },

  async 'PATCH users'(req, res) {
    const admin = await requireAdmin(req);
    const b = await readJson(req);
    const user = await User.findById(b.id);
    if (!user) throw new HttpError(404, 'User not found.');
    const isOwner = ownerEmails().includes(user.email);
    if ('role' in b) {
      if (isOwner) throw new HttpError(400, 'Owners are set in ADMIN_EMAILS and can’t be changed here.');
      user.role = b.role === 'admin' ? 'admin' : 'customer';
    }
    if ('disabled' in b) {
      if (isOwner || user._id.equals(admin._id)) throw new HttpError(400, 'You can’t disable this account.');
      user.disabled = Boolean(b.disabled);
    }
    if ('name' in b) user.name = clean(b.name, 80);
    if ('phone' in b) user.phone = clean(b.phone, 20);
    await user.save();
    send(res, 200, { user: userRow(user.toObject()) });
  },

  async 'GET promos'(req, res) {
    await requireAdmin(req);
    const promos = await Promo.find({}).sort({ createdAt: -1 }).lean();
    const totals = await Order.aggregate([
      { $match: { promoCode: { $in: promos.map((p) => p.code) }, promoCounted: true, status: { $in: COUNTED } } },
      { $group: { _id: '$promoCode', discount: { $sum: '$discount' }, revenue: { $sum: net } } },
    ]);
    const by = Object.fromEntries(totals.map((t) => [t._id, t]));
    send(res, 200, { promos: promos.map((p) => ({ ...p, id: p._id.toString(), discountGiven: by[p.code]?.discount || 0, revenue: by[p.code]?.revenue || 0 })) });
  },

  async 'POST promos'(req, res) {
    const admin = await requireAdmin(req);
    const b = await readJson(req);
    const code = String(b.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,24}$/.test(code)) throw new HttpError(400, 'Codes are 3–24 letters, numbers or dashes.');
    const type = b.type === 'fixed' ? 'fixed' : 'percent';
    const value = Number(b.value);
    if (!(value > 0)) throw new HttpError(400, 'Enter the discount amount.');
    if (type === 'percent' && value > 100) throw new HttpError(400, 'A percentage can’t be more than 100.');
    const num = (v) => (v === '' || v === null || v === undefined ? undefined : Number(v));
    const maxUses = num(b.maxUses);
    const perCustomer = num(b.perCustomer) ?? 1;
    const maxDiscount = num(b.maxDiscount);
    const minSubtotal = num(b.minSubtotal) ?? 0;
    if ([maxUses, perCustomer, maxDiscount, minSubtotal].some((v) => v !== undefined && (!Number.isFinite(v) || v < 0))) throw new HttpError(400, 'Limits must be positive numbers.');
    if (maxUses !== undefined && maxUses < 1) throw new HttpError(400, 'Total uses must be at least 1.');
    const expiresAt = b.expiresAt ? new Date(b.expiresAt) : undefined;
    const startsAt = b.startsAt ? new Date(b.startsAt) : undefined;
    if ((expiresAt && Number.isNaN(+expiresAt)) || (startsAt && Number.isNaN(+startsAt))) throw new HttpError(400, 'Check the dates.');
    if (expiresAt && expiresAt < new Date()) throw new HttpError(400, 'The expiry date is in the past.');
    if (await Promo.exists({ code })) throw new HttpError(409, 'That code already exists.');
    const promo = await Promo.create({
      code, type, value, maxUses, perCustomer: Math.max(1, Math.floor(perCustomer)), maxDiscount, minSubtotal,
      startsAt, expiresAt, description: clean(b.description, 140), createdBy: admin.email,
    });
    send(res, 201, { promo: { ...promo.toObject(), id: promo._id.toString() } });
  },

  async 'PATCH promos'(req, res) {
    await requireAdmin(req);
    const b = await readJson(req);
    const p = await Promo.findById(b.id);
    if (!p) throw new HttpError(404, 'Promo not found.');
    if ('active' in b) p.active = Boolean(b.active);
    if ('maxUses' in b) p.maxUses = b.maxUses ? Math.max(p.usedCount, Number(b.maxUses)) : undefined;
    if ('expiresAt' in b) p.expiresAt = b.expiresAt ? new Date(b.expiresAt) : undefined;
    await p.save();
    send(res, 200, { promo: { ...p.toObject(), id: p._id.toString() } });
  },

  async 'GET feedback'(req, res) {
    await requireAdmin(req);
    const q = query(req);
    const filter = {};
    if (['review', 'complaint', 'report', 'suggestion'].includes(q.get('type'))) filter.type = q.get('type');
    if (['new', 'approved', 'hidden', 'resolved'].includes(q.get('status'))) filter.status = q.get('status');
    const items = await Feedback.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    send(res, 200, { items });
  },

  async 'PATCH feedback'(req, res) {
    await requireAdmin(req);
    const b = await readJson(req);
    const fb = await Feedback.findById(b.id);
    if (!fb) throw new HttpError(404, 'Not found.');
    if (['new', 'approved', 'hidden', 'resolved'].includes(b.status)) fb.status = b.status;
    if ('reply' in b) fb.reply = clean(b.reply, 1000);
    await fb.save();
    send(res, 200, { item: fb.toObject() });
  },
});
