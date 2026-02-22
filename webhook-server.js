/**
 * ============================================================
 *  ONRAMP WHITELABEL — BACKEND WEBHOOK SERVER
 *  Node.js + Express
 *  Docs: https://docs.onramp.money/onramp-whitelabel-unlisted
 * ============================================================
 *
 *  INSTALL:
 *    npm init -y
 *    npm install express crypto dotenv
 *
 *  CREATE .env FILE:
 *    ONRAMP_WEBHOOK_SECRET=your_secret_from_onramp_dashboard
 *    ONRAMP_API_KEY=your_api_key
 *    PORT=3001
 *
 *  RUN:
 *    node webhook-server.js
 *
 *  REGISTER WEBHOOK URL IN ONRAMP DASHBOARD:
 *    https://yourdomain.com/webhooks/onramp
 *    https://yourdomain.com/webhooks/kyc
 * ============================================================
 */

require("dotenv").config();
const express = require("express");
const crypto  = require("crypto");
const app     = express();

const PORT   = process.env.PORT   || 3001;
const APIKEY = process.env.ONRAMP_API_KEY;

// ─────────────────────────────────────────────────────────
// IMPORTANT: Use raw body for signature verification ONLY
// on /webhooks routes. All others use express.json()
// ─────────────────────────────────────────────────────────
app.use("/webhooks", express.raw({ type: "application/json" }));
app.use(express.json());

