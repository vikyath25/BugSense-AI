/**
 * FinPay Settlement & Order Gateway — Realistic Node.js Service
 * Demo file for BugSense AI VS Code Live Bug Capture.
 *
 * Contains 4 distinct, realistic production bugs across separate modules:
 *   1. Auth / Security (Critical)   - ReferenceError in TokenVerificationService
 *   2. Billing / Checkout (Critical) - TypeError in BillingSettlementEngine
 *   3. Inventory / DB (High)        - Concurrency lock failure in WarehouseAllocationService
 *   4. Webhook / JSON (Medium)      - SyntaxError in PartnerWebhookDispatcher
 *
 * Change ACTIVE_BUG below (1, 2, 3, or 4), save, and click the VS Code Play button.
 */

'use strict';

const crypto = require('crypto');

// ============================================================================
// CONFIGURATION & REGIONAL TAX / CURRENCY TABLES
// ============================================================================

const GATEWAY_CONFIG = {
  service: 'finpay-settlement-gateway',
  version: '2.4.1',
  maxRetries: 3,
  settlementWindowHours: 24,
  defaultCurrency: 'USD',
};

const REGIONAL_TAX_PROFILES = {
  US: { country: 'United States', taxRate: 0.0825, clearingFeeBps: 290 },
  IN: { country: 'India', taxRate: 0.18, clearingFeeBps: 200 },
  EU: { country: 'European Union', taxRate: 0.2, clearingFeeBps: 250 },
};

const INVENTORY_LEDGER = new Map([
  ['SKU-8841', { sku: 'SKU-8841', warehouse: 'BLR-WEST-02', available: 14, version: 11 }],
  ['SKU-4410', { sku: 'SKU-4410', warehouse: 'MUM-CENTRAL-01', available: 6, version: 4 }],
]);

// ============================================================================
// MODULE 1: AUTH & SESSION TOKEN VERIFICATION (BUG #1)
// ============================================================================

class TokenVerificationService {
  constructor(issuer = 'finpay-auth') {
    this.issuer = issuer;
    this.revokedTokens = new Set(['tok_revoked_001', 'tok_revoked_099']);
  }

  decodeHeaderAndPayload(bearerToken) {
    if (!bearerToken || !bearerToken.startsWith('Bearer ')) {
      throw new Error('Authorization header must use Bearer scheme');
    }

    const raw = bearerToken.slice('Bearer '.length).trim();
    const parts = raw.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed JWT structure: expected 3 segments');
    }

    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    return {
      signingInput: `${parts[0]}.${parts[1]}`,
      signature: parts[2],
      payload: JSON.parse(payloadJson),
    };
  }

  verifyBearerPayload(bearerToken) {
    const { signingInput, signature, payload } = this.decodeHeaderAndPayload(bearerToken);

    if (this.revokedTokens.has(payload.jti)) {
      throw new Error(`SecurityError: token ${payload.jti} has been revoked`);
    }

    // BUG #1 (Auth / Security): signingSecretBuffer was renamed in config refactor
    // but left uninitialized here, throwing ReferenceError on every live auth check.
    const expectedHmac = crypto
      .createHmac('sha256', signingSecretBuffer)
      .update(signingInput)
      .digest('base64url');

    if (expectedHmac !== signature) {
      throw new Error('TokenSignatureError: HMAC digest mismatch');
    }

    return payload;
  }
}

// ============================================================================
// MODULE 2: BILLING & TAX SETTLEMENT ENGINE (BUG #2)
// ============================================================================

class BillingSettlementEngine {
  constructor(taxProfiles = REGIONAL_TAX_PROFILES) {
    this.taxProfiles = taxProfiles;
  }

  computeLineSubtotals(lineItems) {
    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      throw new Error('Settlement requires at least one billable line item');
    }

    return lineItems.map((item) => {
      const unitPriceCents = Math.round(Number(item.unitPrice) * 100);
      const qty = Number(item.quantity || 1);
      return {
        sku: item.sku,
        qty,
        subtotalCents: unitPriceCents * qty,
      };
    });
  }

  calculateInvoiceTotal(order) {
    const lines = this.computeLineSubtotals(order.items);
    const subtotalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);

    // BUG #2 (Checkout / Billing): lookup returns undefined for unsupported regions
    // (e.g. 'SG' or 'AE') and dereferences .taxRate without a null guard.
    const taxProfile = this.taxProfiles[order.billingRegion];
    const taxCents = Math.round(subtotalCents * taxProfile.taxRate);
    const gatewayFeeCents = Math.round((subtotalCents * taxProfile.clearingFeeBps) / 10000);

    return {
      orderId: order.orderId,
      region: order.billingRegion,
      subtotalCents,
      taxCents,
      gatewayFeeCents,
      totalCents: subtotalCents + taxCents + gatewayFeeCents,
    };
  }
}

