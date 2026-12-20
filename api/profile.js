// GET   /api/profile                     your profile
// PATCH /api/profile                     update name, phone, address, zone, bio, favourite drink
// POST  /api/profile?action=sign         signed Cloudinary upload params
// POST  /api/profile?action=avatar       save an uploaded image as your avatar
// POST  /api/profile?action=photo        add an uploaded image to your gallery
// DELETE /api/profile?action=photo&id=   remove a gallery photo
import { db } from './_lib/db.js';
import { handler, send, readJson, query, HttpError, rateLimit, clean } from './_lib/http.js';
import { requireUser, isAdmin } from './_lib/session.js';
import { getCloudinary } from './_lib/cloudinary.js';
import { DELIVERY_ZONES, MENU } from '../shared/store.js';

const MAX_PHOTOS = 12;
const folderFor = (user) => `popsy/users/${user._id}`;
const out = (user) => ({ user: { ...user.toPublic(), isAdmin: isAdmin(user) } });

// Only accept images that were uploaded to our Cloudinary account, inside this user's folder.
function checkUpload(user, { url, publicId }) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (typeof url !== 'string' || typeof publicId !== 'string') throw new HttpError(400, 'Missing upload.');
  if (!url.startsWith(`https://res.cloudinary.com/${cloud}/image/upload/`)) throw new HttpError(400, 'Invalid image URL.');
  if (!publicId.startsWith(`${folderFor(user)}/`)) throw new HttpError(400, 'Invalid image.');
  return { url, publicId };
}

export default handler({
  async GET(req, res) {
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    send(res, 200, out(user));
  },

  async PATCH(req, res) {
    const b = await readJson(req);
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    if ('name' in b) user.name = clean(b.name, 80);
    if ('phone' in b) {
      const phone = clean(b.phone, 20);
      if (phone && !/^\+?[0-9\s-]{9,15}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number.');
      user.phone = phone;
    }
    if ('address' in b) user.address = clean(b.address, 200);
    if ('zone' in b) user.zone = DELIVERY_ZONES.some((z) => z.id === b.zone) ? b.zone : '';
    if ('bio' in b) user.bio = clean(b.bio, 280);
    if ('favouriteDrink' in b) user.favouriteDrink = MENU.some((m) => m.id === b.favouriteDrink) ? b.favouriteDrink : '';
    await user.save();
    send(res, 200, out(user));
  },

  async 'POST sign'(req, res) {
    await db();
    const user = await requireUser(req);
    await rateLimit(`upload:${user._id}`, 40, 3600);
    const cloudinary = getCloudinary();
    const timestamp = Math.round(Date.now() / 1000);
    const params = { timestamp, folder: folderFor(user), allowed_formats: 'jpg,jpeg,png,webp,heic', transformation: 'c_limit,w_1600,h_1600' };
    const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
    send(res, 200, { ...params, signature, apiKey: process.env.CLOUDINARY_API_KEY, cloudName: process.env.CLOUDINARY_CLOUD_NAME });
  },

  async 'POST avatar'(req, res) {
    const b = await readJson(req);
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    const img = checkUpload(user, b);
    const old = user.avatar?.publicId;
    user.avatar = img;
    await user.save();
    if (old && old !== img.publicId) getCloudinary().uploader.destroy(old).catch(() => {});
    send(res, 200, out(user));
  },

  async 'POST photo'(req, res) {
    const b = await readJson(req);
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    if (user.photos.length >= MAX_PHOTOS) throw new HttpError(400, `You can keep up to ${MAX_PHOTOS} photos.`);
    user.photos.push(checkUpload(user, b));
    await user.save();
    send(res, 200, out(user));
  },

  async 'DELETE photo'(req, res) {
    const id = query(req).get('id');
    await db();
    const user = await requireUser(req, { select: '+passwordHash' });
    const photo = user.photos.id(id);
    if (!photo) throw new HttpError(404, 'Photo not found.');
    const { publicId } = photo;
    photo.deleteOne();
    await user.save();
    if (publicId) getCloudinary().uploader.destroy(publicId).catch(() => {});
    send(res, 200, out(user));
  },
});
