import { configError } from './http.js';
import nodemailer from 'nodemailer';

let transport;
function getTransport() {
  if (transport) return transport;
  const { SMTP_HOST = 'smtp.gmail.com', SMTP_PORT = '465', SMTP_USER, SMTP_PASS } = process.env;
  // Local dev without SMTP: print emails to the terminal instead of sending.
  if (process.env.MAIL_TRANSPORT === 'console') {
    transport = {
      sendMail: async (m) => {
        console.log(`\n📧 To: ${m.to}\n   Subject: ${m.subject}\n   ${m.text || '(html only)'}\n`);
        return { messageId: 'console' };
      },
    };
    return transport;
  }
  if (!SMTP_USER || !SMTP_PASS) throw configError('Email (SMTP_USER / SMTP_PASS)');
  transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transport;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cedi = (n) => `GH₵${Number(n).toFixed(2).replace(/\.00$/, '')}`;

export function layout(title, inner) {
  return `<!doctype html><html><body style="margin:0;background:#fff6e5;font-family:Arial,Helvetica,sans-serif;color:#22110b">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
  <table width="100%" style="max-width:520px;background:#ffffff;border-radius:20px;overflow:hidden" cellpadding="0" cellspacing="0">
    <tr><td style="background:#ffc21a;padding:22px 28px;font-weight:900;font-size:22px;letter-spacing:-.5px">Popsy Bubble Tea</td></tr>
    <tr><td style="padding:28px">
      <h1 style="margin:0 0 16px;font-size:22px">${esc(title)}</h1>
      ${inner}
    </td></tr>
    <tr><td style="padding:16px 28px;background:#22110b;color:#fff6e5;font-size:12px">Sip, Smile, Repeat · Afrifa Junction, KNUST, Kumasi</td></tr>
  </table></td></tr></table></body></html>`;
}

export async function sendMail({ to, subject, html, text, replyTo }) {
  const from = process.env.MAIL_FROM || `Popsy Bubble Tea <${process.env.SMTP_USER || 'no-reply@popsy.local'}>`;
  return getTransport().sendMail({ from, to, subject, html, text, replyTo });
}

export function otpEmail(code) {
  return layout('Your Popsy login code', `
    <p style="margin:0 0 18px">Use this code to sign in. It expires in 10 minutes.</p>
    <div style="font-size:36px;font-weight:900;letter-spacing:10px;background:#fff6e5;border-radius:14px;padding:18px;text-align:center">${esc(code)}</div>
    <p style="margin:18px 0 0;font-size:13px;color:#7a6a60">If you didn't ask for this, you can ignore this email.</p>`);
}

export function orderTable(order) {
  const rows = order.lines.map((l) => `<tr><td style="padding:6px 0">${l.qty}× ${esc(l.name)} <span style="color:#7a6a60">(${esc(l.sizeLabel)})</span></td><td align="right">${cedi(l.lineTotal)}</td></tr>`).join('');
  const disc = order.discount ? `<tr><td style="padding:4px 0;color:#1a7f37">Promo ${esc(order.promoCode)}</td><td align="right" style="color:#1a7f37">−${cedi(order.discount)}</td></tr>` : '';
  const fee = order.processingFee ? `<tr><td style="padding:4px 0;color:#7a6a60">Paystack fee</td><td align="right">${cedi(order.processingFee)}</td></tr>` : '';
  return `<table width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">${rows}
    <tr><td colspan="2" style="border-top:1px dashed #ddd;padding-top:6px"></td></tr>
    <tr><td style="padding:4px 0;color:#7a6a60">Subtotal</td><td align="right">${cedi(order.subtotal)}</td></tr>
    <tr><td style="padding:4px 0;color:#7a6a60">Delivery (${esc(order.zone?.name)})</td><td align="right">${cedi(order.deliveryFee)}</td></tr>
    ${disc}
    ${fee}
    <tr><td style="padding:8px 0;font-weight:900">Total</td><td align="right" style="font-weight:900">${cedi(order.total)}</td></tr>
  </table>`;
}
