// ─────────────────────────────────────────────────────────────
//  POPSY STORE CONFIG
//  One file for everything the business will want to change:
//  menu, sizes, prices, delivery zones and the Paystack fee.
//  Used by BOTH the website and the API, so prices are always
//  re-calculated on the server (customers can't edit them).
// ─────────────────────────────────────────────────────────────

export const CURRENCY = 'GHS';

// Sizes and prices in Ghana cedis.
export const SIZES = {
  medium: { label: 'Medium', price: 60 },
  large: { label: 'Large', price: 80 },
};

// Paystack's Ghana local-card / mobile-money fee.
// The customer covers it so Popsy receives the full amount.
export const PAYSTACK_FEE_RATE = 0.0195;

// Popsy's milky teas (from their menu board). Every flavour comes in Medium and Large.
// `color` drives the 3D can's liquid colour and the card theme.
export const MENU = [
  { id: 'brown-sugar', name: 'Brown Sugar', tagline: 'Tiger stripes and toasty pearls.', color: '#7a4127', accent: '#f3c58f', tag: 'New' },
  { id: 'custard', name: 'Custard', tagline: 'Thick, creamy, nostalgic.', color: '#f1c75b', accent: '#fff3c4', tag: 'New' },
  { id: 'caramel-lotus', name: 'Caramel Lotus', tagline: 'Biscoff vibes with caramel swirls.', color: '#c8823f', accent: '#ffe2bd' },
  { id: 'taro', name: 'Taro', tagline: 'Purple, nutty, a little bit extra.', color: '#9f7fd1', accent: '#efe4ff', tag: 'Fan fave' },
  { id: 'strawberry', name: 'Strawberry', tagline: 'Pink milk, sweet and fruity.', color: '#f0719a', accent: '#ffe0ea' },
  { id: 'blueberry', name: 'Blueberry', tagline: 'Lilac, tangy and smooth.', color: '#7f86d6', accent: '#e4e6ff' },
  { id: 'classic', name: 'Classic', tagline: 'The OG milk tea. Never misses.', color: '#b98a6a', accent: '#f6e3d3' },
  { id: 'caramel-delight', name: 'Caramel Delight', tagline: 'Caramel drizzle on caramel drizzle.', color: '#a8673a', accent: '#ffdcb8' },
  { id: 'chocolate', name: 'Chocolate', tagline: 'Rich cocoa, all the comfort.', color: '#5a3424', accent: '#e9cdbd' },
  { id: 'oreo', name: 'Oreo Milk', tagline: 'Crushed cookies, all the cream.', color: '#55525a', accent: '#ecebee', tag: 'Best seller' },
  { id: 'raspberry', name: 'Raspberry', tagline: 'Bright, berry, bold.', color: '#d9567f', accent: '#ffd6e2' },
  { id: 'banana', name: 'Banana', tagline: 'Banana milk energy.', color: '#ecd36a', accent: '#fff7cf' },
  { id: 'pineapple', name: 'Pineapple', tagline: 'Tropical sunshine in a cup.', color: '#f2b632', accent: '#fff0c2' },
  { id: 'malta-fresh', name: 'Malta Fresh', tagline: 'A Ghana twist. Malty and fizzy-sweet.', color: '#6b3a1e', accent: '#f0d2b4' },
  { id: 'matcha', name: 'Matcha', tagline: 'Earthy green, silky finish.', color: '#8fb36b', accent: '#e8f6dc' },
  { id: 'vanilla', name: 'Vanilla', tagline: 'Soft, sweet, simple.', color: '#efe0bf', accent: '#fffaf0' },
];

// On the menu board but not sold online yet (no prices confirmed).
export const PASTRIES = ['Waffles', 'Meat Pie', 'Spring Rolls', 'Cup Cakes'];
export const TOPPINGS = ['Cheese Foam', 'Lotus Crumbs & Sauce', 'Boba Pearls (Brown Sugar)', 'Whipped Cream', "Hershey's Caramel"];

