/**
 * Enterprise Commerce & Auth Platform — Order Processing Monolith
 * Realistic ~2,000-line Node.js service for BugSense AI live VS Code demo.
 *
 * Contains 3 realistic buried bugs across distinct subsystems:
 *   1. Critical Auth/JWT Bug (Vinay)      - AuthSessionService.verifyAccessToken
 *   2. Critical Checkout Bug (Shreesha)   - CheckoutPipeline.finalizeOrderTotals
 *   3. High Database/Mongo Bug (Vikki)    - DatabaseOrderRepository.commitOrderRecord
 */

'use strict';

const crypto = require('crypto');

// ============================================================================
// 1. PLATFORM CONFIGURATION, TAX TABLES & ERROR CATALOG
// ============================================================================

const PLATFORM_CONFIG = {
  serviceName: 'enterprise-commerce-core',
  environment: 'production-sim',
  defaultCurrency: 'USD',
  supportedCurrencies: ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'],
  maxCartItems: 50,
  sessionTtlSeconds: 3600,
  retryPolicy: {
    maxAttempts: 3,
    baseDelayMs: 150,
    backoffFactor: 2,
  },
};

const EXCHANGE_RATES = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  INR: 83.5,
  CAD: 1.36,
  AUD: 1.52,
};

const REGIONAL_TAX_RULES = {
  'US-CA': { rate: 0.0825, name: 'California Sales Tax', digitalTaxable: false },
  'US-NY': { rate: 0.08875, name: 'New York Sales Tax', digitalTaxable: true },
  'US-TX': { rate: 0.0625, name: 'Texas Sales Tax', digitalTaxable: true },
  'US-WA': { rate: 0.065, name: 'Washington Sales Tax', digitalTaxable: true },
  'US-FL': { rate: 0.06, name: 'Florida Sales Tax', digitalTaxable: false },
  'US-IL': { rate: 0.0625, name: 'Illinois Sales Tax', digitalTaxable: false },
  'US-MA': { rate: 0.0625, name: 'Massachusetts Sales Tax', digitalTaxable: false },
  'US-CO': { rate: 0.029, name: 'Colorado Sales Tax', digitalTaxable: true },
  'EU-DE': { rate: 0.19, name: 'Germany VAT', digitalTaxable: true },
  'EU-FR': { rate: 0.20, name: 'France VAT', digitalTaxable: true },
  'EU-NL': { rate: 0.21, name: 'Netherlands VAT', digitalTaxable: true },
  'UK-GB': { rate: 0.20, name: 'UK VAT', digitalTaxable: true },
  'IN-KA': { rate: 0.18, name: 'Karnataka GST', digitalTaxable: true },
  'IN-MH': { rate: 0.18, name: 'Maharashtra GST', digitalTaxable: true },
  'CA-ON': { rate: 0.13, name: 'Ontario HST', digitalTaxable: true },
  'AU-NSW': { rate: 0.10, name: 'Australia GST', digitalTaxable: true },
};

const SHIPPING_ZONES = {
  DOMESTIC_STANDARD: { base: 6.99, perKg: 1.25, freeThreshold: 75.0, etaDays: [3, 5] },
  DOMESTIC_EXPRESS: { base: 16.99, perKg: 2.5, freeThreshold: 200.0, etaDays: [1, 2] },
  INTERNATIONAL_AIR: { base: 29.99, perKg: 5.75, freeThreshold: 350.0, etaDays: [5, 9] },
  INTERNATIONAL_PRIORITY: { base: 49.99, perKg: 8.5, freeThreshold: 600.0, etaDays: [2, 4] },
  DIGITAL_INSTANT: { base: 0.0, perKg: 0.0, freeThreshold: 0.0, etaDays: [0, 0] },
};

const ROLE_PERMISSIONS = {
  Guest: ['catalog:read', 'cart:write'],
  Customer: ['catalog:read', 'cart:write', 'order:create', 'order:read_own'],
  Support: ['catalog:read', 'order:read_any', 'refund:propose'],
  Developer: ['catalog:read', 'metrics:read', 'logs:read'],
  Admin: ['*'],
};

