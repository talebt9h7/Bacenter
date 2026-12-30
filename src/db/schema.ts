import { sql } from 'drizzle-orm';
import { pgTable, serial, text, integer, timestamp, uniqueIndex, jsonb, boolean, customType, index } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType() { return 'bytea'; } });

export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  description: text('description').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  image: text('image'),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  // Category page heading and banner (see drizzle/0035). Row 'all' is the "Shop all" page.
  eyebrow: text('eyebrow').notNull().default(''),
  eyebrowAr: text('eyebrow_ar').notNull().default(''),
  headline: text('headline').notNull().default(''),
  headlineAr: text('headline_ar').notNull().default(''),
  bannerActive: boolean('banner_active').notNull().default(false),
  bannerImage: text('banner_image').notNull().default(''),
  bannerMobileImage: text('banner_mobile_image').notNull().default(''),
  bannerTitle: text('banner_title').notNull().default(''),
  bannerTitleAr: text('banner_title_ar').notNull().default(''),
  bannerSubtitle: text('banner_subtitle').notNull().default(''),
  bannerSubtitleAr: text('banner_subtitle_ar').notNull().default(''),
  bannerCta: text('banner_cta').notNull().default(''),
  bannerCtaAr: text('banner_cta_ar').notNull().default(''),
  bannerHref: text('banner_href').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('categories_active_idx').on(table.active), index('categories_sort_idx').on(table.sortOrder)]);

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  subtitle: text('subtitle').notNull().default(''),
  subtitleAr: text('subtitle_ar').notNull().default(''),
  description: text('description').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  priceCents: integer('price_cents').notNull(),
  salePriceIqd: integer('sale_price_iqd').notNull().default(0),
  wholesalePriceIqd: integer('wholesale_price_iqd').notNull().default(0),
  category: text('category').notNull(),
  capacity: text('capacity'),
  badge: text('badge'),
  badgeAr: text('badge_ar'),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  specifications: jsonb('specifications').$type<string[]>().notNull().default([]),
  warranty: text('warranty').notNull().default(''),
  materials: text('materials').notNull().default(''),
  storyImages: jsonb('story_images').$type<string[]>().notNull().default([]),
  dimensions: text('dimensions').notNull().default(''),
  dimensionsImage: text('dimensions_image').notNull().default(''),
  // Structured bilingual product-page content; see src/lib/product-details.ts.
  details: jsonb('details').notNull().default({}),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  published: boolean('published').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productVariants = pgTable('product_variants', {
  id: serial('id').primaryKey(),
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  hex: text('hex').notNull().default('#333333'),
  stock: integer('stock').notNull().default(0),
  images: jsonb('images').$type<string[]>().notNull().default([]),
  primaryIndex: integer('primary_index').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  /** Optional size ('' = no sizes). A sized product has one variant per colour × size. */
  size: text('size').notNull().default(''),
  sizeAr: text('size_ar').notNull().default(''),
  /** Price of this size in IQD; null = the product price. */
  priceIqd: integer('price_iqd'),
  /** Optional short product video shown as the second slide of this colour's gallery ('' = none), and its cover image. */
  video: text('video').notNull().default(''),
  videoPoster: text('video_poster').notNull().default(''),
}, (table) => [index('variants_product_idx').on(table.productId)]);

export const inventoryBatches = pgTable('inventory_batches', {
  id: serial('id').primaryKey(),
  variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'cascade' }),
  batchNumber: text('batch_number').notNull(),
  quantityReceived: integer('quantity_received').notNull(),
  quantityRemaining: integer('quantity_remaining').notNull(),
  purchaseCostIqd: integer('purchase_cost_iqd'),
  purchaseCostUsdCents: integer('purchase_cost_usd_cents'),
  purchaseExchangeRate: integer('purchase_exchange_rate'),
  salePriceCents: integer('sale_price_cents'),
  salePriceIqd: integer('sale_price_iqd'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
  notes: text('notes'),
}, (table) => [index('batches_variant_idx').on(table.variantId), index('batches_received_idx').on(table.receivedAt)]);

