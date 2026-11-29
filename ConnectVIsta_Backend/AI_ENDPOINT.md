# AI endpoints (Gemini proxy)

The Gemini API key lives **only on the server** (`GEMINI_API_KEY`). The frontend must stop
using `VITE_GEMINI_API_KEY` / `@google/generative-ai` and call these endpoints instead
(rotate the old key - it is already exposed in the built frontend bundle).

Base URL: `${VITE_API_URL}` (e.g. `https://<render-host>/api`). Both endpoints are rate limited
(10 requests / minute / IP) and return `429` when exceeded.

---

## POST `/api/ai/chat`

Auth: **optional** (`Authorization: Bearer <accessToken>` is accepted but not required).

Request body (JSON):

| field     | type                                              | required | notes                                              |
|-----------|---------------------------------------------------|----------|----------------------------------------------------|
| `message` | string, 1-2000 chars                              | yes      | the user's latest message                          |
| `history` | `[{ role: "user"\|"assistant"\|"model", content: string<=2000 }]` | no | up to 20 previous turns, oldest first |
| `context` | string, <= 500 chars                              | no       | e.g. current page name; treated as untrusted hint  |

Example:

```js
const res = await API.post('/ai/chat', {
  message: 'How do I pay for a booking?',
  history: [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello! How can I help?' }
  ]
});
// res.data => { success: true, data: { reply: "...", model: "gemini-2.5-flash" } }
```

Success `200`:

```json
{ "success": true, "data": { "reply": "You can pay the visiting charge online via Razorpay ...", "model": "gemini-2.5-flash" } }
```

Errors (all `{ "success": false, "message": "..." }`):

| status | meaning                                                      |
|--------|--------------------------------------------------------------|
| 400    | validation error (missing/oversized `message`, bad `history`)|
| 429    | rate limited or Gemini quota exhausted - show "try again"    |
| 502    | upstream AI failure on every fallback model                  |
| 503    | `GEMINI_API_KEY` not configured on the server                |

Server side the assistant uses a fixed ConnectVista system prompt (home-services marketplace help,
no invented prices/bookings, declines unrelated topics, never asks for passwords/OTP/card numbers).
Models are tried in order: `GEMINI_MODEL`, then `GEMINI_FALLBACK_MODELS`.

---

## POST `/api/ai/review-suggestion`

Replacement for `generateAIReview` in `src/utils/gemini.js`. Auth: **required** (seeker).

Request body:

```json
{ "rating": 4, "tags": ["Punctual", "Clean"], "serviceName": "Plumbing" }
```

(`rating` integer 1-5 required, `tags` up to 10 strings, `serviceName` <= 100 chars)

Success `200`:

```json
{ "success": true, "data": { "review": "Great service, arrived on time ...", "model": "gemini-2.5-flash" } }
```

Same error codes as above (plus `401/403` when not a logged-in seeker).

---

## Frontend migration checklist

1. Remove `VITE_GEMINI_API_KEY` from the Vercel project env and from `.env` files; delete `@google/generative-ai` usage.
2. In `src/utils/gemini.js` replace the SDK calls with `API.post('/ai/chat', ...)` and `API.post('/ai/review-suggestion', ...)`.
3. Keep `getReviewTags` (pure client-side helper) as is.
4. Rotate the leaked Gemini key in Google AI Studio.
