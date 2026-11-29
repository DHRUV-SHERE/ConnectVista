# ConnectVista — Final Semester Project Exam Guide

**Developer:** Dhruv Shere  
**Exam Date:** April 25, 2026  
**Project Type:** Full-Stack Service Marketplace Web Application  

---

## 1. PROJECT INTRODUCTION (What to say first)

> "ConnectVista is a full-stack service marketplace that digitally connects people who need home or professional services — like plumbing, electrical work, or cleaning — with verified service providers in their area. It solves the real-world problem of finding trustworthy local professionals, which people currently do through word-of-mouth or unverified apps."

---

## 2. THE PROBLEM IT SOLVES (Why does it exist?)

### Existing Problem:
- People struggle to find **verified, trustworthy** local service professionals (plumbers, electricians, carpenters, painters, etc.)
- No centralized platform in many regions; people rely on referrals or unverified listings
- No transparency in pricing, qualifications, or reviews
- No real-time communication between customer and professional
- Service providers have no digital presence to grow their business

### Existing Alternatives (and their shortcomings):
| Existing Platform | Problem |
|---|---|
| Urban Company / UrbanClap | Only in major metro cities, high commission |
| JustDial | No booking system, just phone numbers |
| WhatsApp/Facebook groups | No verification, no reviews, no payments |
| Sulekha | Outdated UI, no real-time features |

### ConnectVista's Solution:
- Multi-step **identity verification** before providers can take bookings
- **Geolocation-based** discovery — find providers near you with map view
- Full **booking lifecycle management** — request → accept → in-progress → complete
- **Real-time chat** between user and provider via Socket.IO
- **Reviews and ratings** so users can make informed decisions
- **Subscription plans** for providers to unlock more features and visibility

---

## 3. TECH STACK — MUST KNOW

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 + Vite | User and Provider interfaces |
| Admin Panel | React + Vite (separate app) | Admin management dashboard |
| Backend | Node.js + Express.js | REST API server |
| Database | MongoDB + Mongoose | Data persistence (25 models) |
| Real-time | Socket.IO | Live chat + notifications |
| Auth | JWT (JSON Web Tokens) | Secure login with role-based access |
| File Storage | Cloudinary | Profile photos, documents, business images |
| Payments | Razorpay + Stripe (integrated) | Booking payments and provider payouts |
| Email | Nodemailer + EmailJS | OTP, password reset, notifications |
| Maps | Leaflet + React-Leaflet | Geolocation-based service discovery |
| Charts | Recharts | Analytics in admin dashboard |
| PDF | jsPDF + jspdf-autotable | Invoice generation |
| Animations | Framer Motion | Smooth UI transitions |
| Styling | TailwindCSS 4 | Responsive design |
| Scheduling | node-cron | Automated subscription expiry checks |
| Security | Helmet + express-rate-limit + bcryptjs | API security hardening |
| AI | Google Generative AI SDK | AI integration (Gemini) |
| API Docs | Swagger UI | Auto-generated API documentation |

---

## 4. SYSTEM ARCHITECTURE — THREE PANELS

```
┌─────────────────────────────────────────────────────────┐
│                  ConnectVista System                    │
│                                                         │
│  ┌──────────────────┐     ┌──────────────────────────┐  │
│  │  Frontend        │     │  Admin Panel             │  │
│  │  (Port: 5173)    │     │  (Port: 5174)            │  │
│  │  React 19 + Vite │     │  React + Vite            │  │
│  │                  │     │                          │  │
│  │  - User Panel    │     │  - Dashboard             │  │
│  │  - Provider Panel│     │  - User Management       │  │
│  └────────┬─────────┘     └──────────┬───────────────┘  │
│           │                          │                   │
│           └──────────┬───────────────┘                   │
│                      │ REST API + Socket.IO               │
│              ┌───────▼────────────────┐                  │
│              │  Backend (Port: 5000)  │                  │
│              │  Node.js + Express.js  │                  │
│              │  60+ API Endpoints     │                  │
│              └───────┬────────────────┘                  │
│                      │                                   │
│              ┌───────▼────────────────┐                  │
│              │   MongoDB Database     │                  │
│              │   25 Data Models       │                  │
│              └────────────────────────┘                  │
└─────────────────────────────────────────────────────────┘
```