const PRODUCT_CATALOG = [
  {
    sku: 'SKU-0001',
    name: 'CLOUD-ADDON Module 1',
    category: 'cloud-addon',
    unitPrice: 33.44,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0002',
    name: 'ACCESSORIES Module 2',
    category: 'accessories',
    unitPrice: 46.89,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0003',
    name: 'HARDWARE Module 3',
    category: 'hardware',
    unitPrice: 60.34,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0004',
    name: 'NETWORKING Module 4',
    category: 'networking',
    unitPrice: 73.79,
    weightKg: 1.85,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0005',
    name: 'STORAGE Module 5',
    category: 'storage',
    unitPrice: 87.24,
    weightKg: 2.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0006',
    name: 'ELECTRONICS Module 6',
    category: 'electronics',
    unitPrice: 100.69,
    weightKg: 2.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0007',
    name: 'CLOUD-ADDON Module 7',
    category: 'cloud-addon',
    unitPrice: 114.14,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0008',
    name: 'ACCESSORIES Module 8',
    category: 'accessories',
    unitPrice: 127.59,
    weightKg: 0.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0009',
    name: 'HARDWARE Module 9',
    category: 'hardware',
    unitPrice: 141.04,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0010',
    name: 'NETWORKING Module 10',
    category: 'networking',
    unitPrice: 154.49,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0011',
    name: 'STORAGE Module 11',
    category: 'storage',
    unitPrice: 167.94,
    weightKg: 1.85,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0012',
    name: 'ELECTRONICS Module 12',
    category: 'electronics',
    unitPrice: 181.39,
    weightKg: 2.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0013',
    name: 'CLOUD-ADDON Module 13',
    category: 'cloud-addon',
    unitPrice: 194.84,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0014',
    name: 'ACCESSORIES Module 14',
    category: 'accessories',
    unitPrice: 208.29,
    weightKg: 0.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0015',
    name: 'HARDWARE Module 15',
    category: 'hardware',
    unitPrice: 221.74,
    weightKg: 0.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0016',
    name: 'NETWORKING Module 16',
    category: 'networking',
    unitPrice: 235.19,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0017',
    name: 'STORAGE Module 17',
    category: 'storage',
    unitPrice: 248.64,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0018',
    name: 'ELECTRONICS Module 18',
    category: 'electronics',
    unitPrice: 262.09,
    weightKg: 1.85,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0019',
    name: 'CLOUD-ADDON Module 19',
    category: 'cloud-addon',
    unitPrice: 275.54,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0020',
    name: 'ACCESSORIES Module 20',
    category: 'accessories',
    unitPrice: 288.99,
    weightKg: 2.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0021',
    name: 'HARDWARE Module 21',
    category: 'hardware',
    unitPrice: 302.44,
    weightKg: 0.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0022',
    name: 'NETWORKING Module 22',
    category: 'networking',
    unitPrice: 315.89,
    weightKg: 0.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0023',
    name: 'STORAGE Module 23',
    category: 'storage',
    unitPrice: 329.34,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0024',
    name: 'ELECTRONICS Module 24',
    category: 'electronics',
    unitPrice: 342.79,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0025',
    name: 'CLOUD-ADDON Module 25',
    category: 'cloud-addon',
    unitPrice: 356.24,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0026',
    name: 'ACCESSORIES Module 26',
    category: 'accessories',
    unitPrice: 369.69,
    weightKg: 2.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0027',
    name: 'HARDWARE Module 27',
    category: 'hardware',
    unitPrice: 383.14,
    weightKg: 2.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0028',
    name: 'NETWORKING Module 28',
    category: 'networking',
    unitPrice: 396.59,
    weightKg: 0.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0029',
    name: 'STORAGE Module 29',
    category: 'storage',
    unitPrice: 410.04,
    weightKg: 0.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0030',
    name: 'ELECTRONICS Module 30',
    category: 'electronics',
    unitPrice: 423.49,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0031',
    name: 'CLOUD-ADDON Module 31',
    category: 'cloud-addon',
    unitPrice: 436.94,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0032',
    name: 'ACCESSORIES Module 32',
    category: 'accessories',
    unitPrice: 450.39,
    weightKg: 1.85,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0033',
    name: 'HARDWARE Module 33',
    category: 'hardware',
    unitPrice: 463.84,
    weightKg: 2.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0034',
    name: 'NETWORKING Module 34',
    category: 'networking',
    unitPrice: 27.29,
    weightKg: 2.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0035',
    name: 'STORAGE Module 35',
    category: 'storage',
    unitPrice: 40.74,
    weightKg: 0.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0036',
    name: 'ELECTRONICS Module 36',
    category: 'electronics',
    unitPrice: 54.19,
    weightKg: 0.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0037',
    name: 'CLOUD-ADDON Module 37',
    category: 'cloud-addon',
    unitPrice: 67.64,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0038',
    name: 'ACCESSORIES Module 38',
    category: 'accessories',
    unitPrice: 81.09,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0039',
    name: 'HARDWARE Module 39',
    category: 'hardware',
    unitPrice: 94.54,
    weightKg: 1.85,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0040',
    name: 'NETWORKING Module 40',
    category: 'networking',
    unitPrice: 107.99,
    weightKg: 2.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
  {
    sku: 'SKU-0041',
    name: 'STORAGE Module 41',
    category: 'storage',
    unitPrice: 121.44,
    weightKg: 2.65,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 6,
  },
  {
    sku: 'SKU-0042',
    name: 'ELECTRONICS Module 42',
    category: 'electronics',
    unitPrice: 134.89,
    weightKg: 0.25,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 7,
  },
  {
    sku: 'SKU-0043',
    name: 'CLOUD-ADDON Module 43',
    category: 'cloud-addon',
    unitPrice: 148.34,
    weightKg: 0,
    isDigital: true,
    taxCategory: 'digital',
    minOrderQty: 1,
    maxOrderQty: 8,
  },
  {
    sku: 'SKU-0044',
    name: 'ACCESSORIES Module 44',
    category: 'accessories',
    unitPrice: 161.79,
    weightKg: 1.05,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 9,
  },
  {
    sku: 'SKU-0045',
    name: 'HARDWARE Module 45',
    category: 'hardware',
    unitPrice: 175.24,
    weightKg: 1.45,
    isDigital: false,
    taxCategory: 'physical',
    minOrderQty: 1,
    maxOrderQty: 5,
  },
];

const WAREHOUSE_INVENTORY = {
  'WH-BLR-01': {
    'SKU-0001': { available: 62, reserved: 3, reorderPoint: 12 },
    'SKU-0002': { available: 79, reserved: 6, reorderPoint: 12 },
    'SKU-0003': { available: 96, reserved: 9, reorderPoint: 12 },
    'SKU-0004': { available: 113, reserved: 2, reorderPoint: 12 },
    'SKU-0005': { available: 10, reserved: 5, reorderPoint: 12 },
    'SKU-0006': { available: 27, reserved: 8, reorderPoint: 12 },
    'SKU-0007': { available: 44, reserved: 1, reorderPoint: 12 },
    'SKU-0008': { available: 61, reserved: 4, reorderPoint: 12 },
    'SKU-0009': { available: 78, reserved: 7, reorderPoint: 12 },
    'SKU-0010': { available: 95, reserved: 0, reorderPoint: 12 },
    'SKU-0011': { available: 112, reserved: 3, reorderPoint: 12 },
    'SKU-0012': { available: 9, reserved: 6, reorderPoint: 12 },
    'SKU-0013': { available: 26, reserved: 9, reorderPoint: 12 },
    'SKU-0014': { available: 43, reserved: 2, reorderPoint: 12 },
    'SKU-0015': { available: 60, reserved: 5, reorderPoint: 12 },
    'SKU-0016': { available: 77, reserved: 8, reorderPoint: 12 },
    'SKU-0017': { available: 94, reserved: 1, reorderPoint: 12 },
    'SKU-0018': { available: 111, reserved: 4, reorderPoint: 12 },
    'SKU-0019': { available: 8, reserved: 7, reorderPoint: 12 },
    'SKU-0020': { available: 25, reserved: 0, reorderPoint: 12 },
    'SKU-0021': { available: 42, reserved: 3, reorderPoint: 12 },
    'SKU-0022': { available: 59, reserved: 6, reorderPoint: 12 },
    'SKU-0023': { available: 76, reserved: 9, reorderPoint: 12 },
    'SKU-0024': { available: 93, reserved: 2, reorderPoint: 12 },
    'SKU-0025': { available: 110, reserved: 5, reorderPoint: 12 },
    'SKU-0026': { available: 7, reserved: 8, reorderPoint: 12 },
    'SKU-0027': { available: 24, reserved: 1, reorderPoint: 12 },
    'SKU-0028': { available: 41, reserved: 4, reorderPoint: 12 },
    'SKU-0029': { available: 58, reserved: 7, reorderPoint: 12 },
    'SKU-0030': { available: 75, reserved: 0, reorderPoint: 12 },
    'SKU-0031': { available: 92, reserved: 3, reorderPoint: 12 },
    'SKU-0032': { available: 109, reserved: 6, reorderPoint: 12 },
    'SKU-0033': { available: 6, reserved: 9, reorderPoint: 12 },
    'SKU-0034': { available: 23, reserved: 2, reorderPoint: 12 },
    'SKU-0035': { available: 40, reserved: 5, reorderPoint: 12 },
    'SKU-0036': { available: 57, reserved: 8, reorderPoint: 12 },
    'SKU-0037': { available: 74, reserved: 1, reorderPoint: 12 },
    'SKU-0038': { available: 91, reserved: 4, reorderPoint: 12 },
    'SKU-0039': { available: 108, reserved: 7, reorderPoint: 12 },
    'SKU-0040': { available: 5, reserved: 0, reorderPoint: 12 },
    'SKU-0041': { available: 22, reserved: 3, reorderPoint: 12 },
    'SKU-0042': { available: 39, reserved: 6, reorderPoint: 12 },
    'SKU-0043': { available: 56, reserved: 9, reorderPoint: 12 },
    'SKU-0044': { available: 73, reserved: 2, reorderPoint: 12 },
    'SKU-0045': { available: 90, reserved: 5, reorderPoint: 12 },
  },
  'WH-MUM-02': {
    'SKU-0001': { available: 62, reserved: 3, reorderPoint: 12 },
    'SKU-0002': { available: 79, reserved: 6, reorderPoint: 12 },
    'SKU-0003': { available: 96, reserved: 9, reorderPoint: 12 },
    'SKU-0004': { available: 113, reserved: 2, reorderPoint: 12 },
    'SKU-0005': { available: 10, reserved: 5, reorderPoint: 12 },
    'SKU-0006': { available: 27, reserved: 8, reorderPoint: 12 },
    'SKU-0007': { available: 44, reserved: 1, reorderPoint: 12 },
    'SKU-0008': { available: 61, reserved: 4, reorderPoint: 12 },
    'SKU-0009': { available: 78, reserved: 7, reorderPoint: 12 },
    'SKU-0010': { available: 95, reserved: 0, reorderPoint: 12 },
    'SKU-0011': { available: 112, reserved: 3, reorderPoint: 12 },
    'SKU-0012': { available: 9, reserved: 6, reorderPoint: 12 },
    'SKU-0013': { available: 26, reserved: 9, reorderPoint: 12 },
    'SKU-0014': { available: 43, reserved: 2, reorderPoint: 12 },
    'SKU-0015': { available: 60, reserved: 5, reorderPoint: 12 },
    'SKU-0016': { available: 77, reserved: 8, reorderPoint: 12 },
    'SKU-0017': { available: 94, reserved: 1, reorderPoint: 12 },
    'SKU-0018': { available: 111, reserved: 4, reorderPoint: 12 },
    'SKU-0019': { available: 8, reserved: 7, reorderPoint: 12 },
    'SKU-0020': { available: 25, reserved: 0, reorderPoint: 12 },
    'SKU-0021': { available: 42, reserved: 3, reorderPoint: 12 },
    'SKU-0022': { available: 59, reserved: 6, reorderPoint: 12 },
    'SKU-0023': { available: 76, reserved: 9, reorderPoint: 12 },
    'SKU-0024': { available: 93, reserved: 2, reorderPoint: 12 },
    'SKU-0025': { available: 110, reserved: 5, reorderPoint: 12 },
    'SKU-0026': { available: 7, reserved: 8, reorderPoint: 12 },
    'SKU-0027': { available: 24, reserved: 1, reorderPoint: 12 },
    'SKU-0028': { available: 41, reserved: 4, reorderPoint: 12 },
    'SKU-0029': { available: 58, reserved: 7, reorderPoint: 12 },
    'SKU-0030': { available: 75, reserved: 0, reorderPoint: 12 },
    'SKU-0031': { available: 92, reserved: 3, reorderPoint: 12 },
    'SKU-0032': { available: 109, reserved: 6, reorderPoint: 12 },
    'SKU-0033': { available: 6, reserved: 9, reorderPoint: 12 },
    'SKU-0034': { available: 23, reserved: 2, reorderPoint: 12 },
    'SKU-0035': { available: 40, reserved: 5, reorderPoint: 12 },
    'SKU-0036': { available: 57, reserved: 8, reorderPoint: 12 },
    'SKU-0037': { available: 74, reserved: 1, reorderPoint: 12 },
    'SKU-0038': { available: 91, reserved: 4, reorderPoint: 12 },
    'SKU-0039': { available: 108, reserved: 7, reorderPoint: 12 },
    'SKU-0040': { available: 5, reserved: 0, reorderPoint: 12 },
    'SKU-0041': { available: 22, reserved: 3, reorderPoint: 12 },
    'SKU-0042': { available: 39, reserved: 6, reorderPoint: 12 },
    'SKU-0043': { available: 56, reserved: 9, reorderPoint: 12 },
    'SKU-0044': { available: 73, reserved: 2, reorderPoint: 12 },
    'SKU-0045': { available: 90, reserved: 5, reorderPoint: 12 },
  },
  'WH-US-WEST': {
    'SKU-0001': { available: 67, reserved: 3, reorderPoint: 12 },
    'SKU-0002': { available: 84, reserved: 6, reorderPoint: 12 },
    'SKU-0003': { available: 101, reserved: 9, reorderPoint: 12 },
    'SKU-0004': { available: 118, reserved: 2, reorderPoint: 12 },
    'SKU-0005': { available: 15, reserved: 5, reorderPoint: 12 },
    'SKU-0006': { available: 32, reserved: 8, reorderPoint: 12 },
    'SKU-0007': { available: 49, reserved: 1, reorderPoint: 12 },
    'SKU-0008': { available: 66, reserved: 4, reorderPoint: 12 },
    'SKU-0009': { available: 83, reserved: 7, reorderPoint: 12 },
    'SKU-0010': { available: 100, reserved: 0, reorderPoint: 12 },
    'SKU-0011': { available: 117, reserved: 3, reorderPoint: 12 },
    'SKU-0012': { available: 14, reserved: 6, reorderPoint: 12 },
    'SKU-0013': { available: 31, reserved: 9, reorderPoint: 12 },
    'SKU-0014': { available: 48, reserved: 2, reorderPoint: 12 },
    'SKU-0015': { available: 65, reserved: 5, reorderPoint: 12 },
    'SKU-0016': { available: 82, reserved: 8, reorderPoint: 12 },
    'SKU-0017': { available: 99, reserved: 1, reorderPoint: 12 },
    'SKU-0018': { available: 116, reserved: 4, reorderPoint: 12 },
    'SKU-0019': { available: 13, reserved: 7, reorderPoint: 12 },
    'SKU-0020': { available: 30, reserved: 0, reorderPoint: 12 },
    'SKU-0021': { available: 47, reserved: 3, reorderPoint: 12 },
    'SKU-0022': { available: 64, reserved: 6, reorderPoint: 12 },
    'SKU-0023': { available: 81, reserved: 9, reorderPoint: 12 },
    'SKU-0024': { available: 98, reserved: 2, reorderPoint: 12 },
    'SKU-0025': { available: 115, reserved: 5, reorderPoint: 12 },
    'SKU-0026': { available: 12, reserved: 8, reorderPoint: 12 },
    'SKU-0027': { available: 29, reserved: 1, reorderPoint: 12 },
    'SKU-0028': { available: 46, reserved: 4, reorderPoint: 12 },
    'SKU-0029': { available: 63, reserved: 7, reorderPoint: 12 },
    'SKU-0030': { available: 80, reserved: 0, reorderPoint: 12 },
    'SKU-0031': { available: 97, reserved: 3, reorderPoint: 12 },
    'SKU-0032': { available: 114, reserved: 6, reorderPoint: 12 },
    'SKU-0033': { available: 11, reserved: 9, reorderPoint: 12 },
    'SKU-0034': { available: 28, reserved: 2, reorderPoint: 12 },
    'SKU-0035': { available: 45, reserved: 5, reorderPoint: 12 },
    'SKU-0036': { available: 62, reserved: 8, reorderPoint: 12 },
    'SKU-0037': { available: 79, reserved: 1, reorderPoint: 12 },
    'SKU-0038': { available: 96, reserved: 4, reorderPoint: 12 },
    'SKU-0039': { available: 113, reserved: 7, reorderPoint: 12 },
    'SKU-0040': { available: 10, reserved: 0, reorderPoint: 12 },
    'SKU-0041': { available: 27, reserved: 3, reorderPoint: 12 },
    'SKU-0042': { available: 44, reserved: 6, reorderPoint: 12 },
    'SKU-0043': { available: 61, reserved: 9, reorderPoint: 12 },
    'SKU-0044': { available: 78, reserved: 2, reorderPoint: 12 },
    'SKU-0045': { available: 95, reserved: 5, reorderPoint: 12 },
  },
  'WH-US-EAST': {
    'SKU-0001': { available: 67, reserved: 3, reorderPoint: 12 },
    'SKU-0002': { available: 84, reserved: 6, reorderPoint: 12 },
    'SKU-0003': { available: 101, reserved: 9, reorderPoint: 12 },
    'SKU-0004': { available: 118, reserved: 2, reorderPoint: 12 },
    'SKU-0005': { available: 15, reserved: 5, reorderPoint: 12 },
    'SKU-0006': { available: 32, reserved: 8, reorderPoint: 12 },
    'SKU-0007': { available: 49, reserved: 1, reorderPoint: 12 },
    'SKU-0008': { available: 66, reserved: 4, reorderPoint: 12 },
    'SKU-0009': { available: 83, reserved: 7, reorderPoint: 12 },
    'SKU-0010': { available: 100, reserved: 0, reorderPoint: 12 },
    'SKU-0011': { available: 117, reserved: 3, reorderPoint: 12 },
    'SKU-0012': { available: 14, reserved: 6, reorderPoint: 12 },
    'SKU-0013': { available: 31, reserved: 9, reorderPoint: 12 },
    'SKU-0014': { available: 48, reserved: 2, reorderPoint: 12 },
    'SKU-0015': { available: 65, reserved: 5, reorderPoint: 12 },
    'SKU-0016': { available: 82, reserved: 8, reorderPoint: 12 },
    'SKU-0017': { available: 99, reserved: 1, reorderPoint: 12 },
    'SKU-0018': { available: 116, reserved: 4, reorderPoint: 12 },
    'SKU-0019': { available: 13, reserved: 7, reorderPoint: 12 },
    'SKU-0020': { available: 30, reserved: 0, reorderPoint: 12 },
    'SKU-0021': { available: 47, reserved: 3, reorderPoint: 12 },
    'SKU-0022': { available: 64, reserved: 6, reorderPoint: 12 },
    'SKU-0023': { available: 81, reserved: 9, reorderPoint: 12 },
    'SKU-0024': { available: 98, reserved: 2, reorderPoint: 12 },
    'SKU-0025': { available: 115, reserved: 5, reorderPoint: 12 },
    'SKU-0026': { available: 12, reserved: 8, reorderPoint: 12 },
    'SKU-0027': { available: 29, reserved: 1, reorderPoint: 12 },
    'SKU-0028': { available: 46, reserved: 4, reorderPoint: 12 },
    'SKU-0029': { available: 63, reserved: 7, reorderPoint: 12 },
    'SKU-0030': { available: 80, reserved: 0, reorderPoint: 12 },
    'SKU-0031': { available: 97, reserved: 3, reorderPoint: 12 },
    'SKU-0032': { available: 114, reserved: 6, reorderPoint: 12 },
    'SKU-0033': { available: 11, reserved: 9, reorderPoint: 12 },
    'SKU-0034': { available: 28, reserved: 2, reorderPoint: 12 },
    'SKU-0035': { available: 45, reserved: 5, reorderPoint: 12 },
    'SKU-0036': { available: 62, reserved: 8, reorderPoint: 12 },
    'SKU-0037': { available: 79, reserved: 1, reorderPoint: 12 },
    'SKU-0038': { available: 96, reserved: 4, reorderPoint: 12 },
    'SKU-0039': { available: 113, reserved: 7, reorderPoint: 12 },
    'SKU-0040': { available: 10, reserved: 0, reorderPoint: 12 },
    'SKU-0041': { available: 27, reserved: 3, reorderPoint: 12 },
    'SKU-0042': { available: 44, reserved: 6, reorderPoint: 12 },
    'SKU-0043': { available: 61, reserved: 9, reorderPoint: 12 },
    'SKU-0044': { available: 78, reserved: 2, reorderPoint: 12 },
    'SKU-0045': { available: 95, reserved: 5, reorderPoint: 12 },
  },
  'WH-EU-FRA': {
    'SKU-0001': { available: 62, reserved: 3, reorderPoint: 12 },
    'SKU-0002': { available: 79, reserved: 6, reorderPoint: 12 },
    'SKU-0003': { available: 96, reserved: 9, reorderPoint: 12 },
    'SKU-0004': { available: 113, reserved: 2, reorderPoint: 12 },
    'SKU-0005': { available: 10, reserved: 5, reorderPoint: 12 },
    'SKU-0006': { available: 27, reserved: 8, reorderPoint: 12 },
    'SKU-0007': { available: 44, reserved: 1, reorderPoint: 12 },
    'SKU-0008': { available: 61, reserved: 4, reorderPoint: 12 },
    'SKU-0009': { available: 78, reserved: 7, reorderPoint: 12 },
    'SKU-0010': { available: 95, reserved: 0, reorderPoint: 12 },
    'SKU-0011': { available: 112, reserved: 3, reorderPoint: 12 },
    'SKU-0012': { available: 9, reserved: 6, reorderPoint: 12 },
    'SKU-0013': { available: 26, reserved: 9, reorderPoint: 12 },
    'SKU-0014': { available: 43, reserved: 2, reorderPoint: 12 },
    'SKU-0015': { available: 60, reserved: 5, reorderPoint: 12 },
    'SKU-0016': { available: 77, reserved: 8, reorderPoint: 12 },
    'SKU-0017': { available: 94, reserved: 1, reorderPoint: 12 },
    'SKU-0018': { available: 111, reserved: 4, reorderPoint: 12 },
    'SKU-0019': { available: 8, reserved: 7, reorderPoint: 12 },
    'SKU-0020': { available: 25, reserved: 0, reorderPoint: 12 },
    'SKU-0021': { available: 42, reserved: 3, reorderPoint: 12 },
    'SKU-0022': { available: 59, reserved: 6, reorderPoint: 12 },
    'SKU-0023': { available: 76, reserved: 9, reorderPoint: 12 },
    'SKU-0024': { available: 93, reserved: 2, reorderPoint: 12 },
    'SKU-0025': { available: 110, reserved: 5, reorderPoint: 12 },
    'SKU-0026': { available: 7, reserved: 8, reorderPoint: 12 },
    'SKU-0027': { available: 24, reserved: 1, reorderPoint: 12 },
    'SKU-0028': { available: 41, reserved: 4, reorderPoint: 12 },
    'SKU-0029': { available: 58, reserved: 7, reorderPoint: 12 },
    'SKU-0030': { available: 75, reserved: 0, reorderPoint: 12 },
    'SKU-0031': { available: 92, reserved: 3, reorderPoint: 12 },
    'SKU-0032': { available: 109, reserved: 6, reorderPoint: 12 },
    'SKU-0033': { available: 6, reserved: 9, reorderPoint: 12 },
    'SKU-0034': { available: 23, reserved: 2, reorderPoint: 12 },
    'SKU-0035': { available: 40, reserved: 5, reorderPoint: 12 },
    'SKU-0036': { available: 57, reserved: 8, reorderPoint: 12 },
    'SKU-0037': { available: 74, reserved: 1, reorderPoint: 12 },
    'SKU-0038': { available: 91, reserved: 4, reorderPoint: 12 },
    'SKU-0039': { available: 108, reserved: 7, reorderPoint: 12 },
    'SKU-0040': { available: 5, reserved: 0, reorderPoint: 12 },
    'SKU-0041': { available: 22, reserved: 3, reorderPoint: 12 },
    'SKU-0042': { available: 39, reserved: 6, reorderPoint: 12 },
    'SKU-0043': { available: 56, reserved: 9, reorderPoint: 12 },
    'SKU-0044': { available: 73, reserved: 2, reorderPoint: 12 },
    'SKU-0045': { available: 90, reserved: 5, reorderPoint: 12 },
  },
};


// ============================================================================
// 2. INPUT VALIDATION, SANITIZATION & SECURITY HELPERS
// ============================================================================

class ValidationError extends Error {
  constructor(message, field, code = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
    this.code = code;
  }
}

class InputValidator {
  static assertNonEmptyString(value, fieldName) {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new ValidationError(`${fieldName} must be a non-empty string`, fieldName);
    }
    return value.trim();
  }

  static validateEmail(email) {
    const normalized = InputValidator.assertNonEmptyString(email, 'email').toLowerCase();
    const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
    if (!emailPattern.test(normalized)) {
      throw new ValidationError('Invalid email format', 'email', 'INVALID_EMAIL');
    }
    return normalized;
  }

  static validatePostalCode(code, countryCode = 'US') {
    const clean = InputValidator.assertNonEmptyString(code, 'postalCode');
    const patterns = {
      US: /^\d{5}(-\d{4})?$/,
      IN: /^\d{6}$/,
      UK: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i,
      CA: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i,
      DE: /^\d{5}$/,
    };
    const regex = patterns[countryCode] || /^[A-Z0-9 -]{3,12}$/i;
    if (!regex.test(clean)) {
      throw new ValidationError(`Invalid postal code for ${countryCode}`, 'postalCode', 'INVALID_POSTAL');
    }
    return clean;
  }

  static validatePhoneNumber(phone) {
    const clean = InputValidator.assertNonEmptyString(phone, 'phone').replace(/[\s()-]/g, '');
    if (!/^\+?\d{10,15}$/.test(clean)) {
      throw new ValidationError('Invalid phone number format', 'phone', 'INVALID_PHONE');
    }
    return clean;
  }

  static verifyLuhnChecksum(cardNumber) {
    const digits = String(cardNumber || '').replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) {
      return false;
    }
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i -= 1) {
      let digit = parseInt(digits.charAt(i), 10);
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  static sanitizeMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      return {};
    }
    const clean = {};
    const keys = Object.keys(metadata).slice(0, 25);
    for (const key of keys) {
      const val = metadata[key];
      if (typeof val === 'string') {
        clean[key] = val.slice(0, 256).replace(/[<>]/g, '');
      } else if (typeof val === 'number' || typeof val === 'boolean') {
        clean[key] = val;
      }
    }
    return clean;
  }
}