// ─────────────────────────────────────────────────────────
//  SIGNATURE VERIFICATION MIDDLEWARE
//  Onramp signs every webhook with HMAC-SHA256
//  Header: x-onramp-signature = "sha256=<hash>"
// ─────────────────────────────────────────────────────────
function verifySignature(req, res, next) {
  const sig    = req.headers["x-onramp-signature"];
  const secret = process.env.ONRAMP_WEBHOOK_SECRET;

  if (!secret) {
    console.error("[Webhook] ONRAMP_WEBHOOK_SECRET is not set in .env");
    return res.status(500).json({ error: "Webhook secret missing" });
  }

  if (!sig) {
    console.warn("[Webhook] Missing x-onramp-signature header");
    return res.status(401).json({ error: "Signature missing" });
  }

  // Compute expected signature from raw body
  const expected = "sha256=" + crypto
    .createHmac("sha256", secret)
    .update(req.body)          // req.body is a Buffer here (express.raw)
    .digest("hex");

  // Constant-time compare to prevent timing attacks
  const valid = crypto.timingSafeEqual(
    Buffer.from(sig),
    Buffer.from(expected)
  );

  if (!valid) {
    console.warn("[Webhook] Signature mismatch — rejected");
    return res.status(403).json({ error: "Invalid signature" });
  }

  // Parse body now that it's verified
  try {
    req.body = JSON.parse(req.body.toString());
  } catch {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  next();
}

// ─────────────────────────────────────────────────────────
//  WEBHOOK: ONRAMP TRANSACTION EVENTS
//  POST /webhooks/onramp
//
//  Payload:
//  {
//    "referenceId": "INV-2026-001",
//    "eventType":   "ONRAMP",
//    "status":      "ON_CHAIN_COMPLETED",
//    "metadata": {
//      "eventId":        22,
//      "eventCreatedAt": "2026-02-22T23:59:00.000Z",
//      "failure_reasons": "..." (only on FAILED)
//    }
//  }
//
//  Status Events:
//    FIAT_DEPOSIT_RECEIVED  → Bank deposit confirmed (eventId: 2, 10)
//    TRADE_COMPLETED        → Crypto purchased (eventId: 3, 12)
//    ON_CHAIN_INITIATED     → Withdrawal started (eventId: 14)
//    ON_CHAIN_COMPLETED     → Crypto delivered to wallet ✅ (eventId: 4,5,15,16)
//    FAILED                 → Transaction failed
//      -1 = timed out
//      -2 = abandoned
//      -3 = bank & KYC name mismatch
//      -4 = amount mismatch
// ─────────────────────────────────────────────────────────
app.post("/webhooks/onramp", verifySignature, async (req, res) => {
  // Always respond 200 immediately — then process async
  res.status(200).json({ received: true });

  const { referenceId, eventType, status, metadata } = req.body;
  console.log(`\n[ONRAMP Webhook] referenceId=${referenceId} status=${status}`);
  console.log("  metadata:", metadata);

  try {
    switch (status) {
      case "FIAT_DEPOSIT_RECEIVED":
        console.log(`  ✅ Bank deposit received for order ${referenceId}`);
        // TODO: Update your order DB → status: "deposit_received"
        // await db.orders.update({ referenceId }, { status: "deposit_received" });
        break;

      case "TRADE_COMPLETED":
        console.log(`  ✅ Crypto purchased for order ${referenceId}`);
        // TODO: Update your order DB → status: "trade_completed"
        break;

      case "ON_CHAIN_INITIATED":
        console.log(`  🔄 On-chain withdrawal initiated for order ${referenceId}`);
        // TODO: Update your order DB → status: "on_chain_initiated"
        break;

      case "ON_CHAIN_COMPLETED":
        console.log(`  🎉 Payment COMPLETE for order ${referenceId}`);
        // TODO: Mark your invoice/order as PAID
        // await db.orders.update({ referenceId }, { status: "paid", paidAt: new Date() });
        // TODO: Send confirmation email to customer
        // await sendEmail(order.customerEmail, "Payment Confirmed", ...);
        // TODO: Fulfill the order
        break;

      case "FAILED":
        const reason = metadata?.failure_reasons || "Unknown reason";
        console.error(`  ❌ Payment FAILED for order ${referenceId}: ${reason}`);
        // TODO: Update order status, notify customer
        // await db.orders.update({ referenceId }, { status: "failed", failReason: reason });
        break;

      default:
        console.log(`  ℹ️ Unhandled status: ${status}`);
    }
  } catch (err) {
    console.error("[ONRAMP Webhook] Handler error:", err);
  }
});

// ─────────────────────────────────────────────────────────
//  WEBHOOK: KYC EVENTS
//  POST /webhooks/kyc
//
//  Payload:
//  {
//    "clientId":       "your-client-id",
//    "customerId":     "onramp-user-id",
//    "kycStatus":      "APPROVED" | "REJECTED" | "PENDING",
//    "eventType":      "KYC",
//    "metadata": {
//      "eventId":        1,
//      "eventCreatedAt": "2026-02-22T23:59:00.000Z"
//    }
//  }
// ─────────────────────────────────────────────────────────
app.post("/webhooks/kyc", verifySignature, async (req, res) => {
  res.status(200).json({ received: true });

  const { clientId, customerId, kycStatus, metadata } = req.body;
  console.log(`\n[KYC Webhook] customerId=${customerId} kycStatus=${kycStatus}`);

  try {
    switch (kycStatus) {
      case "APPROVED":
        console.log(`  ✅ KYC approved for user ${customerId}`);
        // TODO: Unlock buy/sell for this user
        break;
      case "REJECTED":
        console.log(`  ❌ KYC rejected for user ${customerId}`);
        // TODO: Notify user, restrict account
        break;
      case "PENDING":
        console.log(`  ⏳ KYC pending for user ${customerId}`);
        break;
    }
  } catch (err) {
    console.error("[KYC Webhook] Handler error:", err);
  }
});

// ─────────────────────────────────────────────────────────
//  ONRAMP WHITELABEL API HELPERS
//  Use these server-side to call Onramp endpoints
// ─────────────────────────────────────────────────────────

const ONRAMP_BASE = {
  sandbox:    "https://api.sandbox.onramp.money",
  production: "https://api.onramp.money",
};
const ENV = process.env.NODE_ENV === "production" ? "production" : "sandbox";

/**
 * Create or fetch a user + get their KYC URL
 * POST /onramp/v1/user/create
 * Matches: Image 2 (login screen), Image 3 (Verify Now)
 */
async function createUser({ email, phone, externalCustomerId }) {
  const res = await fetch(`${ONRAMP_BASE[ENV]}/onramp/v1/user/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": APIKEY,
    },
    body: JSON.stringify({ email, phone, externalCustomerId }),
  });
  return res.json();
  // Returns: { customerId, kycUrl, kycStatus }
  // kycUrl → redirect/embed for the KYC flow (Images 3–6)
}

/**
 * Get user KYC status
 * GET /onramp/v1/user/kyc-status?customerId=xxx
 */
async function getKycStatus(customerId) {
  const res = await fetch(
    `${ONRAMP_BASE[ENV]}/onramp/v1/user/kyc-status?customerId=${customerId}`,
    { headers: { "x-api-key": APIKEY } }
  );
  return res.json();
  // Returns: { kycStatus: "APPROVED" | "REJECTED" | "PENDING" }
}

/**
 * Get transaction details by referenceId
 * GET /onramp/v1/transaction/:referenceId
 */
async function getTransaction(referenceId) {
  const res = await fetch(
    `${ONRAMP_BASE[ENV]}/onramp/v1/transaction/${referenceId}`,
    { headers: { "x-api-key": APIKEY } }
  );
  return res.json();
}

// ─────────────────────────────────────────────────────────
//  EXAMPLE API ROUTES (optional — call from your frontend)
// ─────────────────────────────────────────────────────────

/**
 * GET /api/transaction/:referenceId
 * Fetch transaction status from your frontend
 */
app.get("/api/transaction/:referenceId", async (req, res) => {
  try {
    const data = await getTransaction(req.params.referenceId);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/user/create
 * Create Onramp user + get KYC URL from your frontend
 * Body: { email, phone, externalCustomerId }
 */
app.post("/api/user/create", async (req, res) => {
  try {
    const data = await createUser(req.body);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────
//  HEALTH CHECK
// ─────────────────────────────────────────────────────────
app.get("/health", (_, res) => res.json({ status: "ok", env: ENV }));

// ─────────────────────────────────────────────────────────
//  START SERVER
// ─────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Onramp Webhook Server running on port ${PORT}`);
  console.log(`   ENV: ${ENV}`);
  console.log(`   Webhook endpoints:`);
  console.log(`     POST http://localhost:${PORT}/webhooks/onramp`);
  console.log(`     POST http://localhost:${PORT}/webhooks/kyc`);
  console.log(`   Register these URLs in your Onramp dashboard\n`);
});