---

## 5. THREE USER ROLES — WHAT EACH CAN DO

### Role 1: Service Seeker (Regular User)
- Register and create profile
- Browse and search service providers by location/category/rating
- View provider profiles, portfolios, pricing
- Book a service (with date, time, address)
- Track booking status in real-time
- Chat with provider via real-time messaging
- Pay online (Stripe/Razorpay) or select cash
- Write reviews and star ratings after service completion
- View invoices (auto-generated PDF)
- Save favourite providers
- View notifications

### Role 2: Service Provider
- Register with multi-step signup form
- Upload verification documents (Govt ID, business registration, etc.)
- Get verified by admin
- Create and manage services with pricing
- Accept/Reject/Complete booking requests
- Chat with customers via real-time messaging
- Manage earnings via wallet system
- Request payouts with bank details
- Purchase subscription plans (Basic → Enterprise)
- Manage availability schedule
- Upload business photos (portfolio)
- View reviews and respond to them
- Raise support tickets

### Role 3: Admin
- Full dashboard with analytics and KPI charts
- Approve/Reject provider verification documents
- Manage all users (activate/deactivate)
- View all bookings across the platform
- Manage subscription plans and pricing
- Track platform revenue
- Review and moderate user reviews
- Handle contact form submissions
- Resolve provider support requests
- Manage global platform settings

---

## 6. KEY FEATURES TO MUST SHOWCASE (Demo Checklist)

### Feature 1: Authentication & Role-Based Access
- Show: Register as User → Login → Redirected to User Dashboard
- Show: Register as Service Provider → Different signup form
- Explain: JWT stored in cookies/headers, verified on every API call
- Explain: Role check middleware — seeker can't access provider routes

### Feature 2: Provider Verification Workflow
- Show: Provider fills verification form, uploads documents (from Cloudinary)
- Show: Admin panel → Verification section → Documents visible → Approve/Reject
- Show: Provider gets notification when verified
- Explain: Only verified providers can receive booking requests

### Feature 3: Geolocation-Based Service Discovery
- Show: User opens Explore page — sees providers on Leaflet map
- Show: Filter by category, rating, price
- Explain: MongoDB 2dsphere index for efficient geo-queries
- Explain: Provider location stored as GeoJSON coordinates

### Feature 4: Booking Lifecycle Management
- Show the full cycle:
  1. User books a service (selects date/time/address)
  2. Provider sees new booking request
  3. Provider accepts → User gets notified
  4. Status changes: pending → accepted → in-progress → completed
  5. After completion → Invoice auto-generated
  6. User can write review
- Show: Booking details page showing pricing breakdown (base + visiting charge + platform fee)

### Feature 5: Real-Time Chat (Socket.IO)
- Show: User and Provider can chat in real-time
- Explain: Socket.IO with JWT authentication on WebSocket handshake
- Explain: Messages stored in MongoDB (Message model)
- Show: Message delivered instantly without page refresh

### Feature 6: Subscription Plans for Providers
- Show: Provider subscription page — 4 tiers (Basic, Professional, Business, Enterprise)
- Explain: Higher plan = more visibility, more features
- Show: Admin can manage plan pricing and features
- Explain: node-cron job runs daily at midnight to expire/notify providers

### Feature 7: Wallet & Earnings System
- Show: Provider wallet page — pending earnings, available balance
- Show: Payout request with bank details
- Explain: Platform takes a fee on each booking, rest goes to provider wallet

### Feature 8: Invoice Generation (PDF)
- Show: Completed booking generates a downloadable PDF invoice
- Explain: Built with jsPDF + jspdf-autotable
- Show: Invoice includes booking details, pricing breakdown, both parties info

