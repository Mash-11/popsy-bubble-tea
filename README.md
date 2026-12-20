# Popsy Bubble Tea

The website for Popsy Bubble Tea, Afrifa Junction (KNUST), Kumasi. Sip, Smile, Repeat.

**Front end:** Vite, vanilla HTML/CSS/JS, GSAP (ScrollTrigger + SplitText), Lenis smooth scroll, Three.js (the 3D Popsy can).
**Back end:** Vercel serverless functions in `/api`, MongoDB Atlas (Mongoose), Nodemailer, Paystack, Supabase (Google sign-in), Cloudinary, Cloudflare Turnstile.

## Run it locally

```bash
npm install
cp .env.example .env        # fill in what you have; MAIL_TRANSPORT=console prints emails to the terminal
npm run dev:api             # terminal 1: API on http://localhost:3001
npm run dev                 # terminal 2: site on http://localhost:5173 (proxies /api)
```

## Deploy

Import the repo in Vercel (preset **Vite**) and add the env vars from `.env.example`. Full setup steps for every service are in [`docs/SETUP.md`](docs/SETUP.md).

## Where things live

| What | File |
| --- | --- |
| Menu, sizes, prices, delivery zones, Paystack fee | `shared/store.js` (used by both the site and the API) |
| Contact details, socials, videos, Precious photos, jingle | `src/content.js` |
| Videos / audio / images | `public/assets/video`, `public/assets/audio`, `public/assets/img` |
| 3D can | `src/can3d.js` |
| Cart, checkout, Paystack popup, WhatsApp orders | `src/cart.js` |
| Account page (Google, email code, password, profile, uploads) | `account.html`, `src/account.js` |
| Orders dashboard (emails in `ADMIN_EMAILS`) | `admin.html`, `src/admin.js` |
| API | `api/auth.js`, `api/orders.js`, `api/paystack.js`, `api/profile.js`, `api/admin.js` |

## How orders reach Popsy

- **Pay now (Paystack):** the order is saved as `pending_payment`, the customer pays in the Paystack popup (card or MoMo), and the payment is confirmed server-side (verify call + signed webhook, amount checked). Then Popsy gets an email alert, the customer gets a receipt, and the order shows on `/admin.html`.
- **Pay on delivery:** the order is saved, Popsy gets the email alert, and WhatsApp opens with the full order typed out to the shop's number.
- Optional: set the `WHATSAPP_*` env vars to also push every order to WhatsApp automatically through the Meta WhatsApp Cloud API.

**Paystack fee:** the customer covers Paystack's 1.95%. The total is grossed up (`amount / (1 − 0.0195)`) so Popsy receives the full drinks + delivery amount after Paystack's cut.

## Adding media

- **Jingle:** `public/assets/audio/jingle.mp3` (until then the jingle button plays a built-in synth tune).
- **Creator reviews:** drop mp4s at `public/assets/video/review-1.mp4` … or use TikTok embeds by video id in `src/content.js`.
- **Precious Cunningham clip:** `public/assets/video/precious.mp4` (the photo carousel shows until then).
- **Motion menu (Ahyensode):** `public/assets/video/motion-menu.mp4`.
- **Vibes reel:** `public/assets/video/vibe-1.mp4` … `vibe-4.mp4`.

Precious Cunningham photos by [Philip Artman Media](https://www.tiktok.com/@philip.artman.media).