class CurrencyConverter {
  static convert(amount, fromCurrency = 'USD', toCurrency = 'USD') {
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 0) {
      throw new ValidationError('Amount must be a non-negative finite number', 'amount');
    }
    const fromRate = EXCHANGE_RATES[fromCurrency];
    const toRate = EXCHANGE_RATES[toCurrency];
    if (!fromRate || !toRate) {
      throw new ValidationError(`Unsupported currency pair: ${fromCurrency} -> ${toCurrency}`, 'currency');
    }
    const usdBase = num / fromRate;
    return Number((usdBase * toRate).toFixed(2));
  }

  static format(amount, currency = 'USD') {
    const symbols = { USD: '$', EUR: '€', GBP: '£', INR: '₹', CAD: 'CA$', AUD: 'A$' };
    const prefix = symbols[currency] || currency + ' ';
    return `${prefix}${Number(amount).toFixed(2)}`;
  }
}

// ============================================================================
// 3. PROMO CODE, TIERED DISCOUNT & LOYALTY ENGINE
// ============================================================================

const PROMO_RULES = {
  WELCOME10: { type: 'percent', value: 10, minSubtotal: 30, maxDiscount: 50, active: true },
  FESTIVE20: { type: 'percent', value: 20, minSubtotal: 100, maxDiscount: 120, active: true },
  FLAT25: { type: 'fixed', value: 25, minSubtotal: 150, maxDiscount: 25, active: true },
  VIP50: { type: 'fixed', value: 50, minSubtotal: 300, maxDiscount: 50, active: true },
  EXPIRED05: { type: 'percent', value: 5, minSubtotal: 10, maxDiscount: 10, active: false },
};