### Feature 9: Admin Analytics Dashboard
- Show: Charts using Recharts — bookings over time, revenue, user growth
- Show: Total users, total bookings, total revenue KPI cards
- Explain: All data fetched from backend aggregation queries

### Feature 10: Reviews and Ratings
- Show: User writes review with 1-5 star rating after booking completion
- Show: Provider profile shows average rating with breakdown (1★ to 5★)
- Show: Admin can see and moderate all reviews
- Explain: Rating stored as average + count + breakdown in ServiceProvider model

### Feature 11: Notifications System
- Show: Bell icon with unread count
- Show: Booking updates, system messages appear as notifications
- Explain: Real-time delivery via Socket.IO + stored in MongoDB

### Feature 12: Forgot Password / Reset Password
- Show: User enters email → receives reset link (via EmailJS/Nodemailer)
- Show: Clicks link → enters new password
- Explain: Token stored in Token model with expiry

---

## 7. DATABASE MODELS — 25 MODELS OVERVIEW

| Model | Purpose |
|---|---|
| User | Base user (all roles: seeker, provider, admin) |
| ServiceSeeker | Seeker-specific profile data |
| ServiceProvider | Provider profile, wallet, ratings, plan |
| Service | Individual service listings by providers |
| Booking | Full booking lifecycle with status |
| Review | Star rating + text reviews |
| Message | Chat messages between users |
| Notification | In-app notifications |
| Invoice | Auto-generated booking invoices |
| Payment | Payment transaction records |
| ProviderVerification | Document uploads + admin review |
| ProviderSubscription | Subscription purchase records |
| Subscription | Subscription plan catalog (Admin managed) |
| ProviderSchedule | Provider availability schedule |
| ProviderPortfolio | Provider work images |
| ProviderSettings | Provider notification preferences |
| WalletTransaction | Earnings + withdrawal records |
| PayoutRequest | Provider withdrawal requests |
| FavouriteServiceProvider | User's saved providers |
| ContactSubmission | Contact form submissions |
| ProviderSupportRequest | Provider support tickets |
| GlobalSettings | Platform-wide config (fees, limits) |
| Token | Password reset tokens |

---

## 8. SECURITY FEATURES (Very Important for Examiner)

- **JWT Authentication** — Every protected route requires a valid token
- **Role-Based Access Control (RBAC)** — Routes restricted by role (seeker/provider/admin)
- **Password Hashing** — bcryptjs with salt rounds
- **Helmet.js** — Sets secure HTTP headers (XSS protection, clickjacking prevention)
- **Rate Limiting** — express-rate-limit: max 1000 requests per 15 minutes per IP
- **CORS Policy** — Only whitelisted frontend origins can call the API
- **Input Validation** — express-validator + Joi schemas on API inputs
- **Socket.IO Auth** — WebSocket connections require valid JWT token
- **Environment Variables** — All secrets in .env (never committed to git)

---

## 9. API ENDPOINTS OVERVIEW (60+ endpoints)

| Route Prefix | Description |
|---|---|
| `/api/auth` | Register, Login, Logout, Profile, Forgot/Reset Password |
| `/api/bookings` | Create, Get, Accept, Reject, Cancel, Complete |
| `/api/profile` | Provider profile CRUD |
| `/api/seeker` | Seeker profile + service browsing |
| `/api/service-catalog` | Service listing and categories |
| `/api/reviews` | Create and fetch reviews |
| `/api/chat` | Get conversations, send messages |
| `/api/notifications` | Get, mark read notifications |
| `/api/wallet` | Wallet balance, transactions, payout requests |
| `/api/invoices` | Get invoices, generate PDF |
| `/api/subscriptions` | Purchase plans, check status |
| `/api/verification` | Upload docs, check status |
| `/api/favorites` | Add/remove/list favourite providers |
| `/api/contact` | Contact form submissions |
| `/api/support` | Provider support requests |
| `/api/admin` | All admin operations |
| `/api/settings` | Global and provider settings |
| `/api/health` | Server health check endpoint |