// PLACEHOLDER DELIVERY ZONES AND FEES (GHS), around KNUST / Ayeduase, Kumasi.
// Update with Popsy's real figures before launch.
export const DELIVERY_ZONES = [
  { id: 'pickup', name: 'Pick up at the shop (Afrifa Junction)', fee: 0 },
  { id: 'ayeduase', name: 'Ayeduase', fee: 10 },
  { id: 'knust-campus', name: 'KNUST campus (halls)', fee: 10 },
  { id: 'bomso', name: 'Bomso', fee: 15 },
  { id: 'kotei', name: 'Kotei / Deduako', fee: 15 },
  { id: 'kentinkrono', name: 'Kentinkrono / Boadi', fee: 20 },
  { id: 'ayigya', name: 'Ayigya / Anloga', fee: 20 },
  { id: 'tech-junction', name: 'Tech Junction / Ahinsan', fee: 25 },
  { id: 'kumasi-central', name: 'Adum / Kejetia / Asafo', fee: 35 },
  { id: 'ahodwo', name: 'Ahodwo / Nhyiaeso / Danyame', fee: 40 },
  { id: 'other', name: 'Other area (we will call you)', fee: 45 },
];

export const MAX_QTY_PER_LINE = 20;

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Discount a promo gives on a drinks subtotal (delivery is never discounted).
 * promo: { type: 'percent' | 'fixed', value, maxDiscount?, minSubtotal? }
 */
export function promoDiscount(promo, subtotal) {
  if (!promo) return 0;
  if (promo.minSubtotal && subtotal < promo.minSubtotal) return 0;
  let d = promo.type === 'percent' ? (subtotal * promo.value) / 100 : promo.value;
  if (promo.type === 'percent' && promo.maxDiscount) d = Math.min(d, promo.maxDiscount);
  return round2(Math.max(0, Math.min(d, subtotal)));
}

/**
 * Price an order from raw client input. Throws on anything invalid.
 * items: [{ id, size, qty }]
 * method: 'paystack' | 'delivery' (pay on delivery via WhatsApp)
 * promo: a validated promo (server) or the preview the server returned (browser)
 */
export function priceOrder({ items, zoneId, method, promo }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Your cart is empty.');
  if (items.length > 30) throw new Error('Too many items in one order.');

  const lines = items.map((raw) => {
    const product = MENU.find((m) => m.id === raw.id);
    const size = SIZES[raw.size];
    const qty = Math.floor(Number(raw.qty));
    if (!product) throw new Error('Unknown drink in cart.');
    if (!size) throw new Error('Pick a size for every drink.');
    if (!(qty >= 1 && qty <= MAX_QTY_PER_LINE)) throw new Error('Invalid quantity.');
    return {
      id: product.id,
      name: product.name,
      size: raw.size,
      sizeLabel: size.label,
      unitPrice: size.price,
      qty,
      lineTotal: size.price * qty,
    };
  });

  const zone = DELIVERY_ZONES.find((z) => z.id === zoneId);
  if (!zone) throw new Error('Pick a delivery location.');

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const deliveryFee = zone.fee;
  const discount = promoDiscount(promo, subtotal);
  const base = round2(subtotal - discount + deliveryFee);

  // Gross-up so that after Paystack takes 1.95% Popsy still gets `base` in full.
  // base / (1 - rate) — not base * (1 + rate), which would leave Popsy slightly short.
  let processingFee = 0;
  if (method === 'paystack') {
    const grossPesewas = Math.ceil((base * 100) / (1 - PAYSTACK_FEE_RATE));
    processingFee = round2(grossPesewas / 100 - base);
  }

  const total = round2(base + processingFee);
  return { lines, zone, subtotal, discount, promoCode: discount ? promo.code : undefined, deliveryFee, processingFee, total, currency: CURRENCY };
}
