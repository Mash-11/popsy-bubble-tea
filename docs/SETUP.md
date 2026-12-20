# Popsy site: what you need to set up

Don't paste any keys in chat. Put every secret straight into **Vercel → Project → Settings → Environment Variables** (and into a local `.env` file if you run it on your PC). `.env.example` in the repo lists these exact names.

## 1. MongoDB Atlas (users + orders)
1. Create a free **M0** cluster, project name "Popsy".
2. **Database Access** → add a database user (username + strong password).
3. **Network Access** → add `0.0.0.0/0`. Vercel functions don't have fixed IPs, so this is needed.
4. **Connect → Drivers** → copy the connection string and add the database name `popsy`:
   `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/popsy?retryWrites=true&w=majority`
- Env: `MONGODB_URI`

## 2. Supabase (Google sign-in only)
1. Create a project. Copy **Project URL** and the **anon / publishable key** (Project Settings → API).
2. Google Cloud Console (console.cloud.google.com) → new project → **OAuth consent screen** (External, app name "Popsy Bubble Tea", your email) → **Credentials → Create OAuth client ID → Web application**.
   - Authorized redirect URI: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`
3. Supabase → **Authentication → Sign In / Providers → Google** → enable, paste the Google Client ID + Secret.
4. Supabase → **Authentication → URL Configuration**:
   - Site URL: `https://YOUR-APP.vercel.app`
   - Redirect URLs: `https://YOUR-APP.vercel.app/account.html` and `http://localhost:5173/account.html`
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (front end), `SUPABASE_URL`, `SUPABASE_ANON_KEY` (server, same values)

Email OTP codes and passwords are handled by our own API (Nodemailer + MongoDB, bcrypt-hashed), not Supabase.

## 3. Paystack (pay now)
1. Sign up at paystack.com (Ghana). Stay in **Test mode** for the demo. Going live later needs Popsy's business documents.
2. Settings → **API Keys & Webhooks**: copy the **test secret key**.
3. Webhook URL: `https://YOUR-APP.vercel.app/api/paystack?action=webhook`
4. Callback URL: `https://YOUR-APP.vercel.app/`
- Env: `PAYSTACK_SECRET_KEY`
- Test card: 4084 0840 8408 4081, any future expiry, CVV 408, PIN 0000, OTP 123456.

## 4. Gmail for Nodemailer (OTP codes, order alerts, receipts)
1. Use a Gmail account (a new "popsy demo" one is fine). Turn on **2-Step Verification**.
2. myaccount.google.com/apppasswords → create an app password named "Popsy site" (16 characters).
- Env: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER` (the Gmail address), `SMTP_PASS` (the app password), `MAIL_FROM="Popsy Bubble Tea <that gmail>"`
- Env: `ORDER_NOTIFY_EMAIL` = where new-order alerts go (your email for the demo, Popsy's later).

## 5. Cloudinary (profile pictures and uploads)
1. Sign up at cloudinary.com. Dashboard → copy Cloud name, API key, API secret.
- Env: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

## 6. Cloudflare Turnstile (bot protection, works without a domain)
1. Cloudflare dashboard → **Turnstile → Add widget**, hostnames: `YOUR-APP.vercel.app` and `localhost`. Mode: Managed.
- Env: `VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- Full Cloudflare proxy/WAF needs a domain. When Popsy is on board: buy the domain, add it to Cloudflare, point it to Vercel (CNAME `cname.vercel-dns.com`, SSL mode **Full (strict)**), then add the domain in Vercel.

## 7. Vercel
1. Import the GitHub repo `popsy-bubble-tea`. Framework preset: **Vite**. Build `npm run build`, output `dist`.
2. Add all env vars above, plus:
   - `JWT_SECRET`: a long random string. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `APP_URL`: `https://YOUR-APP.vercel.app`
   - `ADMIN_EMAILS`: your email (comma-separated). These accounts can open `/popsy-dashboard`. Optional: if empty, the Gmail in `SMTP_USER` is the owner.
3. After the first deploy, put the real Vercel URL back into Supabase, Paystack and Turnstile.

## 8. WhatsApp
Nothing to create. Pay-on-delivery orders open WhatsApp with the full order typed out, sent to **0539538515** (your presentation number, already the default in the code). When Popsy is on board, set `VITE_WHATSAPP_NUMBER=233272542156` (or their real number) in Vercel.

## 9. Media for the site (drop into your KNIGHT\popsy-bubble-tea folder, I'll pull them)
- `soundtrack\` the jingle as mp3 (the folder is empty right now; the site plays a built-in synth tune until then)
- Review videos from TikTok creators as mp4s, or just paste me the TikTok links and I'll use the official embeds
- Precious Cunningham video clips (mp4), the Ahyensode motion menu (mp4), Popsy's own IG reels (mp4)
- The original logo file if Popsy can send it (I redrew it as a vector from their profile picture for now)