---

## 10. POSSIBLE EXAMINER QUESTIONS & ANSWERS

### Basic / Introduction Questions:

**Q: What is your project about?**  
A: ConnectVista is a full-stack service marketplace connecting people who need local home services (like plumbing, electrical, cleaning) with verified service professionals. It solves the trust and convenience problem in the traditional unorganized service sector.

**Q: What problem does it solve?**  
A: People struggle to find trustworthy, verified local professionals. Most turn to word-of-mouth or unverified listings. ConnectVista provides a verified, reviewed, and fully digital platform with booking management, real-time communication, and transparent pricing.

**Q: Why did you choose this topic?**  
A: The home services market in India is largely unorganized (estimated at ₹4 lakh crore). Platforms like UrbanCompany only serve major cities. ConnectVista aims to serve Tier 2 and Tier 3 cities with a similar solution. It also covers multiple full-stack concepts: auth, real-time communication, payments, geolocation, file uploads.

---

### Technical Questions:

**Q: What is JWT? Why did you use it?**  
A: JWT (JSON Web Token) is a stateless authentication token. After login, the server creates a signed token containing the user's ID and role. On every API request, the client sends this token. The server verifies the signature without needing to query a session store — making it scalable and stateless.

**Q: Explain role-based access control in your project.**  
A: The `auth` middleware accepts an array of allowed roles. For example, `auth(['seeker'])` — only logged-in seekers can access that route. The token contains the user's role. If the role doesn't match, the API returns 403 Forbidden. This prevents a user from accessing provider or admin routes.

**Q: How does real-time chat work?**  
A: Socket.IO runs on top of the same HTTP server. When a user connects, the WebSocket handshake includes their JWT token for authentication. The server verifies it and maps their user ID to their socket ID. When a message is sent, it's saved to MongoDB (Message model) and emitted to the recipient's socket in real-time using `socketManager.getSocketId(userId)`.

**Q: What is Socket.IO and how is it different from HTTP?**  
A: HTTP is request-response — the client must request data, then the server responds. Socket.IO uses WebSockets for persistent bidirectional connections — the server can push data to the client anytime without a new request. This enables real-time features like chat and live notifications.

**Q: How does geolocation search work?**  
A: Service provider addresses are stored as GeoJSON coordinates (longitude, latitude) in MongoDB. The `businessAddress.coordinates` field has a `2dsphere` index. When a user searches for providers near them, the query uses MongoDB's `$near` or `$geoWithin` operator to find providers within a given radius. Leaflet renders these on a map.

**Q: How does the booking lifecycle work?**  
A: A booking moves through these states stored in the `status` field:  
`pending → accepted → confirmed → in-progress → completed`  
or `pending → rejected` or `cancelled` at any stage. Each state change triggers a notification to the other party via Socket.IO. After completion, an invoice is auto-generated.

**Q: Why MongoDB? Why not MySQL/PostgreSQL?**  
A: MongoDB's flexible document model suits this project well because different service providers have different attributes. The nested/embedded documents (e.g., booking address, rating breakdown, bank details) map naturally to MongoDB. However, MongoDB also supports references (ObjectId) for relational data like bookings referencing users and services.

**Q: What is Cloudinary? Why not store images locally?**  
A: Cloudinary is a cloud media storage service. Storing images locally means they're tied to one server and lost if the server goes down. Cloudinary provides CDN delivery (faster load times), automatic compression, and transforms images on the fly. Provider documents and profile photos are stored there.

**Q: Explain the subscription model.**  
A: There are 4 tiers — Basic, Professional, Business, Enterprise — each with different pricing and feature levels (booking limits, profile visibility, premium badge). Providers purchase a plan via Razorpay/Stripe. The `node-cron` job runs every night at midnight to:  
1. Find subscriptions that have expired and mark them as expired  
2. Remove the plan from the provider's profile  
3. Send expiry warning notifications 7 days and 1 day before expiry