const LOYALTY_TIERS = {
  BRONZE: { multiplier: 1.0, extraDiscountPct: 0, freeShipping: false },
  SILVER: { multiplier: 1.25, extraDiscountPct: 2, freeShipping: false },
  GOLD: { multiplier: 1.5, extraDiscountPct: 5, freeShipping: true },
  PLATINUM: { multiplier: 2.0, extraDiscountPct: 8, freeShipping: true },
};

class DiscountEngine {
  static evaluatePromoCode(code, subtotal) {
    if (!code) {
      return { applied: false, discountAmount: 0, reason: 'No promo code provided' };
    }
    const normalized = String(code).trim().toUpperCase();
    const rule = PROMO_RULES[normalized];
    if (!rule) {
      return { applied: false, discountAmount: 0, reason: 'Unknown promo code' };
    }
    if (!rule.active) {
      return { applied: false, discountAmount: 0, reason: 'Promo code has expired' };
    }
    if (subtotal < rule.minSubtotal) {
      return {
        applied: false,
        discountAmount: 0,
        reason: `Minimum subtotal of ${rule.minSubtotal} required`,
      };
    }

    let rawDiscount = 0;
    if (rule.type === 'percent') {
      rawDiscount = (subtotal * rule.value) / 100;
    } else {
      rawDiscount = rule.value;
    }

    const capped = Math.min(rawDiscount, rule.maxDiscount, subtotal);
    return {
      applied: true,
      code: normalized,
      discountAmount: Number(capped.toFixed(2)),
      reason: 'Applied successfully',
    };
  }

