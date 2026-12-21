// GET  /api/paystack?action=verify&reference=POP-...   confirm a payment after checkout
// POST /api/paystack?action=webhook                     Paystack -> us (charge.success)
import crypto from 'node:crypto';
import { db } from './_lib/db.js';
import { Order } from './_lib/models.js';
import { handler, send, readRaw, readJson, query, HttpError, configError, rateLimit } from './_lib/http.js';
import { notifyOrder } from './_lib/notify.js';
import { redeemPromo } from './_lib/promo.js';

function secret() {
  const s = process.env.PAYSTACK_SECRET_KEY;
  if (!s) throw configError('Online payment (PAYSTACK_SECRET_KEY)');
  return s;
}

// Mark paid only if Paystack says success AND the amount/currency match the order.
async function settle(tx) {
  if (!tx || tx.status !== 'success') return null;
  const order = await Order.findOne({ ref: tx.reference });
  if (!order) return null;
  const expected = Math.round(order.total * 100);
  if (tx.currency !== 'GHS' || Number(tx.amount) < expected) {
    console.error('amount mismatch', tx.reference, tx.amount, expected);
    return order;
  }
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: 'pending_payment' },
    { $set: { status: 'paid', 'paystack.channel': tx.channel, 'paystack.paidAt': tx.paid_at ? new Date(tx.paid_at) : new Date(), 'paystack.amountPaid': tx.amount / 100 } },
    { returnDocument: 'after' },
  );
  if (updated) {
    await redeemPromo(updated).catch((e) => console.error('promo redeem failed', e));
    await notifyOrder(updated._id);
  }
  return updated || order;
}

export default handler({
  // Some networks (Telecel) send the customer a one-time code before the prompt.
  async 'POST otp'(req, res) {
    const body = await readJson(req);
    const reference = String(body.reference || '');
    const otp = String(body.otp || '').replace(/\D/g, '');
    if (!/^POP-[A-Z0-9]+$/.test(reference) || otp.length < 4) throw new HttpError(400, 'Enter the code sent to your phone.');
    await db();
    await rateLimit(`otp:${reference}`, 6, 600);
    const r = await fetch('https://api.paystack.co/charge/submit_otp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ otp, reference }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !data.status) throw new HttpError(400, data.message || 'That code did not work. Try again.');
    if (data.data?.status === 'success') await settle(data.data);
    send(res, 200, { status: data.data?.status, message: data.data?.display_text || data.message });
  },

  async 'GET verify'(req, res) {
    const reference = String(query(req).get('reference') || '');
    if (!/^POP-[A-Z0-9]+$/.test(reference)) throw new HttpError(400, 'Bad reference');
    await db();
    const existing = await Order.findOne({ ref: reference });
    if (!existing) throw new HttpError(404, 'Order not found');
    if (existing.status !== 'pending_payment' && existing.status !== 'failed') {
      return send(res, 200, { ref: existing.ref, status: existing.status === 'cancelled' ? 'cancelled' : 'paid' });
    }
    const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret()}` } });
    const data = await r.json().catch(() => ({}));
    const order = await settle(data.data);
    const tx = data.data?.status;
    send(res, 200, { ref: reference, status: order?.status === 'paid' ? 'paid' : tx === 'failed' || tx === 'reversed' ? 'failed' : 'pending', message: data.data?.gateway_response });
  },

  async 'POST webhook'(req, res) {
    const raw = await readRaw(req);
    const sig = String(req.headers['x-paystack-signature'] || '');
    const expected = crypto.createHmac('sha512', secret()).update(raw).digest('hex');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new HttpError(401, 'Bad signature');
    }
    const event = JSON.parse(raw);
    if (event.event === 'charge.success') {
      await db();
      await settle(event.data);
    }
    send(res, 200, { received: true });
  },
});