**Q: How are payments handled?**  
A: The backend integrates both Stripe and Razorpay SDKs. When a booking is paid, a Payment record is created. The platform takes a fee (configurable in GlobalSettings), and the remainder goes to the provider's `pendingEarnings`. Providers can request a payout with their bank details, which creates a PayoutRequest that admin processes.

**Q: How are PDFs generated?**  
A: Using jsPDF and jspdf-autotable on the frontend. When a booking is completed, the Invoice model stores the breakdown. The frontend fetches it and generates a formatted PDF with booking details, pricing table, provider and seeker info, and a summary.

**Q: What security measures did you implement?**  
A: (List from Section 8 above — JWT, RBAC, bcrypt, Helmet, Rate Limiting, CORS, Input Validation, Socket.IO Auth, env variables)

**Q: What is the difference between `express-validator` and `joi`?**  
A: Both validate input data. `express-validator` is middleware-based (works inline with Express routes). `joi` is schema-based (define a schema object, then validate). I used both in different routes depending on complexity.

**Q: Explain the architecture of your application.**  
A: Three-tier architecture:  
- **Presentation Layer:** Two React apps (Frontend for users/providers, Admin panel)  
- **Business Logic Layer:** Node.js/Express REST API with 60+ endpoints and Socket.IO  
- **Data Layer:** MongoDB with 25 models/collections  
All communication between layers uses JSON over HTTP REST, plus WebSocket for real-time.

**Q: What is the purpose of the `socketManager` utility?**  
A: It's a singleton that maintains a Map of `userId → socketId`. When a notification needs to be sent to a specific user, the backend looks up their socket ID from this map and emits the event directly. This decouples socket logic from business logic — any service can import `socketManager` and push events.

**Q: How does the verification workflow work?**  
A: 
1. Provider registers and uploads documents (stored on Cloudinary)  
2. Document URLs + types saved in `ProviderVerification` model with status `pending`  
3. Admin sees pending verifications in the admin panel  
4. Admin reviews each document → clicks Approve or Reject with a reason  
5. Backend updates `ProviderVerification.overallStatus` and `ServiceProvider.isVerified`  
6. Provider receives a notification of the decision  
7. Only `isVerified = true` providers appear in search results and can accept bookings

**Q: How do reviews work? How is rating calculated?**  
A: After a booking is marked `completed`, the seeker can submit a Review with 1-5 stars and text. The backend: (1) saves the Review document, (2) fetches all reviews for that provider, (3) recalculates `rating.average`, `rating.count`, and `rating.breakdown` (count per star level), then updates the ServiceProvider document. The `isReviewed` flag on the booking prevents duplicate reviews.

**Q: What is CORS and why is it configured?**  
A: CORS (Cross-Origin Resource Sharing) is a browser security policy. Since Frontend (port 5173), Admin (port 5174), and Backend (port 5000) are on different ports/origins, the browser blocks cross-origin requests by default. The backend's CORS config whitelists exactly those two origins, allowing them to make API calls with credentials (cookies).

**Q: How is the forgot password flow implemented?**  
A: 
1. User submits email on Forgot Password page  
2. Backend generates a secure random token, stores it in `Token` model with expiry (1 hour)  
3. Email sent via EmailJS/Nodemailer with the reset link containing the token  
4. User clicks link → Reset Password page → enters new password  
5. Backend verifies token exists and hasn't expired → hashes new password → saves it → deletes the token

---

### Design & Architecture Questions:

**Q: Why did you separate the Admin panel from the Frontend?**  
A: Admin has a completely different UI, user flow, and data requirements. Keeping them separate means: (1) the admin bundle isn't served to regular users, (2) changes to one don't risk breaking the other, (3) admin can be deployed on a restricted domain, and (4) different security configurations can be applied.