  static calculateLoyaltyBenefit(tierName, subtotalAfterPromo) {
    const tier = LOYALTY_TIERS[tierName] || LOYALTY_TIERS.BRONZE;
    const discount = Number(((subtotalAfterPromo * tier.extraDiscountPct) / 100).toFixed(2));
    const pointsEarned = Math.floor(subtotalAfterPromo * tier.multiplier);
    return {
      tier: tierName || 'BRONZE',
      discount,
      pointsEarned,
      freeShippingEligible: tier.freeShipping,
    };
  }

  static computeVolumeDiscount(items) {
    let totalUnits = 0;
    for (const item of items) {
      totalUnits += Number(item.quantity || 0);
    }
    if (totalUnits >= 20) return 0.12;
    if (totalUnits >= 10) return 0.07;
    if (totalUnits >= 5) return 0.03;
    return 0;
  }
}


// ============================================================================
// 4. WAREHOUSE INVENTORY ALLOCATION & AUDIT TRAIL
// ============================================================================

class AuditLogger {
  constructor() {
    this.events = [];
  }

  record(category, action, metadata = {}) {
    const entry = {
      id: crypto.randomBytes(8).toString('hex'),
      timestamp: new Date().toISOString(),
      category,
      action,
      metadata: InputValidator.sanitizeMetadata(metadata),
    };
    this.events.push(entry);
    if (this.events.length > 500) {
      this.events.shift();
    }
    return entry;
  }

  getRecent(limit = 10) {
    return this.events.slice(-limit);
  }
}

