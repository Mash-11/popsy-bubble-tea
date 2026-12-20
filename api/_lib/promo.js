import { Promo, Order } from './models.js';
import { HttpError } from './http.js';

const digits = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const LIVE = ['paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered'];

// Check a code for this customer and subtotal. Returns the promo document or throws with a clear reason.
export async function findPromo(code, { subtotal, phone } = {}) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return null;
  if (!/^[A-Z0-9-]{3,24}$/.test(c)) throw new HttpError(400, 'That code doesn’t exist.');
  const p = await Promo.findOne({ code: c });
  const now = new Date();
  if (!p || !p.active) throw new HttpError(400, 'That code doesn’t exist or has ended.');
  if (p.startsAt && p.startsAt > now) throw new HttpError(400, 'That code isn’t active yet.');
  if (p.expiresAt && p.expiresAt < now) throw new HttpError(400, 'That code has expired.');
  if (p.maxUses && p.usedCount >= p.maxUses) throw new HttpError(400, 'That code has been fully used up.');
  if (subtotal !== undefined && p.minSubtotal && subtotal < p.minSubtotal) throw new HttpError(400, `Spend at least GH₵${p.minSubtotal} on drinks to use this code.`);
  if (phone && p.perCustomer) {
    const used = await Order.countDocuments({ promoCode: p.code, promoCounted: true, status: { $in: LIVE }, 'customer.phone': new RegExp(`${digits(phone)}$`) });
    if (used >= p.perCustomer) throw new HttpError(400, 'You’ve already used this code.');
  }
  return p;
}

export const promoPublic = (p) => p && ({ code: p.code, type: p.type, value: p.value, maxDiscount: p.maxDiscount || undefined, minSubtotal: p.minSubtotal || 0, description: p.description || '' });

// Count a redemption once the order is real (placed for pay on delivery, or paid).
// Atomic: never goes over maxUses even if two orders land at once.
export async function redeemPromo(order) {
  if (!order.promoCode || order.promoCounted) return true;
  const cond = { code: order.promoCode };
  const p = await Promo.findOne(cond).lean();
  if (!p) return false;
  if (p.maxUses) cond.usedCount = { $lt: p.maxUses };
  const ok = await Promo.updateOne(cond, { $inc: { usedCount: 1 } });
  if (!ok.modifiedCount) return false;
  await Order.updateOne({ _id: order._id }, { $set: { promoCounted: true } });
  return true;
}