**Q: Why are there two React apps instead of one?**  
A: Same reason as above. A single-app approach would mean shipping admin code to all users, which is a security concern and increases bundle size. Separate apps allows independent deployment and clear role separation.

**Q: Why use Node.js?**  
A: Node.js is event-driven and non-blocking, which makes it ideal for: (1) handling many concurrent HTTP requests, (2) Socket.IO real-time connections, and (3) I/O-heavy operations like database queries. The npm ecosystem also provides libraries for all the features used (Stripe, Cloudinary, nodemailer, etc.)

**Q: What is the difference between authentication and authorization?**  
A: Authentication = verifying who you are (login with email/password → JWT issued). Authorization = verifying what you can do (checking your role before allowing route access — the RBAC system).

---

### Scalability / Future Questions:

**Q: What are the limitations of your project?**  
A: (Be honest)
- Payment gateway is integrated but needs live API keys for production
- No mobile app yet (web-only)
- Maps use free tier Leaflet — could be upgraded to Google Maps for better geocoding
- No automated payout processing — admin manually handles withdrawal requests
- Redis is in the dependencies but caching layer isn't fully implemented

**Q: How would you scale this application?**  
A: 
- Add Redis caching for frequently read data (service listings, provider profiles)
- Use a load balancer (Nginx) with multiple Node.js instances
- Socket.IO would need sticky sessions or Redis adapter for multi-instance support
- CDN for static assets
- MongoDB Atlas auto-scaling for the database

**Q: What features would you add next?**  
A: 
- Mobile app (React Native)
- AI-based provider recommendation engine (Gemini API already integrated)
- Video calling for remote consultations
- Automated payout processing via Razorpay Payout API
- SMS notifications via Twilio

---

## 11. DEMO FLOW (Recommended Order)

1. **Start with the problem statement** (30 seconds)
2. **Show the Landing Page** — Clean UI, service categories
3. **Register as a User** → Login → User Dashboard
4. **Open Explore Page** — Show map with providers, filter by category/rating
5. **Click a Provider Profile** — Show ratings, services, pricing, portfolio
6. **Book a Service** — Fill the booking form (date, time, address, notes)
7. **Switch to Provider account** — Accept the booking → Status changes
8. **Show Chat** — Real-time message between user and provider
9. **Complete the booking** — Provider marks complete → Invoice generated
10. **Download Invoice PDF** — Show the auto-generated invoice
11. **User writes a Review** — Show rating update on provider profile
12. **Open Admin Panel** — Dashboard analytics, Verification section, Revenue
13. **Show Verification Workflow** — Admin approves/rejects documents
14. **Show Subscription page** — Provider purchases a plan
15. **Mention Security** — JWT, RBAC, rate limiting, helmet

---

## 12. NUMBERS TO REMEMBER

| Metric | Value |
|---|---|
| Total lines of code | ~15,000 |
| Total files | 150+ |
| API endpoints | 60+ |
| Database models | 25 |
| Frontend pages (User+Provider) | 40 |
| Admin pages | 12 |
| Backend routes files | 18 |
| Tech stack items | 20+ |
| User roles | 3 (Seeker, Provider, Admin) |
| Booking statuses | 8 (pending, accepted, rejected, confirmed, in-progress, completed, cancelled, disputed) |
| Subscription plans | 4 (Basic, Professional, Business, Enterprise) |
| Verification document types | 5 (Govt ID, Business Registration, Address Proof, Tax Certificate, Insurance) |
| Project completion | ~97% production-ready |

---

## 13. ONE-LINE PITCH

> "ConnectVista is a production-ready, full-stack service marketplace that digitally bridges the gap between local service professionals and the people who need them, using modern web technologies including React, Node.js, MongoDB, Socket.IO, JWT authentication, geolocation, real-time chat, subscription plans, and automated invoicing — solving real problems in the unorganized home-services sector."

---

*Good luck with your exam! You built something genuinely impressive.*