class InventoryAllocator {
  constructor(inventoryStore, catalog, auditLogger) {
    this.inventory = JSON.parse(JSON.stringify(inventoryStore));
    this.catalogMap = new Map(catalog.map((p) => [p.sku, p]));
    this.audit = auditLogger;
    this.reservations = new Map();
  }

  getProduct(sku) {
    return this.catalogMap.get(sku) || null;
  }

  checkAvailability(sku, quantity) {
    let totalAvailable = 0;
    const perWarehouse = [];

    for (const [whId, stockMap] of Object.entries(this.inventory)) {
      const entry = stockMap[sku];
      if (!entry) continue;
      const net = Math.max(0, entry.available - entry.reserved);
      if (net > 0) {
        totalAvailable += net;
        perWarehouse.push({ warehouseId: whId, netAvailable: net });
      }
    }

    perWarehouse.sort((a, b) => b.netAvailable - a.netAvailable);
    return {
      sku,
      requested: quantity,
      inStock: totalAvailable >= quantity,
      totalAvailable,
      warehouses: perWarehouse,
    };
  }

  reserveItems(orderId, lineItems) {
    const allocations = [];
    for (const line of lineItems) {
      const product = this.getProduct(line.sku);
      if (!product) {
        throw new ValidationError(`Unknown SKU: ${line.sku}`, 'sku', 'UNKNOWN_SKU');
      }
      if (product.isDigital) {
        allocations.push({ sku: line.sku, warehouseId: 'DIGITAL', quantity: line.quantity });
        continue;
      }

      const check = this.checkAvailability(line.sku, line.quantity);
      if (!check.inStock) {
        throw new Error(`Insufficient stock for ${line.sku}: requested ${line.quantity}, available ${check.totalAvailable}`);
      }

      let remaining = line.quantity;
      for (const wh of check.warehouses) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, wh.netAvailable);
        this.inventory[wh.warehouseId][line.sku].reserved += take;
        allocations.push({ sku: line.sku, warehouseId: wh.warehouseId, quantity: take });
        remaining -= take;
      }
    }

    this.reservations.set(orderId, allocations);
    this.audit.record('INVENTORY', 'RESERVE_SUCCESS', { orderId, count: allocations.length });
    return allocations;
  }

  releaseReservation(orderId) {
    const allocations = this.reservations.get(orderId);
    if (!allocations) return false;
    for (const alloc of allocations) {
      if (alloc.warehouseId === 'DIGITAL') continue;
      const stock = this.inventory[alloc.warehouseId]?.[alloc.sku];
      if (stock) {
        stock.reserved = Math.max(0, stock.reserved - alloc.quantity);
      }
    }
    this.reservations.delete(orderId);
    this.audit.record('INVENTORY', 'RESERVE_RELEASED', { orderId });
    return true;
  }
}

// ============================================================================
// 5. AUTHENTICATION, RBAC & SESSION SERVICE (CONTAINS CRITICAL BUG #1)
// ============================================================================

class AuthSessionService {
  constructor(auditLogger) {
    this.audit = auditLogger;
    this.activeSessions = new Map();
    this.revokedTokens = new Set();
  }

  createSession(user) {
    const email = InputValidator.validateEmail(user.email);
    const sessionId = crypto.randomBytes(16).toString('hex');
    const payload = {
      sessionId,
      userId: user.id,
      email,
      role: user.role || 'Customer',
      issuedAt: Date.now(),
      expiresAt: Date.now() + PLATFORM_CONFIG.sessionTtlSeconds * 1000,
    };
    const token = Buffer.from(JSON.stringify(payload)).toString('base64url');
    this.activeSessions.set(sessionId, payload);
    this.audit.record('AUTH', 'SESSION_CREATED', { userId: user.id, role: payload.role });
    return { token, session: payload };
  }

  hasPermission(role, permission) {
    const perms = ROLE_PERMISSIONS[role] || [];
    return perms.includes('*') || perms.includes(permission);
  }

  revokeSession(token) {
    this.revokedTokens.add(token);
    this.audit.record('AUTH', 'SESSION_REVOKED');
  }

  /**
   * Verify access token and optionally validate privileged checkout signing secret.
   * BUG #1 (CRITICAL - Auth/JWT): References undeclared `jwtMasterSigningSecret`
   * when `requireStrictSignature` is enabled.
   */
  verifyAccessToken(token, options = { requireStrictSignature: false }) {
    if (!token || typeof token !== 'string') {
      throw new Error('Unauthorized: missing JWT access token');
    }
    if (this.revokedTokens.has(token)) {
      throw new Error('Unauthorized: session token has been revoked');
    }

    let decoded;
    try {
      decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    } catch {
      throw new Error('Unauthorized: malformed JWT token');
    }

    if (!decoded.sessionId || decoded.expiresAt < Date.now()) {
      throw new Error('Unauthorized: session expired');
    }

    if (options.requireStrictSignature) {
      // CRITICAL BUG #1: jwtMasterSigningSecret is never defined in module scope!
      const signatureDigest = crypto
        .createHmac('sha256', jwtMasterSigningSecret)
        .update(decoded.sessionId)
        .digest('hex');
      decoded.signatureDigest = signatureDigest;
    }

    return decoded;
  }
}


// ============================================================================
// 6. FRAUD SCORING, TAX & SHIPPING CALCULATOR
// ============================================================================

class FraudRiskAnalyzer {
  static scoreOrder({ user, amountUsd, shippingCountry, billingCountry, itemsCount }) {
    let riskScore = 0;
    const flags = [];

    if (amountUsd > 2500) {
      riskScore += 30;
      flags.push('HIGH_ORDER_VALUE');
    }
    if (shippingCountry && billingCountry && shippingCountry !== billingCountry) {
      riskScore += 25;
      flags.push('CROSS_BORDER_MISMATCH');
    }
    if (itemsCount > 15) {
      riskScore += 15;
      flags.push('BULK_QUANTITY');
    }
    if (!user || !user.verifiedEmail) {
      riskScore += 20;
      flags.push('UNVERIFIED_ACCOUNT');
    }

    const level = riskScore >= 60 ? 'HIGH' : riskScore >= 30 ? 'MEDIUM' : 'LOW';
    return { riskScore, level, flags, blocked: riskScore >= 80 };
  }
}

class ShippingAndTaxCalculator {
  static calculateShipping(lineItems, catalogMap, shippingMethod, freeShippingEligible) {
    let totalWeight = 0;
    let physicalSubtotal = 0;
    let allDigital = true;

    for (const item of lineItems) {
      const product = catalogMap.get(item.sku);
      if (!product) continue;
      if (!product.isDigital) {
        allDigital = false;
        totalWeight += product.weightKg * item.quantity;
        physicalSubtotal += product.unitPrice * item.quantity;
      }
    }

    if (allDigital) {
      return { method: 'DIGITAL_INSTANT', cost: 0, etaDays: [0, 0] };
    }

    const zone = SHIPPING_ZONES[shippingMethod] || SHIPPING_ZONES.DOMESTIC_STANDARD;
    if (freeShippingEligible || physicalSubtotal >= zone.freeThreshold) {
      return { method: shippingMethod, cost: 0, etaDays: zone.etaDays };
    }

    const cost = Number((zone.base + totalWeight * zone.perKg).toFixed(2));
    return { method: shippingMethod, cost, etaDays: zone.etaDays };
  }

