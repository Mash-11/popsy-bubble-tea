// POST /api/orders           create an order (Paystack or pay on delivery)
// GET  /api/orders           the logged-in user's orders
import crypto from 'node:crypto';
import { db } from './_lib/db.js';
import { Order } from './_lib/models.js';
import { handler, send, readJson, query, HttpError, rateLimit, clientIp, isEmail, clean, configError } from './_lib/http.js';
import { currentUser, requireUser } from './_lib/session.js';
import { checkTurnstile } from './_lib/turnstile.js';
import { notifyOrder, whatsappNumber, whatsappOrderText } from './_lib/notify.js';
import { priceOrder, momoNetwork, momoLocal, MOMO_NAMES } from '../shared/store.js';
import { findPromo, promoPublic, redeemPromo } from './_lib/promo.js';

const newRef = () => `POP-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

const digits = (p) => String(p || '').replace(/\D/g, '').slice(-9);

export default handler({
  // Public order tracking: needs the order reference and the phone used on the order.
  async 'GET track'(req, res) {
    const q = query(req);
    const ref = String(q.get('ref') || '').trim().toUpperCase();
    const phone = digits(q.get('phone'));
    if (!/^POP-[A-Z0-9]+$/.test(ref) || phone.length < 9) throw new HttpError(400, 'Enter your order number and phone number.');
    await db();
    await rateLimit(`track:${clientIp(req)}`, 30, 600);
    await checkTurnstile(q.get('ts'), clientIp(req)); // stops bots guessing order numbers
    const o = await Order.findOne({ ref }).lean();
    if (!o || digits(o.customer?.phone) !== phone) throw new HttpError(404, "We couldn't find that order. Check the number and phone.");
    send(res, 200, {
      order: { ref: o.ref, status: o.status, method: o.method, total: o.total, zone: o.zone?.name, lines: o.lines.map((l) => ({ qty: l.qty, name: l.name, sizeLabel: l.sizeLabel })), createdAt: o.createdAt, updatedAt: o.updatedAt },
    });
  },

  // Check a promo code before checkout: /api/orders?action=promo&code=&subtotal=&phone=
  async 'GET promo'(req, res) {
    const q = query(req);
    await db();
    await rateLimit(`promo:${clientIp(req)}`, 30, 600);
    const promo = await findPromo(q.get('code'), { subtotal: Number(q.get('subtotal')) || 0, phone: q.get('phone') || undefined });
    if (!promo) throw new HttpError(400, 'Enter a code.');
    send(res, 200, { promo: promoPublic(promo) });
  },

  async GET(req, res) {
    await db();
    const user = await requireUser(req);
    const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 }).limit(50).lean();
    send(res, 200, {
      orders: orders.map((o) => ({ ref: o.ref, status: o.status, method: o.method, total: o.total, lines: o.lines, zone: o.zone?.name, createdAt: o.createdAt })),
    });
  },

  async POST(req, res) {
    const body = await readJson(req);
    const ip = clientIp(req);
    await checkTurnstile(body.turnstileToken, ip);

    const method = body.method === 'paystack' ? 'paystack' : 'delivery';
    let quote;
    try {
      quote = priceOrder({ items: body.items, zoneId: body.zoneId, method });
    } catch (e) {
      throw new HttpError(400, e.message);
    }
    await db();
    let promo = null;
    if (body.promoCode) {
      promo = await findPromo(body.promoCode, { subtotal: quote.drinksSubtotal, phone: body.customer?.phone });
      quote = priceOrder({ items: body.items, zoneId: body.zoneId, method, promo: promoPublic(promo) });
    }

    const c = body.customer || {};
    const customer = {
      name: clean(c.name, 80),
      phone: clean(c.phone, 20),
      email: clean(c.email, 254).toLowerCase(),
      address: clean(c.address, 200),
      notes: clean(c.notes, 400),
    };
    if (customer.name.length < 2) throw new HttpError(400, 'Add your name.');
    if (!/^\+?[0-9\s-]{9,15}$/.test(customer.phone)) throw new HttpError(400, 'Add a valid phone number.');
    if (customer.email && !isEmail(customer.email)) throw new HttpError(400, 'That email looks off.');
    if (method === 'paystack' && !customer.email) throw new HttpError(400, 'Paystack needs an email for your receipt.');
    if (quote.zone.id !== 'pickup' && customer.address.length < 3) throw new HttpError(400, 'Tell the rider where exactly to come.');

    await rateLimit(`order:${ip}`, 15, 3600);
    const user = await currentUser(req);

    const order = await Order.create({
      ref: newRef(),
      user: user?._id,
      method,
      status: method === 'paystack' ? 'pending_payment' : 'pay_on_delivery',
      lines: quote.lines,
      zone: { id: quote.zone.id, name: quote.zone.name, fee: quote.zone.fee },
      subtotal: quote.subtotal,
      deliveryFee: quote.deliveryFee,
      processingFee: quote.processingFee,
      discount: quote.discount,
      promoCode: quote.promoCode,
      total: quote.total,
      customer,
      ip,
    });

    if (method === 'delivery') {
      if (order.promoCode && !(await redeemPromo(order))) {
        // the last use went to someone else a moment ago: honour the price shown, just log it
        console.warn('promo over limit', order.promoCode, order.ref);
      }
      await notifyOrder(order._id);
      const whatsappUrl = `https://wa.me/${whatsappNumber()}?text=${encodeURIComponent(whatsappOrderText(order))}`;
      return send(res, 201, { ref: order.ref, total: order.total, whatsappUrl });
    }

    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw configError('Online payment (PAYSTACK_SECRET_KEY)');

    // Mobile money: charge directly so the approval prompt lands on the customer's phone.
    if (body.channel === 'momo') {
      const momoPhone = momoLocal(body.momoPhone || customer.phone);
      const provider = momoNetwork(momoPhone);
      if (!provider) {
        order.status = 'failed';
        await order.save();
        throw new HttpError(400, 'Use an MTN, Telecel or AT mobile money number.');
      }
      const r = await fetch('https://api.paystack.co/charge', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: customer.email,
          amount: Math.round(order.total * 100),
          currency: 'GHS',
          reference: order.ref,
          mobile_money: { phone: momoPhone, provider },
          metadata: { order_ref: order.ref, customer: customer.name, phone: customer.phone, zone: quote.zone.name },
        }),
      }).catch(() => null);
      const data = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok || !data.status) {
        order.status = 'failed';
        await order.save();
        console.error('paystack momo charge failed', data);
        throw new HttpError(502, data.message || 'Could not reach your mobile money. Try again or pay by card.');
      }
      order.paystack = { reference: order.ref, channel: 'mobile_money', momoProvider: provider };
      await order.save();
      return send(res, 201, {
        ref: order.ref,
        total: order.total,
        momo: { status: data.data?.status, message: data.data?.display_text || data.message, network: MOMO_NAMES[provider], phone: momoPhone },
      });
    }

    const appUrl = process.env.APP_URL || `https://${req.headers.host}`;
    const r = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: customer.email,
        amount: Math.round(order.total * 100), // pesewas
        currency: 'GHS',
        reference: order.ref,
        callback_url: `${appUrl}/`,
        channels: ['card', 'mobile_money', 'bank'],
        metadata: {
          order_ref: order.ref,
          custom_fields: [
            { display_name: 'Customer', variable_name: 'customer', value: customer.name },
            { display_name: 'Phone', variable_name: 'phone', value: customer.phone },
            { display_name: 'Delivery', variable_name: 'zone', value: quote.zone.name },
          ],
        },
      }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !data.status) {
      order.status = 'failed';
      await order.save();
      console.error('paystack init failed', data);
      throw new HttpError(502, 'Could not start payment. Try again or choose pay on delivery.');
    }
    order.paystack = { reference: data.data.reference, accessCode: data.data.access_code };
    await order.save();
    send(res, 201, {
      ref: order.ref,
      total: order.total,
      paystack: { accessCode: data.data.access_code, authorizationUrl: data.data.authorization_url, reference: data.data.reference },
    });
  },
});
