# KhataBol — bol ke khata likho

**Theme 04 · Business & Financial Inclusion**

**Live demo:** https://khatabol-bice.vercel.app · No login needed.

## The problem
Most kiryana stores, dhaba owners and milk sellers in Lahore still keep udhaar (credit) in a paper *khata*. Entries get skipped during rush hour, handwriting gets disputed, and chasing payments is awkward, so money quietly goes unrecovered. Existing ledger apps expect the shopkeeper to fill in forms with fields and dropdowns while a customer is waiting at the counter.

## The solution
KhataBol lets the shopkeeper **say or type the entry the way they'd say it to a person**:

> "Bilal 3 kg aata 600 aur doodh 220 udhaar"
> "Sana baji 2 hazar jama karwa gayi"

Google **Gemini** turns that Urdu / Roman Urdu / English note into structured entries (customer, amount, udhaar vs payment, items). The shopkeeper checks them, taps **Save**, and sees:

- total money owed to the shop, and every customer's balance (biggest debt first)
- each customer's history, with dates and items
- a **one-tap WhatsApp reminder** with a polite, pre-written message

### Core flow (works end-to-end)
1. Tap 🎤 and speak (or type, or tap an example)
2. Tap **Samjho ✨** → Gemini extracts the entries
3. Fix anything if needed → **Save**
4. Tap a customer → **Send WhatsApp reminder**

If the AI is unavailable, **Add manually** still works, so the shop never gets stuck.

## Validation
<!-- Fill this in with what you actually saw/heard. Judges give 20 points for real observation. -->
- Spoke to: _N shopkeepers in [area]_
- What they use today: _…_
- Their biggest pain: _…_
- Feedback after trying KhataBol: _…_

## Tech stack
| Part | Tool |
|---|---|
| AI parsing | Google Gemini API (`gemini-3.5-flash-lite`, JSON-schema output) |
| Voice input | Web Speech API (`ur-PK`) in Chrome / Android |
| Backend | Node.js 20+ (no dependencies), keeps the API key on the server |
| Frontend | Plain HTML, CSS and JavaScript (mobile-first) |
| Storage | Browser localStorage (data stays on the shopkeeper's phone, CSV backup export) |
| Hosting | Vercel |

## Folder structure
```
server.js          # static file server + POST /api/parse (calls Gemini, validates output)
api/parse.js       # exposes server.js to Vercel as POST /api/parse
public/index.html  # UI
public/app.js      # UI logic, voice input, WhatsApp reminders, storage
public/ledger.js   # pure logic: validate AI output, balances, reminder text
public/style.css
test.js            # tests for ledger.js  (npm test)
vercel.json        # Vercel settings
```

## Run locally
1. Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. `cp .env.example .env` and paste your key.
3. `npm run dev` → open http://localhost:8080
4. `npm test` runs the logic tests.

## Deploy (Vercel)
1. Import this repo at [vercel.com/new](https://vercel.com/new). `vercel.json` already holds the build settings.
2. Add the environment variable `GEMINI_API_KEY`.
3. Click **Deploy**.

The API key is set only on the server and is never committed.

## Limitations / next steps
- Data is per-device (one shop, one phone). Next: Firebase sign-in + Firestore sync.
- Voice input needs Chrome/Android. Typing works everywhere.
- Gemini can misread a name or amount, so every entry is shown for confirmation before saving.
