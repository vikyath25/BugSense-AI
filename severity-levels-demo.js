/**
 * BugSense AI — 3 Severity Levels Demo (Easy, Medium, Hard)
 *
 * Modes (change ACTIVE_MODE below or pass via CLI):
 *   'all'    -> Fires Easy, Medium, and Hard bugs in a single VS Code Play click
 *   'easy'   -> Throws only Bug #1 (Low / Easy cosmetic UI formatting error)
 *   'medium' -> Throws only Bug #2 (Medium functional null-check TypeError)
 *   'hard'   -> Throws only Bug #3 (Critical / Hard auth & payment crash)
 */

'use strict';

// ============================================================================
// 1. EASY BUG (Low Severity — Minor UI / Label Formatting Notice)
// ============================================================================
function formatFooterCurrencyTooltip(localeConfig) {
  if (!localeConfig || !localeConfig.optionalSymbol) {
    throw new Error(
      'Minor UI formatting notice: optional footer tooltip currencySymbol is missing for locale en-IN (non-blocking cosmetic display fallback)'
    );
  }
  return `Prices displayed in ${localeConfig.optionalSymbol}`;
}

// ============================================================================
// 2. MEDIUM BUG (Medium Severity — Promo Coupon Null Reference in Cart)
// ============================================================================
class CartCouponService {
  constructor() {
    this.activeCoupons = {
      WELCOME10: { code: 'WELCOME10', discountPercent: 10 },
      STUDENT15: { code: 'STUDENT15', discountPercent: 15 },
    };
  }

  applyPromoDiscount(cartSubtotal, couponCode) {
    const coupon = this.activeCoupons[couponCode];
    // Missing null guard when an expired/unknown coupon code is submitted
    const discountAmount = (cartSubtotal * coupon.discountPercent) / 100;
    return Math.max(0, cartSubtotal - discountAmount);
  }
}

// ============================================================================
// 3. HARD BUG (Critical Severity — Auth Secret & Payment Transaction Failure)
// ============================================================================
class PaymentAuthController {
  authorizeCharge(userSession, amountInCents) {
    if (!userSession || !userSession.token) {
      throw new Error('Missing session token');
    }

    // Critical production bug: undefined signing secret blocks all payment auth & checkout
    if (!globalThis.PRODUCTION_HMAC_SECRET_KEY) {
      throw new ReferenceError(
        `CRITICAL PRODUCTION FAILURE: PRODUCTION_HMAC_SECRET_KEY is not defined in PaymentAuthController.authorizeCharge — all checkout payments ($${(
          amountInCents / 100
        ).toFixed(2)}) and user authentication checks are completely blocked!`
      );
    }

    return { authorized: true, amountInCents };
  }
}

// ============================================================================
// EXECUTION RUNNER
// ============================================================================
async function reportCaughtErrorToBugSense(err, routeLabel) {
  const apiUrl = (process.env.BUGSENSE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
  const projectApiKey = process.env.BUGSENSE_PROJECT_API_KEY;

  console.error(`\n[Caught ${routeLabel}] ${err.message}`);
  if (!projectApiKey || typeof fetch !== 'function') {
    return;
  }

  try {
    const res = await fetch(`${apiUrl}/api/sdk/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectApiKey,
        rawError: err.stack || err.message,
        route: routeLabel,
        method: 'RUNTIME',
      }),
    });
    const data = await res.json().catch(() => ({}));
    console.log(`[BugSense AI] Ingested (${routeLabel}):`, data.status || res.status);
  } catch (ingestErr) {
    console.error(`[BugSense AI] Ingest failed (${routeLabel}):`, ingestErr.message);
  }
}

async function runSeverityDemo(mode) {
  console.log(`[SeverityDemo] Running mode: "${mode}"\n`);

  if (mode === 'easy') {
    formatFooterCurrencyTooltip({});
    return;
  }

  if (mode === 'medium') {
    const coupons = new CartCouponService();
    coupons.applyPromoDiscount(2499, 'EXPIRED50');
    return;
  }

  if (mode === 'hard') {
    const paymentAuth = new PaymentAuthController();
    paymentAuth.authorizeCharge({ token: 'tok_live_891' }, 49900);
    return;
  }

  if (mode === 'all') {
    // 1. Trigger & report Easy bug
    try {
      formatFooterCurrencyTooltip({});
    } catch (easyErr) {
      await reportCaughtErrorToBugSense(easyErr, 'severity-demo/easy-ui-tooltip');
    }

    // 2. Trigger & report Medium bug
    try {
      const coupons = new CartCouponService();
      coupons.applyPromoDiscount(2499, 'EXPIRED50');
    } catch (mediumErr) {
      await reportCaughtErrorToBugSense(mediumErr, 'severity-demo/medium-coupon');
    }

    // 3. Throw Hard bug uncaught so VS Code preload-hook.js captures it automatically
    const paymentAuth = new PaymentAuthController();
    paymentAuth.authorizeCharge({ token: 'tok_live_891' }, 49900);
    return;
  }

  throw new Error(`Invalid ACTIVE_MODE "${mode}". Use "all", "easy", "medium", or "hard".`);
}

// Change to 'all', 'easy', 'medium', or 'hard'
const ACTIVE_MODE = (process.argv[2] || 'all').toLowerCase();
runSeverityDemo(ACTIVE_MODE);
