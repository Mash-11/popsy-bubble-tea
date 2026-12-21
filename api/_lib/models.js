import mongoose from 'mongoose';

const { Schema } = mongoose;

const photoSchema = new Schema({ url: String, publicId: String, createdAt: { type: Date, default: Date.now } }, { _id: true });

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  emailVerified: { type: Boolean, default: false },
  passwordHash: { type: String, select: false }, // bcrypt
  googleId: { type: String, index: true, sparse: true },
  name: { type: String, trim: true, maxlength: 80 },
  phone: { type: String, trim: true, maxlength: 20 },
  address: { type: String, trim: true, maxlength: 200 },
  zone: { type: String, trim: true, maxlength: 40 },
  bio: { type: String, trim: true, maxlength: 280 },
  avatar: { url: String, publicId: String },
  photos: { type: [photoSchema], default: [] },
  favouriteDrink: { type: String, maxlength: 40 },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  disabled: { type: Boolean, default: false },
  createdBy: { type: String }, // admin email if created from the dashboard
  lastLoginAt: Date,
}, { timestamps: true });

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    email: this.email,
    emailVerified: this.emailVerified,
    hasPassword: Boolean(this.passwordHash),
    google: Boolean(this.googleId),
    name: this.name || '',
    phone: this.phone || '',
    address: this.address || '',
    zone: this.zone || '',
    bio: this.bio || '',
    avatar: this.avatar?.url || '',
    photos: (this.photos || []).map((p) => ({ id: p._id.toString(), url: p.url })),
    favouriteDrink: this.favouriteDrink || '',
    role: this.role || 'customer',
    createdAt: this.createdAt,
  };
};

const otpSchema = new Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  codeHash: { type: String, required: true },
  purpose: { type: String, enum: ['login', 'verify'], default: 'login' },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // TTL cleanup
}, { timestamps: true });

const rateSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

const lineSchema = new Schema({
  id: String, name: String, kind: String, size: String, sizeLabel: String, toppings: [String], unitPrice: Number, qty: Number, lineTotal: Number,
}, { _id: false });

const orderSchema = new Schema({
  ref: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  method: { type: String, enum: ['paystack', 'delivery'], required: true },
  status: {
    type: String,
    enum: ['pending_payment', 'paid', 'pay_on_delivery', 'preparing', 'out_for_delivery', 'delivered', 'cancelled', 'failed'],
    required: true,
    index: true,
  },
  lines: [lineSchema],
  zone: { id: String, name: String, fee: Number },
  subtotal: Number,
  deliveryFee: Number,
  processingFee: Number,
  discount: { type: Number, default: 0 },
  promoCode: { type: String, index: true, sparse: true },
  promoCounted: { type: Boolean, default: false },
  total: Number,
  currency: { type: String, default: 'GHS' },
  customer: {
    name: String, phone: String, email: String, address: String, notes: String,
  },
  paystack: { reference: String, accessCode: String, channel: String, momoProvider: String, paidAt: Date, amountPaid: Number },
  notifiedAt: Date,
  ip: String,
}, { timestamps: true });

// Reviews, complaints, reports and suggestions from customers.
const feedbackSchema = new Schema({
  type: { type: String, enum: ['review', 'complaint', 'report', 'suggestion'], required: true, index: true },
  rating: { type: Number, min: 1, max: 5 },
  flavour: String,
  message: { type: String, required: true, maxlength: 1500 },
  name: { type: String, maxlength: 80 },
  email: { type: String, maxlength: 254 },
  phone: { type: String, maxlength: 20 },
  orderRef: { type: String, maxlength: 30 },
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['new', 'approved', 'hidden', 'resolved'], default: 'new', index: true },
  reply: { type: String, maxlength: 1000 },
  ip: String,
}, { timestamps: true });

// Promo codes created from the dashboard.
const promoSchema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: { type: String, maxlength: 140 },
  type: { type: String, enum: ['percent', 'fixed'], required: true },
  value: { type: Number, required: true, min: 0 },
  maxDiscount: { type: Number, min: 0 }, // cap for percent codes (GHS)
  minSubtotal: { type: Number, min: 0, default: 0 },
  maxUses: { type: Number, min: 1 }, // total redemptions allowed (empty = unlimited)
  perCustomer: { type: Number, min: 1, default: 1 }, // per phone number
  usedCount: { type: Number, default: 0 },
  startsAt: Date,
  expiresAt: Date,
  active: { type: Boolean, default: true },
  createdBy: String,
}, { timestamps: true });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Otp = mongoose.models.Otp || mongoose.model('Otp', otpSchema);
export const RateLimit = mongoose.models.RateLimit || mongoose.model('RateLimit', rateSchema);
export const Feedback = mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema);
export const Promo = mongoose.models.Promo || mongoose.model('Promo', promoSchema);
export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
