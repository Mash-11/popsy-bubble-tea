// Orders dashboard for emails listed in ADMIN_EMAILS.
// GET   /api/admin?status=&limit=     list orders
// PATCH /api/admin                    { ref, status } update an order's status
import { db } from './_lib/db.js';
import { Order } from './_lib/models.js';
import { handler, send, readJson, query, HttpError } from './_lib/http.js';
import { requireUser, isAdmin } from './_lib/session.js';

const STATUSES = ['pending_payment', 'paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered', 'cancelled', 'failed'];

async function requireAdmin(req) {
  const user = await requireUser(req);
  if (!isAdmin(user)) throw new HttpError(403, 'Admins only.');
  return user;
}

export default handler({
  async GET(req, res) {
    await db();
    await requireAdmin(req);
    const q = query(req);
    const filter = {};
    const status = q.get('status');
    if (status && STATUSES.includes(status)) filter.status = status;
    else filter.status = { $ne: 'pending_payment' }; // hide abandoned checkouts by default
    const limit = Math.min(500, Number(q.get('limit')) || 200);
    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [today] = await Order.aggregate([
      { $match: { createdAt: { $gte: since }, status: { $in: ['paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered'] } } },
      { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: { $subtract: ['$total', { $ifNull: ['$processingFee', 0] }] } } } },
    ]);
    send(res, 200, { orders, statuses: STATUSES, last24h: today || { count: 0, revenue: 0 } });
  },

  async PATCH(req, res) {
    const { ref, status } = await readJson(req);
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    await db();
    await requireAdmin(req);
    const order = await Order.findOneAndUpdate({ ref }, { $set: { status } }, { returnDocument: 'after' }).lean();
    if (!order) throw new HttpError(404, 'Order not found.');
    send(res, 200, { order });
  },
});
