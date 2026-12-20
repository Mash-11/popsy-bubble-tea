import { Order } from './models.js';
import { sendMail, layout, orderTable, esc, cedi } from './mail.js';

const statusLabel = { paid: 'PAID ONLINE (Paystack)', pay_on_delivery: 'PAY ON DELIVERY (collect cash/MoMo)' };

export function whatsappNumber() {
  return String(process.env.WHATSAPP_NUMBER || process.env.VITE_WHATSAPP_NUMBER || '233539538515').replace(/\D/g, '');
}

export function whatsappOrderText(order) {
  const lines = order.lines.map((l) => `• ${l.qty}× ${l.name} (${l.sizeLabel}) = ${cedi(l.lineTotal)}`).join('\n');
  const c = order.customer;
  return [
    `Hi Popsy! New order ${order.ref} 🧋`, '', lines, '',
    `Subtotal: ${cedi(order.subtotal)}`,
    `Delivery (${order.zone.name}): ${cedi(order.deliveryFee)}`,
    order.discount ? `Promo ${order.promoCode}: -${cedi(order.discount)}` : null,
    order.processingFee ? `Paystack fee: ${cedi(order.processingFee)}` : null,
    `Total: ${cedi(order.total)}`,
    `Payment: ${order.method === 'paystack' ? 'PAID online' : 'on delivery'}`, '',
    `Name: ${c.name}`, `Phone: ${c.phone}`, `Location: ${c.address || order.zone.name}`,
    c.notes ? `Notes: ${c.notes}` : null,
  ].filter((x) => x !== null).join('\n');
}

// Optional: push the order to the shop's WhatsApp through the WhatsApp Cloud API.
// Needs a Meta Business account. Free-form texts only deliver inside a 24h chat window,
// so for production you'd create an approved template. Skipped if not configured.
async function whatsappCloud(order) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NOTIFY_TO } = process.env;
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !WHATSAPP_NOTIFY_TO) return;
  await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: WHATSAPP_NOTIFY_TO, type: 'text', text: { body: whatsappOrderText(order) } }),
  });
}

// Send shop + customer notifications exactly once per order.
export async function notifyOrder(orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, notifiedAt: null }, { $set: { notifiedAt: new Date() } }, { returnDocument: 'after' });
  if (!order) return; // already notified
  const c = order.customer;
  const app = process.env.APP_URL || '';
  const tasks = [];

  if (process.env.ORDER_NOTIFY_EMAIL) {
    tasks.push(sendMail({
      to: process.env.ORDER_NOTIFY_EMAIL,
      replyTo: c.email || undefined,
      subject: `🧋 New order ${order.ref} · ${cedi(order.total)} · ${order.status === 'paid' ? 'PAID' : 'Pay on delivery'}`,
      html: layout(`New order ${order.ref}`, `
        <p style="margin:0 0 14px;font-weight:700;color:${order.status === 'paid' ? '#1a7f37' : '#c2410c'}">${statusLabel[order.status] || order.status}</p>
        ${orderTable(order)}
        <h3 style="margin:22px 0 8px;font-size:16px">Deliver to</h3>
        <p style="margin:0;line-height:1.6">${esc(c.name)}<br/>📞 <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br/>📍 ${esc(order.zone?.name)}${c.address ? ` · ${esc(c.address)}` : ''}${c.notes ? `<br/>📝 ${esc(c.notes)}` : ''}</p>
        ${app ? `<p style="margin:22px 0 0"><a href="${esc(app)}/popsy-dashboard" style="background:#22110b;color:#fff6e5;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:700">Open the Popsy dashboard</a></p>` : ''}`),
      text: whatsappOrderText(order),
    }));
  }

  if (c.email) {
    tasks.push(sendMail({
      to: c.email,
      subject: `Your Popsy order ${order.ref}`,
      html: layout('Thanks for your order! 🧋', `
        <p style="margin:0 0 16px">Hi ${esc(c.name.split(' ')[0])}, we've got your order and we're shaking it up. The rider will call <b>${esc(c.phone)}</b> when they're outside.</p>
        ${orderTable(order)}
        <p style="margin:18px 0 0;color:#7a6a60;font-size:13px">${order.method === 'paystack' ? 'Paid with Paystack.' : 'Pay the rider on delivery.'} Order reference: <b>${esc(order.ref)}</b></p>`),
    }));
  }

  tasks.push(whatsappCloud(order));
  const results = await Promise.allSettled(tasks);
  results.filter((r) => r.status === 'rejected').forEach((r) => console.error('notify failed', r.reason));
}