  static calculateTax(regionCode, taxablePhysical, taxableDigital) {
    const rule = REGIONAL_TAX_RULES[regionCode] || { rate: 0.08, name: 'Default Tax', digitalTaxable: true };
    const taxableBase = taxablePhysical + (rule.digitalTaxable ? taxableDigital : 0);
    const taxAmount = Number((taxableBase * rule.rate).toFixed(2));
    return {
      regionCode,
      taxName: rule.name,
      rate: rule.rate,
      taxAmount,
    };
  }
}

// ============================================================================
// 7. CHECKOUT PIPELINE (CONTAINS CRITICAL BUG #2)
// ============================================================================

class CheckoutPipeline {
  constructor({ allocator, authService, repository, auditLogger }) {
    this.allocator = allocator;
    this.auth = authService;
    this.repo = repository;
    this.audit = auditLogger;
  }

  enrichCartItems(rawItems) {
    return rawItems.map((item) => {
      const product = this.allocator.getProduct(item.sku);
      if (!product) {
        throw new ValidationError(`Product ${item.sku} does not exist`, 'sku');
      }
      if (item.isComplimentaryGift) {
        // Complimentary bundle item intentionally omits pricing object in upstream payload
        return {
          sku: product.sku,
          name: product.name,
          quantity: item.quantity || 1,
          isDigital: product.isDigital,
          pricing: undefined,
        };
      }
      return {
        sku: product.sku,
        name: product.name,
        quantity: item.quantity || 1,
        isDigital: product.isDigital,
        pricing: {
          unitPrice: product.unitPrice,
          currency: 'USD',
        },
      };
    });
  }

  /**
   * Compute final totals across all enriched checkout line items.
   * BUG #2 (CRITICAL - Checkout/Pricing): Reads `orderLine.pricing.unitPrice`
   * without guarding against `orderLine.pricing === undefined` on gift/bundle lines.
   */
  finalizeOrderTotals(enrichedLines, options = {}) {
    let physicalSubtotal = 0;
    let digitalSubtotal = 0;

    for (const orderLine of enrichedLines) {
      // CRITICAL BUG #2: Crashes with TypeError when orderLine.pricing is undefined!
      const lineTotal = Number((orderLine.pricing.unitPrice * orderLine.quantity).toFixed(2));
      if (orderLine.isDigital) {
        digitalSubtotal += lineTotal;
      } else {
        physicalSubtotal += lineTotal;
      }
    }

    const subtotal = Number((physicalSubtotal + digitalSubtotal).toFixed(2));
    const promo = DiscountEngine.evaluatePromoCode(options.promoCode, subtotal);
    const afterPromo = Math.max(0, subtotal - promo.discountAmount);
    const loyalty = DiscountEngine.calculateLoyaltyBenefit(options.loyaltyTier, afterPromo);
    const discountedTotal = Math.max(0, afterPromo - loyalty.discount);

    const shipping = ShippingAndTaxCalculator.calculateShipping(
      enrichedLines,
      this.allocator.catalogMap,
      options.shippingMethod || 'DOMESTIC_STANDARD',
      loyalty.freeShippingEligible
    );

    const discountRatio = subtotal > 0 ? discountedTotal / subtotal : 1;
    const tax = ShippingAndTaxCalculator.calculateTax(
      options.regionCode || 'US-CA',
      physicalSubtotal * discountRatio,
      digitalSubtotal * discountRatio
    );

    const grandTotal = Number((discountedTotal + shipping.cost + tax.taxAmount).toFixed(2));
    return {
      subtotal,
      promoDiscount: promo.discountAmount,
      loyaltyDiscount: loyalty.discount,
      shippingCost: shipping.cost,
      taxAmount: tax.taxAmount,
      grandTotal,
      pointsEarned: loyalty.pointsEarned,
    };
  }