export const inventoryMovements = pgTable('inventory_movements', {
  id: serial('id').primaryKey(),
  variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'cascade' }),
  delta: integer('delta').notNull(),
  stockAfter: integer('stock_after').notNull(),
  reason: text('reason').notNull(),
  reference: text('reference'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('movements_variant_idx').on(table.variantId)]);

export const media = pgTable('media', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cartItems = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('cart_session_variant').on(table.sessionId, table.variantId)]);

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportMessages = pgTable('support_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  phone: text('phone').notNull().unique(),
  name: text('name').notNull(),
  email: text('email'),
  governorate: text('governorate'),
  ordersCount: integer('orders_count').notNull().default(0),
  totalSpent: integer('total_spent').notNull().default(0),
  note: text('note'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  preferredChannel: text('preferred_channel').notNull().default('whatsapp'),
  lastContactAt: timestamp('last_contact_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  lastOrderAt: timestamp('last_order_at'),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  sessionId: text('session_id').notNull(),
  customerId: integer('customer_id'),
  email: text('email').notNull(),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  governorate: text('governorate').notNull().default(''),
  address: jsonb('address').notNull(),
  items: jsonb('items').notNull(),
  // Units the customer handed back at delivery (partial return); the delivered quantities stay in items.
  returnedItems: jsonb('returned_items').notNull().default([]),
  currency: text('currency').notNull().default('USD'),
  exchangeRate: integer('exchange_rate').notNull().default(1),
  subtotalCents: integer('subtotal_cents').notNull(),
  shippingCents: integer('shipping_cents').notNull(),
  discountCents: integer('discount_cents').notNull().default(0),
  codFeeCents: integer('cod_fee_cents').notNull().default(0),
  totalCents: integer('total_cents').notNull(),
  profitIqd: integer('profit_iqd'),
  couponCode: text('coupon_code'),
  paymentMethod: text('payment_method').notNull().default('cod'),
  paymentStatus: text('payment_status').notNull().default('unpaid'),
  status: text('status').notNull().default('pending'),
  customerNote: text('customer_note'),
  adminNote: text('admin_note'),
  trackingNumber: text('tracking_number'),
  courier: text('courier'),
  source: text('source').notNull().default('website'),
  sourceNote: text('source_note'),
  // Set when the order reaches 'delivered'; revenue and profit are recognised on this date.
  deliveredAt: timestamp('delivered_at'),
  // Wholesale credit invoices: how much of the total has been received so far.
  paidCents: integer('paid_cents').notNull().default(0),
  // Accounts: how the order reaches the customer and where its money ends up.
  /** 'courier' (a delivery company carries it) or 'pickup' (handed over in the shop). */
  fulfillment: text('fulfillment').notNull().default('courier'),
  courierId: integer('courier_id'),
  /** What the delivery company charges for this order (its fee, or its return fee when returned). */
  courierFeeIqd: integer('courier_fee_iqd'),
  /** The courier settlement (statement) that closed this order with the delivery company. */
  settlementId: integer('settlement_id'),
  /** Where the money was received: 'cash' | 'master' | 'qaseh'. */
  paidTo: text('paid_to'),
  paidAt: timestamp('paid_at'),
  /** Al Qaseh commission kept from an electronic payment. */
  gatewayFeeIqd: integer('gateway_fee_iqd').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('orders_status_idx').on(table.status), index('orders_phone_idx').on(table.phone), index('orders_courier_idx').on(table.courierId), index('orders_settlement_idx').on(table.settlementId)]);

/** Delivery companies. Their fee per order depends on the governorate (rates), else defaultFeeIqd. */
export const couriers = pgTable('couriers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  defaultFeeIqd: integer('default_fee_iqd').notNull().default(0),
  returnFeeIqd: integer('return_fee_iqd').notNull().default(0),
  rates: jsonb('rates').notNull().default({}),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/** Money received from a delivery company for a set of orders (the company's statement). */
export const courierSettlements = pgTable('courier_settlements', {
  id: serial('id').primaryKey(),
  courierId: integer('courier_id').notNull().references(() => couriers.id),
  expectedIqd: integer('expected_iqd').notNull(),
  receivedIqd: integer('received_iqd').notNull(),
  account: text('account').notNull(),
  settledAt: timestamp('settled_at').defaultNow().notNull(),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('courier_settlements_courier_idx').on(table.courierId)]);

/** A delivery company's PDF statement, kept line by line beside the settlement it created. */
export const courierStatements = pgTable('courier_statements', {
  id: serial('id').primaryKey(),
  courierId: integer('courier_id').notNull().references(() => couriers.id),
  settlementId: integer('settlement_id').notNull().references(() => courierSettlements.id, { onDelete: 'cascade' }),
  statementNo: text('statement_no').notNull(),
  statementAt: timestamp('statement_at').notNull(),
  fileName: text('file_name'),
  grossIqd: integer('gross_iqd').notNull(),
  feesIqd: integer('fees_iqd').notNull(),
  netIqd: integer('net_iqd').notNull(),
  /** The part that belongs to orders from before this system, and where it was recorded. */
  oldNetIqd: integer('old_net_iqd').notNull().default(0),
  oldPaymentId: integer('old_payment_id'),
  oldMovementId: integer('old_movement_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('courier_statements_no_idx').on(table.courierId, table.statementNo), index('courier_statements_settlement_idx').on(table.settlementId)]);

export const courierStatementRows = pgTable('courier_statement_rows', {
  id: serial('id').primaryKey(),
  statementId: integer('statement_id').notNull().references(() => courierStatements.id, { onDelete: 'cascade' }),
  serial: integer('serial').notNull(),
  waybill: text('waybill').notNull(),
  phone: text('phone').notNull(),
  governorate: text('governorate').notNull().default(''),
  rowDate: text('row_date').notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  oldAmountIqd: integer('old_amount_iqd'),
  feeIqd: integer('fee_iqd').notNull(),
  note: text('note').notNull().default(''),
  /** 'match' | 'diff' | 'none' | 'old' | 'dup' (see courier-statement.ts). */
  kind: text('kind').notNull(),
  reason: text('reason').notNull().default(''),
  orderId: integer('order_id'),
  /** The order's fields before this line settled it, so deleting the statement restores them. */
  orderBefore: jsonb('order_before'),
  movementId: integer('movement_id'),
  resolvedAt: timestamp('resolved_at'),
  resolution: text('resolution'),
  /** The company's printed values for the fields corrected afterwards; null while the line is as printed. */
  original: jsonb('original'),
  editedAt: timestamp('edited_at'),
}, (table) => [index('courier_statement_rows_statement_idx').on(table.statementId), index('courier_statement_rows_waybill_idx').on(table.waybill), index('courier_statement_rows_order_idx').on(table.orderId)]);

/** Money moved by hand: opening balances, transfers between accounts, partner withdrawals, deposits. */
export const moneyMovements = pgTable('money_movements', {
  id: serial('id').primaryKey(),
  kind: text('kind').notNull(),
  fromAccount: text('from_account'),
  toAccount: text('to_account'),
  amountIqd: integer('amount_iqd').notNull(),
  movedAt: timestamp('moved_at').defaultNow().notNull(),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderEvents = pgTable('order_events', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  message: text('message').notNull(),
  /** Who did it: owner, user, customer or system. Null on events older than this column. */
  actorType: text('actor_type'),
  actorName: text('actor_name'),
  /** Every field that changed, as OrderChange[] (see lib/order-changes.ts). */
  changes: jsonb('changes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('events_order_idx').on(table.orderId)]);

/** Electronic payment attempts (ZainCash / FIB). `token` is the public id used in the pay page URL. */
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  provider: text('provider').notNull(),
  mode: text('mode').notNull().default('test'),
  status: text('status').notNull().default('pending'),
  amountIqd: integer('amount_iqd').notNull(),
  externalRef: text('external_ref').notNull(),
  providerRef: text('provider_ref'),
  redirectUrl: text('redirect_url'),
  details: jsonb('details').notNull().default({}),
  error: text('error'),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('payments_order_idx').on(table.orderId), index('payments_provider_ref_idx').on(table.providerRef)]);

export const shippingZones = pgTable('shipping_zones', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  rate: integer('rate').notNull().default(5000),
  minDays: integer('min_days').notNull().default(2),
  maxDays: integer('max_days').notNull().default(4),
  enabled: boolean('enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

// Time-limited sales on products. Prices are recomputed at read time, so a sale starts and
// ends exactly on time without touching the products' regular price.
export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  type: text('type').notNull().default('percent'), // percent | amount (off each unit) | price (fixed sale price)
  value: integer('value').notNull(),
  scope: text('scope').notNull().default('all'), // all | categories | products
  categoryIds: text('category_ids').array().notNull().default([]),
  productIds: text('product_ids').array().notNull().default([]),
  startsAt: timestamp('starts_at').notNull(),
  endsAt: timestamp('ends_at').notNull(),
  active: boolean('active').notNull().default(true),
  showCountdown: boolean('show_countdown').notNull().default(true),
  showOnHome: boolean('show_on_home').notNull().default(true),
  badge: text('badge').notNull().default(''),
  badgeAr: text('badge_ar').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('promotions_window_idx').on(table.active, table.endsAt)]);

export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  type: text('type').notNull().default('percent'),
  value: integer('value').notNull(),
  minSubtotal: integer('min_subtotal').notNull().default(0),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  freeShipping: boolean('free_shipping').notNull().default(false),
  active: boolean('active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const banners = pgTable('banners', {
  id: serial('id').primaryKey(),
  kind: text('kind').notNull().default('hero'),
  categoryId: text('category_id'),
  title: text('title').notNull(),
  titleAr: text('title_ar'),
  subtitle: text('subtitle'),
  subtitleAr: text('subtitle_ar'),
  ctaLabel: text('cta_label'),
  ctaLabelAr: text('cta_label_ar'),
  href: text('href').notNull().default('/'),
  image: text('image').notNull(),
  mobileImage: text('mobile_image'),
  badge: text('badge'),
  badgeAr: text('badge_ar'),
  active: boolean('active').notNull().default(true),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contentPages = pgTable('content_pages', {
  slug: text('slug').primaryKey(),
  eyebrow: text('eyebrow').notNull().default(''),
  eyebrowAr: text('eyebrow_ar').notNull().default(''),
  title: text('title').notNull(),
  titleAr: text('title_ar').notNull().default(''),
  subtitle: text('subtitle').notNull().default(''),
  subtitleAr: text('subtitle_ar').notNull().default(''),
  image: text('image'),
  sections: jsonb('sections').$type<{ title: string; text: string }[]>().notNull().default([]),
  sectionsAr: jsonb('sections_ar').$type<{ title: string; text: string }[]>().notNull().default([]),
  faqs: jsonb('faqs').$type<{ question: string; answer: string }[]>().notNull().default([]),
  faqsAr: jsonb('faqs_ar').$type<{ question: string; answer: string }[]>().notNull().default([]),
  published: boolean('published').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const videoStories = pgTable('video_stories', {
  id: serial('id').primaryKey(),
  youtubeId: text('youtube_id').notNull(),
  title: text('title').notNull().default(''),
  titleAr: text('title_ar').notNull().default(''),
  cta: text('cta').notNull().default('Watch now'),
  ctaAr: text('cta_ar').notNull().default('شاهد الآن'),
  href: text('href').notNull().default('/'),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('video_stories_sort_idx').on(table.sortOrder), index('video_stories_active_idx').on(table.active)]);


export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('manager'),
  permissions: jsonb('permissions').$type<Record<string, { view: boolean; manage: boolean }>>().notNull().default({}),
  active: boolean('active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('admin_users_role_idx').on(table.role), index('admin_users_active_idx').on(table.active)]);


export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  category: text('category').notNull().default('other'),
  description: text('description').notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  expenseDate: timestamp('expense_date').defaultNow().notNull(),
  paymentMethod: text('payment_method').notNull().default('cash'),
  /** Account the expense was paid from: 'cash' | 'master' | 'qaseh' (null on old rows: read from paymentMethod). */
  account: text('account'),
  reference: text('reference'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityLog = pgTable('activity_log', {
  id: serial('id').primaryKey(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  email: text('email'),
  country: text('country'),
  address: text('address'),
  notes: text('notes'),
  contactPerson: text('contact_person'),
  city: text('city'),
  openingBalanceIqd: integer('opening_balance_iqd').notNull().default(0),
  paymentTermsDays: integer('payment_terms_days').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('suppliers_name_idx').on(table.name)]);

export const purchases = pgTable('purchases', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('received'),
  totalCostIqd: integer('total_cost_iqd').notNull().default(0),
  purchaseDate: timestamp('purchase_date').defaultNow().notNull(),
  notes: text('notes'),
  supplierInvoice: text('supplier_invoice'),
  currency: text('currency').notNull().default('IQD'),
  exchangeRate: integer('exchange_rate').notNull().default(0),
  subtotalIqd: integer('subtotal_iqd').notNull().default(0),
  extraCostsIqd: integer('extra_costs_iqd').notNull().default(0),
  discountIqd: integer('discount_iqd').notNull().default(0),
  dueDate: timestamp('due_date'),
  receivedAt: timestamp('received_at'),
  cancelledAt: timestamp('cancelled_at'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('purchases_supplier_idx').on(table.supplierId), index('purchases_date_idx').on(table.purchaseDate), index('purchases_status_idx').on(table.status)]);

export const purchaseItems = pgTable('purchase_items', {
  id: serial('id').primaryKey(),
  purchaseId: integer('purchase_id').notNull().references(() => purchases.id, { onDelete: 'cascade' }),
  variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'restrict' }),
  quantity: integer('quantity').notNull(),
  purchaseCostIqd: integer('purchase_cost_iqd').notNull(),
  purchaseCostUsdCents: integer('purchase_cost_usd_cents'),
  purchaseExchangeRate: integer('purchase_exchange_rate'),
  salePriceCents: integer('sale_price_cents'),
  salePriceIqd: integer('sale_price_iqd'),
  batchId: integer('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  notes: text('notes'),
  /** Price per unit in the purchase currency (IQD dinars, or USD cents). */
  unitCost: integer('unit_cost').notNull().default(0),
  /** IQD per unit after spreading shipping/customs and the discount; this is what the batch carries. */
  landedCostIqd: integer('landed_cost_iqd').notNull().default(0),
}, (table) => [index('purchase_items_purchase_idx').on(table.purchaseId), index('purchase_items_variant_idx').on(table.variantId)]);

export const supplierPayments = pgTable('supplier_payments', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id').notNull().references(() => suppliers.id, { onDelete: 'cascade' }),
  purchaseId: integer('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
  amountIqd: integer('amount_iqd').notNull(),
  method: text('method').notNull().default('cash'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  note: text('note'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('supplier_payments_supplier_idx').on(table.supplierId), index('supplier_payments_purchase_idx').on(table.purchaseId)]);


export const storeLocations = pgTable('store_locations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  address: text('address').notNull().default(''),
  addressAr: text('address_ar').notNull().default(''),
  description: text('description').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  mapUrl: text('map_url').notNull().default(''),
  phone: text('phone'),
  hours: text('hours').notNull().default(''),
  hoursAr: text('hours_ar').notNull().default(''),
  image: text('image'),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('store_locations_active_sort_idx').on(table.active, table.sortOrder, table.id)]);

export const urlRedirects = pgTable('url_redirects', {
  id: serial('id').primaryKey(),
  sourcePath: text('source_path').notNull().unique(),
  destinationPath: text('destination_path').notNull(),
  statusCode: integer('status_code').notNull().default(301),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('url_redirects_active_idx').on(table.active)]);

// Failed admin sign-in counters. Kept in the database (not process memory) so the limit
// holds across every serverless instance.
export const adminLoginAttempts = pgTable('admin_login_attempts', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  lockedUntil: timestamp('locked_until').notNull(),
});

export type BundleItem = { variantId: number; quantity: number };
export const bundles = pgTable('bundles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameAr: text('name_ar').notNull().default(''),
  description: text('description').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  image: text('image'),
  priceIqd: integer('price_iqd').notNull(),
  items: jsonb('items').$type<BundleItem[]>().notNull().default([]),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cartBundles = pgTable('cart_bundles', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  bundleId: integer('bundle_id').notNull().references(() => bundles.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull().default(1),
  /** Colour picked per bundle item: { "<item index>": variantId }. Empty = the bundle's default colours. */
  selection: jsonb('selection').$type<Record<string, number>>().notNull().default({}),
  selectionKey: text('selection_key').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('cart_bundles_session_bundle_sel').on(table.sessionId, table.bundleId, table.selectionKey)]);

export const wholesalePayments = pgTable('wholesale_payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  amountIqd: integer('amount_iqd').notNull(),
  note: text('note'),
  /** Account the payment went into: 'cash' | 'master' | 'qaseh'. */
  account: text('account').notNull().default('cash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('wholesale_payments_order_idx').on(table.orderId)]);

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  city: text('city').notNull().default(''),
  phone: text('phone').notNull().default(''),
  rating: integer('rating').notNull(),
  title: text('title').notNull().default(''),
  body: text('body').notNull().default(''),
  image: text('image'),
  verified: boolean('verified').notNull().default(false),
  status: text('status').notNull().default('pending'),
  reply: text('reply').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('reviews_product_idx').on(table.productId, table.status)]);

/** "Tell me when it's back" requests on sold-out colours (see drizzle/0041). */
export const stockAlerts = pgTable('stock_alerts', {
  id: serial('id').primaryKey(),
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  variantId: integer('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  color: text('color').notNull().default(''),
  colorAr: text('color_ar').notNull().default(''),
  size: text('size').notNull().default(''),
  sizeAr: text('size_ar').notNull().default(''),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  status: text('status').notNull().default('waiting'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  contactedAt: timestamp('contacted_at'),
}, (table) => [index('stock_alerts_status_idx').on(table.status, table.productId), index('stock_alerts_variant_idx').on(table.variantId), uniqueIndex('stock_alerts_open_unique').on(table.productId, table.color, table.size, table.phone).where(sql`status = 'waiting'`)]);

/** WhatsApp Cloud API (see drizzle/0043 and src/lib/whatsapp). One row per person the store talks to. */
export const waContacts = pgTable('wa_contacts', {
  id: serial('id').primaryKey(),
  /** Digits with the country code (9647…). Null when WhatsApp hides the number of a customer who uses a username. */
  phone: text('phone').unique(),
  /** WhatsApp's own id for this person at this business (BSUID); always sent, even when the number is hidden. */
  bsuid: text('bsuid').unique(),
  name: text('name').notNull().default(''),
  username: text('username').notNull().default(''),
  optedOut: boolean('opted_out').notNull().default(false),
  /** Offers: 'yes' | 'no' as the person said it, '' = never asked (then customers.marketingOptIn counts). */
  marketing: text('marketing').notNull().default(''),
  marketingAt: timestamp('marketing_at'),
  /** How they said it: button | keyword | checkout | whatsapp (WhatsApp's own stop switch) | staff. */
  marketingSource: text('marketing_source').notNull().default(''),
  /** When the shop asked "do you want offers?"; it asks once. */
  adsAskedAt: timestamp('ads_asked_at'),
  unread: integer('unread').notNull().default(0),
  lastInboundAt: timestamp('last_inbound_at'),
  lastMessageAt: timestamp('last_message_at'),
  lastPreview: text('last_preview').notNull().default(''),
  lastDirection: text('last_direction').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('wa_contacts_inbox_idx').on(table.lastMessageAt)]);

/** Files from WhatsApp chats: 'm:<message id>' = our copy, 'u:<upload>:<part>' = a part of a file being uploaded. */
export const waFiles = pgTable('wa_files', {
  key: text('key').primaryKey(),
  mime: text('mime').notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/** Marketing campaigns on WhatsApp. Recipients are rows in wa_messages (kind 'campaign'). */
export const waCampaigns = pgTable('wa_campaigns', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  /** draft → review → ready → scheduled → sending → done; also rejected, paused, stopped. */
  status: text('status').notNull().default('draft'),
  audience: jsonb('audience').$type<Record<string, unknown>>().notNull().default({}),
  body: text('body').notNull().default(''),
  /** Uploaded photo (/api/media/…) shown above the text; '' = none. */
  image: text('image').notNull().default(''),
  buttonText: text('button_text').notNull().default(''),
  /** Store path the button opens. */
  target: text('target').notNull().default('/'),
  couponCode: text('coupon_code').notNull().default(''),
  template: text('template').unique(),
  reason: text('reason').notNull().default(''),
  dailyLimit: integer('daily_limit').notNull().default(200),
  sendAt: timestamp('send_at'),
  startedAt: timestamp('started_at'),
  /** The automatic stop looks only at what happened after this. */
  resumedAt: timestamp('resumed_at'),
  finishedAt: timestamp('finished_at'),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('wa_campaigns_status_idx').on(table.status)]);

/** Every WhatsApp message, in and out. Outgoing rows are also the sending queue (status queued → … → read). */
export const waMessages = pgTable('wa_messages', {
  id: serial('id').primaryKey(),
  contactId: integer('contact_id').notNull().references(() => waContacts.id, { onDelete: 'cascade' }),
  direction: text('direction').notNull(), // in | out
  kind: text('kind').notNull(), // event (automatic or by button) | campaign | staff | auto (answer to a button) | phone (sent from the app) | customer
  event: text('event'),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  /** What the customer asked for by pressing a button: confirm | change. */
  action: text('action'),
  type: text('type').notNull().default('text'),
  body: text('body').notNull().default(''),
  media: jsonb('media').$type<{ id: string; mime: string; name?: string; voice?: boolean; seconds?: number } | null>(),
  /** Extra facts the queue needs when it builds the message (product link, product name…). */
  data: jsonb('data').$type<Record<string, string>>().notNull().default({}),
  template: text('template'),
  category: text('category'),
  billable: boolean('billable'),
  status: text('status').notNull(),
  errorCode: integer('error_code'),
  error: text('error'),
  attempts: integer('attempts').notNull().default(0),
  /** One automatic message per order and event, whatever happens to the order's status. */
  dedupeKey: text('dedupe_key').unique(),
  wamid: text('wamid').unique(),
  replyTo: text('reply_to'),
  campaignId: integer('campaign_id').references(() => waCampaigns.id, { onDelete: 'set null' }),
  clickedAt: timestamp('clicked_at'),
  clicks: integer('clicks').notNull().default(0),
  sentBy: text('sent_by'),
  sendAfter: timestamp('send_after').defaultNow().notNull(),
  claimedAt: timestamp('claimed_at'),
  sentAt: timestamp('sent_at'),
  deliveredAt: timestamp('delivered_at'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('wa_messages_contact_idx').on(table.contactId, table.id), index('wa_messages_order_idx').on(table.orderId), index('wa_messages_created_idx').on(table.createdAt), index('wa_messages_campaign_idx').on(table.campaignId), index('wa_messages_queue_idx').on(table.sendAfter).where(sql`status in ('queued','sending')`)]);

/** The texts sent to Meta for approval. A new wording is a new version; the old one stays in use until the new one is approved. */
export const waTemplates = pgTable('wa_templates', {
  id: serial('id').primaryKey(),
  event: text('event').notNull(),
  version: integer('version').notNull(),
  name: text('name').notNull().unique(),
  body: text('body').notNull(),
  category: text('category').notNull(),
  status: text('status').notNull().default('PENDING'),
  reason: text('reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('wa_templates_event_version').on(table.event, table.version)]);
