// ─────────────────────────────────────────────────────────────
//  SITE CONTENT: contact, socials, videos, photos.
//  Drop files into /public/assets/... and point to them here.
// ─────────────────────────────────────────────────────────────

export const BRAND = {
  name: 'Popsy Bubble Tea',
  tagline: 'Sip, Smile, Repeat',
  // WhatsApp that receives pay-on-delivery orders. International format, digits only.
  // Presentation number for now; switch to Popsy's own (233272542156) when they're on board.
  whatsapp: import.meta.env.VITE_WHATSAPP_NUMBER || '233539538515',
  // Popsy's call line from their flyers.
  phoneDisplay: '0272 542 156',
  email: import.meta.env.VITE_CONTACT_EMAIL || '', // shown in the footer once set
  location: 'Lienda Ville, Afrifa Junction, Ayeduase (KNUST), Kumasi',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=6.675288,-1.553234',
  coords: { lat: 6.675288, lng: -1.553234 }, // plus code 6CRWMCGW+4P6 (Afrifa Junction bus stop)
  hours: 'Open every day · 11am to 5am',
  logo: '/assets/img/logo.svg',
  socials: {
    tiktok: 'https://www.tiktok.com/@popsybubbletea',
    instagram: 'https://www.instagram.com/popsy.bubbletea/',
    snapchat: 'https://www.snapchat.com/add/popsybubbletea',
  },
};

// Official jingle. Put the file at /public/assets/audio/jingle.mp3.
// If the file is missing the site plays a built-in synth loop instead.
export const JINGLE_SRC = '/assets/audio/jingle.mp3';

// The motion-graphic menu (by Ahyensode). Save the IG video as an mp4 here.
// Until it exists, an animated menu built from the real flavour list plays instead.
export const MOTION_MENU_VIDEO = '/assets/video/motion-menu.mp4';
export const MOTION_MENU_POSTER = '/assets/img/motion-poster.jpg';

// Face of the brand.
export const AMBASSADOR = {
  name: 'Precious Cunningham',
  title: 'The face of Popsy',
  video: '', // optional vertical clip (e.g. /assets/video/precious.mp4); the photo carousel shows until it exists
  photos: [1, 2, 3, 4, 5, 6].map((n) => `/assets/img/precious-${n}.webp`),
  quote: 'Good taste deserves a good shot.',
  favourite: 'chocolate', // the drink in her shoot (looks like chocolate/caramel): confirm
  credit: { name: 'Philip Artman Media', url: 'https://www.tiktok.com/@philip.artman.media' },
};

// Creator reviews wall.
// Two ways to add a review:
//   { type: 'video', src: '/assets/video/review-1.mp4', ... }   ← best look, autoplays muted, tap to unmute
//   { type: 'tiktok', id: '7469501234567890123', ... }          ← official TikTok embed player
// The id is the long number at the end of a TikTok video URL.
// The handles below came from TikTok search results for Popsy. Paste the real video ids or mp4s.
export const REVIEWS = [
  { type: 'tiktok', id: '7479380047279787269', creator: 'Miss Luuu', handle: '@miss_luuu', caption: 'A new boba spot in Kumasi? Honest review 🧋', link: 'https://www.tiktok.com/@miss_luuu/video/7479380047279787269' },
  { type: 'tiktok', id: '7483640374855060741', creator: 'Nana Achiaa', handle: '@nanaachiaa22110', caption: 'Best boba on KNUST campus so far 📍 Afrifa Junction', link: 'https://www.tiktok.com/@nanaachiaa22110/video/7483640374855060741' },
  { type: 'tiktok', id: '7491994953665498374', creator: 'Marilyn', handle: '@marilyn832', caption: 'Best and affordable boba spots in Kumasi', link: 'https://www.tiktok.com/@marilyn832/video/7491994953665498374' },
];

// "Vibes" reel: the shop's own Instagram videos.
export const VIBES = [
  { src: '', poster: '/assets/img/precious-2.webp', label: 'Sip' },
  { src: '', poster: '/assets/img/precious-5.webp', label: 'Smile' },
  { src: '', poster: '/assets/img/precious-4.webp', label: 'Repeat' },
  { src: '', poster: '/assets/img/precious-1.webp', label: 'Pop' },
];