  async processCheckout({ token, user, cartItems, payment, shipping }) {
    const session = this.auth.verifyAccessToken(token, { requireStrictSignature: false });
    if (!this.auth.hasPermission(session.role, 'order:create')) {
      throw new Error('Forbidden: account cannot place orders');
    }

    const orderId = `ORD-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const enrichedLines = this.enrichCartItems(cartItems);
    const totals = this.finalizeOrderTotals(enrichedLines, shipping);

    const risk = FraudRiskAnalyzer.scoreOrder({
      user,
      amountUsd: totals.grandTotal,
      shippingCountry: shipping.countryCode,
      billingCountry: payment.billingCountry,
      itemsCount: enrichedLines.reduce((acc, i) => acc + i.quantity, 0),
    });

    if (risk.blocked) {
      throw new Error(`Order blocked by fraud analyzer (${risk.flags.join(', ')})`);
    }

    this.allocator.reserveItems(orderId, enrichedLines);
    const saved = await this.repo.commitOrderRecord({
      orderId,
      userId: user.id,
      items: enrichedLines,
      totals,
      risk,
      simulateDbTimeout: Boolean(shipping.simulateDbTimeout),
    });

    this.audit.record('CHECKOUT', 'ORDER_COMPLETED', { orderId, total: totals.grandTotal });
    return saved;
  }
}

// ============================================================================
// 8. DATABASE REPOSITORY & REPORTING ANALYTICS (CONTAINS HIGH BUG #3)
// ============================================================================

class DatabaseOrderRepository {
  constructor(auditLogger) {
    this.audit = auditLogger;
    this.orders = new Map();
  }

  /**
   * Persist finalized order transaction to MongoDB collection.
   * BUG #3 (HIGH - Database/Mongo): Throws MongoServerSelectionError timeout
   * when transaction commit hits replica set / schema lock condition.
   */
  async commitOrderRecord(orderRecord) {
    if (orderRecord.simulateDbTimeout) {
      throw new Error(
        'MongoServerSelectionError: database schema query timeout on orders collection during transaction commit'
      );
    }

    const persisted = {
      ...orderRecord,
      persistedAt: new Date().toISOString(),
      version: 1,
    };
    this.orders.set(orderRecord.orderId, persisted);
    this.audit.record('DATABASE', 'ORDER_PERSISTED', { orderId: orderRecord.orderId });
    return persisted;
  }

  getOrderById(orderId) {
    return this.orders.get(orderId) || null;
  }

  listOrdersByUser(userId) {
    const results = [];
    for (const order of this.orders.values()) {
      if (order.userId === userId) {
        results.push(order);
      }
    }
    return results;
  }
}

class RevenueAnalyticsService {
  constructor(repository) {
    this.repo = repository;
  }

  generateDailySummary() {
    let totalRevenue = 0;
    let totalTax = 0;
    let totalShipping = 0;
    let orderCount = 0;

    for (const order of this.repo.orders.values()) {
      orderCount += 1;
      totalRevenue += order.totals.grandTotal;
      totalTax += order.totals.taxAmount;
      totalShipping += order.totals.shippingCost;
    }

    return {
      orderCount,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalTax: Number(totalTax.toFixed(2)),
      totalShipping: Number(totalShipping.toFixed(2)),
      averageOrderValue: orderCount > 0 ? Number((totalRevenue / orderCount).toFixed(2)) : 0,
    };
  }
}


// ============================================================================
// 9. CATALOG COMPLIANCE & REGIONAL AUDIT MATRIX
// ============================================================================

const RegionalComplianceMatrix = {
  validateRegionRule_01(orderInput) {
    const sku = 'SKU-0001';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_02(orderInput) {
    const sku = 'SKU-0002';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_03(orderInput) {
    const sku = 'SKU-0003';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_04(orderInput) {
    const sku = 'SKU-0004';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_05(orderInput) {
    const sku = 'SKU-0005';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_06(orderInput) {
    const sku = 'SKU-0006';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_07(orderInput) {
    const sku = 'SKU-0007';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_08(orderInput) {
    const sku = 'SKU-0008';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_09(orderInput) {
    const sku = 'SKU-0009';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_10(orderInput) {
    const sku = 'SKU-0010';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_11(orderInput) {
    const sku = 'SKU-0011';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_12(orderInput) {
    const sku = 'SKU-0012';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_13(orderInput) {
    const sku = 'SKU-0013';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_14(orderInput) {
    const sku = 'SKU-0014';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_15(orderInput) {
    const sku = 'SKU-0015';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_16(orderInput) {
    const sku = 'SKU-0016';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_17(orderInput) {
    const sku = 'SKU-0017';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_18(orderInput) {
    const sku = 'SKU-0018';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_19(orderInput) {
    const sku = 'SKU-0019';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_20(orderInput) {
    const sku = 'SKU-0020';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_21(orderInput) {
    const sku = 'SKU-0021';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_22(orderInput) {
    const sku = 'SKU-0022';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_23(orderInput) {
    const sku = 'SKU-0023';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_24(orderInput) {
    const sku = 'SKU-0024';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_25(orderInput) {
    const sku = 'SKU-0025';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_26(orderInput) {
    const sku = 'SKU-0026';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_27(orderInput) {
    const sku = 'SKU-0027';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_28(orderInput) {
    const sku = 'SKU-0028';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_29(orderInput) {
    const sku = 'SKU-0029';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_30(orderInput) {
    const sku = 'SKU-0030';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_31(orderInput) {
    const sku = 'SKU-0031';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_32(orderInput) {
    const sku = 'SKU-0032';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_33(orderInput) {
    const sku = 'SKU-0033';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_34(orderInput) {
    const sku = 'SKU-0034';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_35(orderInput) {
    const sku = 'SKU-0035';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_36(orderInput) {
    const sku = 'SKU-0036';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_37(orderInput) {
    const sku = 'SKU-0037';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_38(orderInput) {
    const sku = 'SKU-0038';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_39(orderInput) {
    const sku = 'SKU-0039';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_40(orderInput) {
    const sku = 'SKU-0040';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_41(orderInput) {
    const sku = 'SKU-0041';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_42(orderInput) {
    const sku = 'SKU-0042';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_43(orderInput) {
    const sku = 'SKU-0043';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_44(orderInput) {
    const sku = 'SKU-0044';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  validateRegionRule_45(orderInput) {
    const sku = 'SKU-0045';
    const item = PRODUCT_CATALOG.find((p) => p.sku === sku);
    if (!item) {
      return { sku, valid: false, reason: 'Missing catalog definition' };
    }
    const whAvailable = WAREHOUSE_INVENTORY['WH-BLR-01']?.[sku]?.available || 0;
    const taxPreview = Number((item.unitPrice * 0.18).toFixed(2));
    return {
      sku,
      category: item.category,
      unitPrice: item.unitPrice,
      taxPreview,
      blrStock: whAvailable,
      valid: item.unitPrice > 0 && whAvailable >= 0,
    };
  },
  runFullAudit() {
    const report = [];
    for (let i = 1; i <= 45; i += 1) {
      const fnName = `validateRegionRule_${String(i).padStart(2, '0')}`;
      if (typeof this[fnName] === 'function') {
        report.push(this[fnName]({}));
      }
    }
    return report;
  },
};


// ============================================================================
// 10. ENTERPRISE DEMO RUNNER (RUN IN VS CODE WITH BUGSENSE EXTENSION)
// ============================================================================

async function runEnterprisePlatformDemo(bugScenario = 2) {
  console.log('[Boot] Initializing Enterprise Commerce & Auth Platform...');
  const auditLogger = new AuditLogger();
  const allocator = new InventoryAllocator(WAREHOUSE_INVENTORY, PRODUCT_CATALOG, auditLogger);
  const authService = new AuthSessionService(auditLogger);
  const repository = new DatabaseOrderRepository(auditLogger);
  const checkout = new CheckoutPipeline({ allocator, authService, repository, auditLogger });
  const analytics = new RevenueAnalyticsService(repository);

  // Step 1: Run compliance matrix across all 45 SKUs
  const complianceResults = RegionalComplianceMatrix.runFullAudit();
  console.log(`[Compliance] Verified ${complianceResults.length} catalog SKUs successfully.`);

  // Step 2: Authenticate a verified customer & run a clean baseline order
  const demoUser = {
    id: 'usr_90210',
    email: InputValidator.validateEmail('shreesha.customer@enterprise.io'),
    role: 'Customer',
    verifiedEmail: true,
  };
  const { token } = authService.createSession(demoUser);
  console.log(`[Auth] Session issued for ${demoUser.email}.`);

  const baselineOrder = await checkout.processCheckout({
    token,
    user: demoUser,
    cartItems: [
      { sku: 'SKU-0001', quantity: 2 },
      { sku: 'SKU-0006', quantity: 1 },
    ],
    payment: { billingCountry: 'IN' },
    shipping: {
      countryCode: 'IN',
      regionCode: 'IN-KA',
      promoCode: 'WELCOME10',
      loyaltyTier: 'GOLD',
      shippingMethod: 'DOMESTIC_STANDARD',
    },
  });
  console.log(
    `[Checkout] Baseline order ${baselineOrder.orderId} succeeded: ${CurrencyConverter.format(
      baselineOrder.totals.grandTotal
    )}`
  );
  console.log('[Analytics] Daily Summary:', JSON.stringify(analytics.generateDailySummary()));

  // Step 3: Trigger selected real runtime bug for BugSense AI live capture!
  //   Scenario 1 -> Critical Auth/JWT ReferenceError (auto-assigns to Vinay)
  //   Scenario 2 -> Critical Checkout TypeError     (auto-assigns to Shreesha)
  //   Scenario 3 -> High Database Timeout Error     (auto-assigns to Vikki)
  console.log(`\n[Demo] Executing production workflow scenario #${bugScenario}...`);

  if (bugScenario === 1) {
    authService.verifyAccessToken(token, { requireStrictSignature: true });
  } else if (bugScenario === 2) {
    await checkout.processCheckout({
      token,
      user: demoUser,
      cartItems: [
        { sku: 'SKU-0002', quantity: 1 },
        { sku: 'SKU-0003', quantity: 1, isComplimentaryGift: true },
      ],
      payment: { billingCountry: 'US' },
      shipping: {
        countryCode: 'US',
        regionCode: 'US-CA',
        promoCode: 'FESTIVE20',
        loyaltyTier: 'SILVER',
      },
    });
  } else if (bugScenario === 3) {
    await checkout.processCheckout({
      token,
      user: demoUser,
      cartItems: [{ sku: 'SKU-0004', quantity: 1 }],
      payment: { billingCountry: 'US' },
      shipping: {
        countryCode: 'US',
        regionCode: 'US-NY',
        simulateDbTimeout: true,
      },
    });
  }
}

// Change scenario number (1, 2, or 3) to demo different critical bugs & auto-assignees:
const ACTIVE_BUG_SCENARIO = 2;
runEnterprisePlatformDemo(ACTIVE_BUG_SCENARIO);