// ============================================================================
// MODULE 3: WAREHOUSE INVENTORY LOCK & RESERVATION (BUG #3)
// ============================================================================

class WarehouseAllocationService {
  constructor(ledger = INVENTORY_LEDGER) {
    this.ledger = ledger;
  }

  reserveStockBatch(sku, requestedQty, expectedVersion) {
    const record = this.ledger.get(sku);
    if (!record) {
      throw new Error(`InventoryNotFoundError: SKU ${sku} missing from ledger`);
    }

    if (requestedQty <= 0) {
      throw new Error('InvalidQuantityError: requestedQty must be positive');
    }

    // BUG #3 (Database / Concurrency): stale optimistic lock version in concurrent checkouts
    if (record.version !== expectedVersion) {
      throw new Error(
        `DatabaseConcurrencyError: optimistic lock conflict on ${sku} in ${record.warehouse} (expected v${expectedVersion}, actual v${record.version})`
      );
    }

    if (record.available < requestedQty) {
      throw new Error(`InsufficientStockError: ${sku} has ${record.available} units left`);
    }

    record.available -= requestedQty;
    record.version += 1;
    return { ...record };
  }
}

// ============================================================================
// MODULE 4: PARTNER WEBHOOK RECEIPT PARSER (BUG #4)
// ============================================================================

class PartnerWebhookDispatcher {
  constructor(partnerName = 'razorpay-settlement') {
    this.partnerName = partnerName;
  }

  buildEnvelopeLog(rawPayload) {
    return `[Webhook:${this.partnerName}] received ${typeof rawPayload} payload`;
  }

  parseDeliveryReceipt(rawEventBody) {
    console.log(this.buildEnvelopeLog(rawEventBody));

    // BUG #4 (Webhook / Parsing): upstream Express middleware already parsed req.body
    // into an Object, so passing String(rawEventBody) yields "[object Object]" -> JSON SyntaxError.
    const normalized = typeof rawEventBody === 'string' ? rawEventBody : String(rawEventBody);
    const parsed = JSON.parse(normalized);

    return {
      eventId: parsed.eventId,
      settledAt: parsed.settledAt,
      amountCents: parsed.amountCents,
    };
  }
}

// ============================================================================
// DEMO RUNNER (SELECT SCENARIO 1, 2, 3, OR 4)
// ============================================================================

function createSampleJwtPayload() {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'usr_9021', jti: 'tok_live_771', role: 'Customer', exp: 1999999999 })
  ).toString('base64url');
  return `Bearer ${header}.${payload}.demoSignatureHex`;
}

function runFinPayScenario(scenarioId) {
  console.log(`[FinPay] Starting ${GATEWAY_CONFIG.service} v${GATEWAY_CONFIG.version}`);
  console.log(`[FinPay] Running Bug Scenario #${scenarioId}...\n`);

  if (scenarioId === 1) {
    const auth = new TokenVerificationService();
    const token = createSampleJwtPayload();
    const claims = auth.verifyBearerPayload(token);
    console.log('Verified claims:', claims);
  } else if (scenarioId === 2) {
    const billing = new BillingSettlementEngine();
    const invoice = billing.calculateInvoiceTotal({
      orderId: 'ORD-2026-9914',
      billingRegion: 'SG', // Singapore tax profile missing from REGIONAL_TAX_PROFILES
      items: [
        { sku: 'SKU-8841', unitPrice: 149.99, quantity: 2 },
        { sku: 'SKU-4410', unitPrice: 39.5, quantity: 1 },
      ],
    });
    console.log('Settled invoice:', invoice);
  } else if (scenarioId === 3) {
    const warehouse = new WarehouseAllocationService();
    const reservation = warehouse.reserveStockBatch('SKU-8841', 3, 12); // ledger holds v11
    console.log('Reserved batch:', reservation);
  } else if (scenarioId === 4) {
    const dispatcher = new PartnerWebhookDispatcher();
    const preParsedBody = {
      eventId: 'evt_settlement_402',
      settledAt: '2026-12-28T15:10:00Z',
      amountCents: 33948,
    };
    const receipt = dispatcher.parseDeliveryReceipt(preParsedBody);
    console.log('Parsed receipt:', receipt);
  } else {
    throw new Error(`Unknown scenarioId ${scenarioId}. Choose 1, 2, 3, or 4.`);
  }
}

// Change this number (1, 2, 3, or 4) to demo 4 different realistic production bugs:
const ACTIVE_BUG = Number(process.argv[2]) || 1;
runFinPayScenario(ACTIVE_BUG);
