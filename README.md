# Onramp Whitelabel Checkout Integration

Clicking "Checkout With Card" opens the Onramp widget that walks users through:

1. **Login / OTP** — User authenticates (your screenshot Image 2)
2. **KYC Verification** — "Verify Now" screen (Image 3)
3. **Bridge ToS** — Accept terms to connect accounts (Image 4)
4. **QR Code** — For mobile identity verification (Image 5)
5. **Identity Steps** — Basic Details, Doc Front/Back, Selfie (Image 6)
6. **Payment** — Transaction processed, webhook fires to your server

---

## Files

| File | Purpose |
|------|---------|
| `onramp-checkout.html` | Invoice page with "Checkout With Card" button |
| `webhook-server.js` | Node.js backend to receive Onramp webhooks |

---

## Quick Setup

### 1. Get Your Credentials
- Sign up at [onramp.money](https://onramp.money)
- Go to Dashboard → Apps → Create App
- Copy your **App ID**, **API Key**, and **Webhook Secret**

### 2. Configure the Frontend (`onramp-checkout.html`)
Edit the `CONFIG` object at the top of the `<script>` section:

```js
const CONFIG = {
  APP_ID:         "your_real_app_id",       // From Onramp dashboard
  ENV:            "sandbox",                 // "sandbox" or "production"
  FIAT_AMOUNT:    10,                        // Invoice amount
  FIAT_TYPE:      1,                         // 1 = USD
  COIN_TYPE:      21,                        // 21 = USDT
  NETWORK:        10,                        // 10 = Polygon
  WALLET_ADDRESS: "0xYourWallet...",         // Where crypto is sent
  REFERENCE_ID:   "INV-2026-001",           // Your invoice/order ID
  USER_EMAIL:     "customer@email.com",      // Optional: pre-fill login
};
```

### 3. Configure the Backend (`webhook-server.js`)

Create a `.env` file:
```env
ONRAMP_WEBHOOK_SECRET=your_webhook_secret_from_dashboard
ONRAMP_API_KEY=your_api_key
PORT=3001
```

Install and run:
```bash
npm init -y
npm install express crypto dotenv
node webhook-server.js
```

### 4. Register Webhook URLs in Onramp Dashboard
```
https://yourdomain.com/webhooks/onramp   ← Transaction events
https://yourdomain.com/webhooks/kyc      ← KYC status events
```

Use [ngrok](https://ngrok.com) for local testing:
```bash
ngrok http 3001
# Then register: https://abc123.ngrok.io/webhooks/onramp
```

---

## Webhook Events (ONRAMP)

| Status | Meaning |
|--------|---------|
| `FIAT_DEPOSIT_RECEIVED` | Bank deposit confirmed |
| `TRADE_COMPLETED` | Crypto purchased |
| `ON_CHAIN_INITIATED` | Withdrawal started |
| `ON_CHAIN_COMPLETED` | ✅ Crypto arrived — **mark invoice PAID** |
| `FAILED` | Transaction failed (check `failure_reasons`) |

---

## fiatType / coinType / Network Values

| fiatType | Currency |
|----------|----------|
| 1 | USD |
| 2 | EUR |
| 3 | GBP |

| coinType | Coin |
|----------|------|
| 1 | BTC |
| 2 | ETH |
| 21 | USDT |

| network | Chain |
|---------|-------|
| 1 | Ethereum |
| 10 | Polygon |
| 4 | BSC |

See full lists at: https://docs.onramp.money/onramp-whitelabel-unlisted/coin-network-and-fiat-configuration
