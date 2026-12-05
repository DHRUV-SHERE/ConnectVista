# ConnectVista Deployment Guide

Architecture: MongoDB Atlas (database) -> Render (Express API + Socket.io) -> Vercel (user site) and Vercel (admin panel, separate project).

Deploy in this order: Atlas, Render, Vercel frontend, Vercel admin, then go back and set CORS on Render.

## 1. MongoDB Atlas

1. Create a free M0 cluster at cloud.mongodb.com (pick a region near your Render region, e.g. Mumbai or Singapore).
2. Database Access > Add New Database User > password auth. Give it `readWriteAnyDatabase` (or read/write on one DB). Use a URL-safe password (letters and digits), or URL-encode special characters.
3. Network Access > Add IP Address > `0.0.0.0/0` (Allow access from anywhere). Render free instances have no fixed IP, so this is required.
4. Connect > Drivers > copy the SRV string and add the database name:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ConnectVista?retryWrites=true&w=majority`
   This is your `MONGODB_URI`.

## 2. Backend on Render

Option A (Blueprint, recommended): Render Dashboard > New > Blueprint > connect the GitHub repo. It reads `render.yaml` at the repo root. Fill in every secret it asks for.

Option B (manual): New > Web Service > repo, then
- Root Directory: `ConnectVIsta_Backend`
- Runtime: Node, Build Command: `npm install`, Start Command: `npm start`
- Health Check Path: `/api/health` (use `/healthz` once the backend exposes it)
- Instance type: Free (or Starter to avoid sleeping)

Environment variables (all set in Render > Environment):

| Variable | Value / notes |
| --- | --- |
| NODE_ENV | `production` |
| MONGODB_URI | Atlas SRV string from step 1 |
| JWT_SECRET, JWT_REFRESH_SECRET | long random strings (Blueprint generates them) |
| JWT_EXPIRES_IN, JWT_REFRESH_EXPIRES_IN | e.g. `1d`, `7d` |
| FRONTEND_URL | Vercel user-site URL, no trailing slash (set after step 3) |
| ADMIN_URL | Vercel admin URL, no trailing slash (set after step 4) |
| CORS_ORIGINS | optional extra origins, comma separated |
| ALLOW_VERCEL_PREVIEWS | optional project prefix, e.g. `connectvista`, to allow preview deploys |
| APP_URL | the Render service URL |
| CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET | Cloudinary dashboard |
| RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET | Razorpay test keys (step 5) |
| RAZORPAY_WEBHOOK_SECRET | secret you choose when creating the webhook |
| GEMINI_API_KEY | server-side only (AI proxy) |
| GOOGLE_MAPS_API_KEY | server-side Maps/geocoding key |
| BREVO_API_KEY, EMAIL_FROM, EMAIL_FROM_NAME | Transactional email via Brevo's HTTP API (Render blocks SMTP). Create an API key in Brevo (SMTP & API -> API Keys) and verify the sender address you use as `EMAIL_FROM` under Senders & IP. SMTP vars (`EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASSWORD`) are only a local-dev fallback |
| ENABLE_FIREBASE | `false` unless you use Firebase (then set the FIREBASE_* keys too) |

After the first deploy, note the URL, e.g. `https://connectvista-backend.onrender.com`. The API base is that URL plus `/api`. Open `/api/health` to confirm it responds.

### Cold starts and keep-alive
Render free web services sleep after about 15 minutes without traffic; the next request takes roughly 30-60 s to wake. Options:
- Upgrade to the Starter plan (always on).
- Free workaround: create a cron job at cron-job.org (GET, every 10 minutes) pointing at `https://<service>.onrender.com/api/keepalive`. It returns 200 `{"status":"alive"}`, skips the database, the rate limiter and the request log. UptimeRobot works the same way. Note that free instances have a monthly hour limit, so this keeps one service awake but may exhaust the allowance.
- The frontend already shows loading states; consider a "waking up the server" toast on the first slow request.

## 3. Frontend on Vercel

1. Vercel > Add New > Project > import the repo.
2. Root Directory: `ConnectVista_Frontend`. Framework preset: Vite (build `npm run build`, output `dist`; already in `vercel.json`).
3. Environment variables:

| Variable | Value |
| --- | --- |
| VITE_API_URL | `https://<service>.onrender.com/api` (must include `/api`) |
| VITE_SITE_URL | final public URL, e.g. `https://connectvista.vercel.app` (canonical and OG tags) |
| VITE_RAZORPAY_KEY_ID | Razorpay public key id only |
| VITE_GEMINI_API_KEY | avoid; the key is public in the bundle. Use the backend AI proxy instead |

4. Deploy. Copy the production URL into Render `FRONTEND_URL`.

## 4. Admin panel on Vercel (separate project)

