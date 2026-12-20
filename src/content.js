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
  video: '/assets/video/precious.mp4', // optional vertical clip; the photo carousel shows until it exists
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
  { type: 'video', src: '/assets/video/review-1.mp4', creator: 'Lonestarr', handle: '@the_lonestarrr', caption: 'Popsy Bubble Tea, Ayeduase 📌' },
  { type: 'video', src: '/assets/video/review-2.mp4', creator: 'Ewurama', handle: '@ewurama', caption: 'Popsy bubble tea 📍 Afrifa Junction' },
  { type: 'video', src: '/assets/video/review-3.mp4', creator: 'Mandy', handle: '@mandy', caption: '3am boba hunt in Kumasi 🤭' },
  { type: 'video', src: '/assets/video/review-4.mp4', creator: 'POPSY BOBA', handle: '@popsybubbletea', caption: 'POV: how to kidnap a Popsy lover' },
  { type: 'video', src: '/assets/video/review-5.mp4', creator: 'POPSY BOBA', handle: '@popsybubbletea', caption: 'When you let that one friend take a sip' },
  { type: 'video', src: '/assets/video/review-6.mp4', creator: 'Popsy Bubble Tea', handle: '@popsybubbletea', caption: 'Still serving the best boba in town' },
];

// "Vibes" reel: the shop's own Instagram videos.
export const VIBES = [
  { src: '/assets/video/vibe-1.mp4', poster: '/assets/img/precious-2.webp', label: 'Sip' },
  { src: '/assets/video/vibe-2.mp4', poster: '/assets/img/precious-5.webp', label: 'Smile' },
  { src: '/assets/video/vibe-3.mp4', poster: '/assets/img/precious-4.webp', label: 'Repeat' },
  { src: '/assets/video/vibe-4.mp4', poster: '/assets/img/precious-1.webp', label: 'Pop' },
];