1. Add New > Project > same repo again.
2. Root Directory: `ConnectVista_Admin`.
3. Environment variable: `VITE_API_URL=https://<service>.onrender.com/api`.
4. Deploy. Copy the URL into Render `ADMIN_URL`. The admin is `noindex` and sends `X-Robots-Tag: noindex`.

## 5. CORS wiring

The backend allows origins from `FRONTEND_URL`, `ADMIN_URL` and `CORS_ORIGINS`. After step 3 and 4, set those on Render and let it redeploy (changing env vars triggers a redeploy). If you add a custom domain, add it too (comma separated in `CORS_ORIGINS`, or replace `FRONTEND_URL`). Symptom of a miss: browser console "blocked by CORS policy" while curl to the API works.

The CSP in `vercel.json` uses `connect-src 'self' https: wss:` so any API/Socket.io origin works. Tighten it to your exact domains if you want stricter security. Third parties allowed: Razorpay (checkout and api), Google Maps JS, Cloudinary, EmailJS, Gemini, OpenStreetMap tiles, Google Fonts.

## 6. Razorpay test mode and webhook

1. Razorpay Dashboard > switch to Test Mode > Settings > API Keys > Generate. Put id in `RAZORPAY_KEY_ID` (Render) and `VITE_RAZORPAY_KEY_ID` (Vercel); the secret only in Render `RAZORPAY_KEY_SECRET`.
2. Settings > Webhooks > Add: URL `https://<service>.onrender.com/api/payments/webhook`, a secret of your choice (same value as `RAZORPAY_WEBHOOK_SECRET`), events `payment.captured`, `payment.failed`, `order.paid`.
3. Test card: 4111 1111 1111 1111, any future expiry, any CVV, OTP 1234 (check Razorpay docs for current test credentials). Complete KYC before switching to live keys.

## 7. Post-deploy smoke test

- [ ] `https://<render>/api/health` returns OK
- [ ] Frontend home loads, no console errors, no CORS errors
- [ ] Deep link refresh works (open `/about`, press F5; should not 404)
- [ ] Sign up as user, log in, log out; sign up as provider
- [ ] Forgot password email arrives (EmailJS)
- [ ] Image upload works (Cloudinary)
- [ ] Map pages load tiles/markers (Explore, provider signup location picker)
- [ ] Book a service, chat between two accounts (Socket.io connects over wss)
- [ ] Razorpay checkout opens, test payment succeeds, webhook shows 200 in Razorpay dashboard
- [ ] PDF invoice download works
- [ ] Admin login, verification and revenue pages load
- [ ] `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/site.webmanifest` return 200

## 8. Performance testing (Lighthouse / PageSpeed)

- PageSpeed Insights: https://pagespeed.web.dev/ with the production URL (mobile and desktop).
- Chrome DevTools > Lighthouse > Mobile, Slow 4G throttling, incognito window with extensions disabled; run 3 times and compare the median.
- Local: `npm run build && npm run preview`, then Lighthouse on `http://localhost:4173` (production bundle, not `npm run dev`).
- Targets: LCP under 2.5 s on desktop, around 4-5 s mobile throttled. First load after Render sleep includes the API cold start; test after warming `/api/health`.
- Biggest remaining wins: compress large PNG/JPG assets in `ConnectVista_Frontend/src/assets` (Founder.png and Login_Illustration.png are about 800 KB each; convert to WebP/AVIF at display size), add `loading="lazy"` and width/height to below-the-fold images, and use Cloudinary `f_auto,q_auto,w_<size>` URL transforms.

## 9. Custom domain

- Vercel > Project > Settings > Domains: add the domain, create the DNS records Vercel shows (A for apex, CNAME `www`). Use a subdomain such as `admin.example.com` for the admin project.
- Render > Settings > Custom Domains for an `api.example.com` CNAME, if wanted.
- Then update: `VITE_SITE_URL`, `VITE_API_URL` (if API domain changed), Render `FRONTEND_URL`, `ADMIN_URL`, `APP_URL`, `CORS_ORIGINS`, Razorpay webhook URL.
- Replace the placeholder domain `https://connectvista.vercel.app` in `ConnectVista_Frontend/public/robots.txt`, `public/sitemap.xml` and `public/llms.txt` (search and replace), then redeploy. `index.html` canonical/OG/JSON-LD pick up `VITE_SITE_URL` automatically.
- Submit the sitemap in Google Search Console and Bing Webmaster Tools.

## 10. Notes

- SEO: the site is a client-rendered SPA. `index.html` carries static meta, JSON-LD and a crawler-visible fallback, but per-route titles/meta and pre-rendering (e.g. prerender plugin or moving to SSR) are out of scope for this setup.
- Manifest icons reuse the 444x444 logo; add proper 192x192 and 512x512 PNGs (and a 1200x630 OG image) in `public/` when design assets are ready.
- Never commit `.env` files. Use `.env.example` in each app as the template.
