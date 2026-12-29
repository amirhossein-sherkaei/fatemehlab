import { pgTable, text, timestamp, integer, boolean, uuid, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";

export const categories = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  sku: text("sku").unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  categoryId: uuid("category_id").references(() => categories.id),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  sku: text("sku").unique(),
  brand: text("brand"),
  countryOfOrigin: text("country_of_origin"),
  description: text("description"),
  price: integer("price").notNull().default(0),
  compareAtPrice: integer("compare_at_price"),
  stock: integer("stock").notNull().default(0),
  hasVariants: boolean("has_variants").notNull().default(false),
  status: text("status").notNull().default("draft"),
  isFeatured: boolean("is_featured").notNull().default(false),
  mainImage: text("main_image"),
  gallery: jsonb("gallery").$type<string[]>().default([]),
  specifications: jsonb("specifications").$type<{ key: string; value: string }[]>().default([]),
  ingredients: text("ingredients"),
  usage: text("usage"),
  skinType: text("skin_type"),
  warnings: text("warnings"),
  expiryDate: text("expiry_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  brandIdx: index("products_brand_idx").on(table.brand),
  statusIdx: index("products_status_idx").on(table.status),
  categoryIdx: index("products_category_idx").on(table.categoryId),
}));

/** Sellable product option combination with its own price, stock, SKU and image. */
export const productVariants = pgTable("product_variants", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }).notNull(),
  option1Name: text("option1_name").notNull().default("مدل"),
  option1Value: text("option1_value").notNull(),
  option2Name: text("option2_name").notNull().default(""),
  option2Value: text("option2_value").notNull().default(""),
  sku: text("sku"),
  price: integer("price").notNull().default(0),
  compareAtPrice: integer("compare_at_price"),
  stock: integer("stock").notNull().default(0),
  image: text("image"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  productIdx: index("product_variants_product_idx").on(table.productId, table.isActive, table.sortOrder),
  optionsUnique: uniqueIndex("product_variants_product_options_unique").on(table.productId, table.option1Value, table.option2Value),
  skuUnique: uniqueIndex("product_variants_sku_unique").on(table.sku),
}));

export const adminUsers = pgTable("admin_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const customers = pgTable("customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  avatar: text("avatar"),
  gender: text("gender"),
  loyaltyPoints: integer("loyalty_points").notNull().default(0),
  tier: text("tier").notNull().default("bronze"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  phoneIdx: index("customers_phone_idx").on(table.phone),
}));

export const addresses = pgTable("addresses", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id).notNull(),
  title: text("title").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  phone: text("phone").notNull(),
  province: text("province").notNull(),
  city: text("city").notNull(),
  address: text("address").notNull(),
  postalCode: text("postal_code").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  customerIdx: index("addresses_customer_idx").on(table.customerId),
}));

export const wishlist = pgTable("wishlist", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id).notNull(),
  productId: uuid("product_id").references(() => products.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  customerIdx: index("wishlist_customer_idx").on(table.customerId),
}));

export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  phone: text("phone").notNull(),
  address: text("address").notNull(),
  province: text("province"),
  city: text("city").notNull(),
  postalCode: text("postal_code").notNull(),
  notes: text("notes"),
  totalAmount: integer("total_amount").notNull(),
  shippingAmount: integer("shipping_amount"),
  taxAmount: integer("tax_amount"),
  taxRateBasisPoints: integer("tax_rate_basis_points"),
  status: text("status").notNull().default("pending"),
  trackingCode: text("tracking_code").notNull().unique().default("FL-PENDING"),
  shippingTrackingCode: text("shipping_tracking_code"),
  paymentAuthority: text("payment_authority"),
  paymentRefId: text("payment_ref_id"),
  couponCode: text("coupon_code"),
  discountAmount: integer("discount_amount").notNull().default(0),
  usedPoints: integer("used_points").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  customerIdx: index("orders_customer_idx").on(table.customerId),
  customerCreatedIdx: index("orders_customer_created_idx").on(table.customerId, table.createdAt),
  statusIdx: index("orders_status_idx").on(table.status),
  statusCreatedIdx: index("orders_status_created_idx").on(table.status, table.createdAt),
  trackingCodeIdx: index("orders_tracking_idx").on(table.trackingCode),
}));

export const orderItems = pgTable("order_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").references(() => orders.id).notNull(),
  productId: uuid("product_id").references(() => products.id).notNull(),
  productVariantId: uuid("product_variant_id").references(() => productVariants.id, { onDelete: "set null" }),
  productName: text("product_name").notNull(),
  variantLabel: text("variant_label"),
  variantSku: text("variant_sku"),
  price: integer("price").notNull(),
  quantity: integer("quantity").notNull(),
}, (table) => ({
  orderIdx: index("order_items_order_idx").on(table.orderId),
  productIdx: index("order_items_product_idx").on(table.productId),
  variantIdx: index("order_items_variant_idx").on(table.productVariantId),
}));

/** Immutable record of each gateway attempt; orders.paymentAuthority remains the active pointer. */
export const paymentAttempts = pgTable("payment_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "restrict" }).notNull(),
  requestKey: uuid("request_key").defaultRandom().notNull().unique(),
  attemptNumber: integer("attempt_number").notNull(),
  provider: text("provider").notNull().default("zibal"),
  amount: integer("amount").notNull(),
  status: text("status").notNull().default("requesting"),
  authority: text("authority"),
  refId: text("ref_id"),
  gatewayCode: integer("gateway_code"),
  gatewayMessage: text("gateway_message"),
  requestedAt: timestamp("requested_at").defaultNow().notNull(),
  lastCheckedAt: timestamp("last_checked_at"),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  orderIdx: index("payment_attempts_order_idx").on(table.orderId, table.createdAt),
  statusIdx: index("payment_attempts_status_idx").on(table.status, table.createdAt),
  authorityUnique: uniqueIndex("payment_attempts_authority_unique").on(table.authority),
  attemptNumberUnique: uniqueIndex("payment_attempts_order_number_unique").on(table.orderId, table.attemptNumber),
}));

/** Append-only business/audit timeline. Metadata must never contain secrets or payment credentials. */
export const orderEvents = pgTable("order_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "restrict" }).notNull(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id"),
  eventType: text("event_type").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  summary: text("summary").notNull(),
  metadata: jsonb("metadata").$type<Record<string, string | number | boolean | string[] | null>>().notNull().default({}),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  orderCreatedIdx: index("order_events_order_created_idx").on(table.orderId, table.createdAt),
  typeCreatedIdx: index("order_events_type_created_idx").on(table.eventType, table.createdAt),
}));

/** Hashed, database-backed fixed-window rate-limit buckets for multi-instance deployments. */
export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  keyHash: text("key_hash").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requestCount: integer("request_count").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  updatedIdx: index("rate_limit_buckets_updated_idx").on(table.updatedAt),
}));

export const articles = pgTable("articles", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  excerpt: text("excerpt"),
  content: text("content").notNull(),
  category: text("category").notNull().default("education"),
  coverImage: text("cover_image"),
  status: text("status").notNull().default("draft"),
  readTime: text("read_time").default("۵ دقیقه"),
  author: text("author").default("تیم فاطمه بیوتی لند"),
  featured: boolean("featured").notNull().default(false),
  editorsPick: boolean("editors_pick").notNull().default(false),
  seoTitle: text("seo_title"),
  seoDescription: text("seo_description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  statusIdx: index("articles_status_idx").on(table.status),
  categoryIdx: index("articles_category_idx").on(table.category),
}));

/** Latest quality state and reversible snapshot for each article. */
export const articleQualityChecks = pgTable("article_quality_checks", {
  articleId: uuid("article_id").primaryKey().references(() => articles.id, { onDelete: "cascade" }),
  contentHash: text("content_hash").notNull(),
  status: text("status").notNull().default("pending"),
  score: integer("score"),
  issues: jsonb("issues").$type<string[]>().notNull().default([]),
  summary: text("summary"),
  originalContent: text("original_content"),
  correctedContent: text("corrected_content"),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  statusUpdatedIdx: index("article_quality_status_updated_idx").on(table.status, table.updatedAt),
}));

/** FBL_ARTICLE_COVER_AUTOMATION_V17 — durable queue and retry state for generated article covers. */
export const articleCoverGenerationJobs = pgTable("article_cover_generation_jobs", {
  articleId: uuid("article_id").primaryKey().references(() => articles.id, { onDelete: "cascade" }),
  sourceCoverUrl: text("source_cover_url"),
  contentHash: text("content_hash").notNull(),
  status: text("status").notNull().default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  generatedCoverUrl: text("generated_cover_url"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  statusNextAttemptIdx: index("article_cover_jobs_status_next_idx").on(table.status, table.nextAttemptAt),
  lockedAtIdx: index("article_cover_jobs_locked_idx").on(table.status, table.lockedAt),
}));

export const reviews = pgTable("reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").references(() => products.id).notNull(),
  name: text("name").notNull(),
  email: text("email"),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull(),
  images: jsonb("images").$type<string[]>().default([]),
  verifiedPurchase: boolean("verified_purchase").notNull().default(false),
  helpfulCount: integer("helpful_count").notNull().default(0),
  notHelpfulCount: integer("not_helpful_count").notNull().default(0),
  adminReply: text("admin_reply"),
  adminReplyAt: timestamp("admin_reply_at"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  productIdx: index("reviews_product_idx").on(table.productId),
  statusIdx: index("reviews_status_idx").on(table.status),
}));

/** One permanent helpful/not-helpful vote per review and privacy-preserving voter hash. */
export const reviewVotes = pgTable("review_votes", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id").references(() => reviews.id, { onDelete: "cascade" }).notNull(),
  voterHash: text("voter_hash").notNull(),
  action: text("action").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  reviewVoterUnique: uniqueIndex("review_votes_review_voter_unique").on(table.reviewId, table.voterHash),
  createdAtIdx: index("review_votes_created_at_idx").on(table.createdAt),
}));

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id).notNull(),
  subject: text("subject").notNull(),
  category: text("category").notNull().default("other"),
  status: text("status").notNull().default("open"),
  unreadByCustomer: integer("unread_by_customer").notNull().default(0),
  unreadByAdmin: integer("unread_by_admin").notNull().default(1),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  customerIdx: index("tickets_customer_idx").on(table.customerId),
  statusIdx: index("tickets_status_idx").on(table.status),
}));

export const supportMessages = pgTable("support_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  ticketId: uuid("ticket_id").references(() => supportTickets.id, { onDelete: 'cascade' }).notNull(),
  senderType: text("sender_type").notNull(),
  senderName: text("sender_name").notNull(),
  message: text("message").notNull(),
  attachmentUrl: text("attachment_url"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  ticketIdx: index("messages_ticket_idx").on(table.ticketId),
}));

export const coupons = pgTable("coupons", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description"),
  type: text("type").notNull().default("percent"),
  value: integer("value").notNull(),
  minOrderAmount: integer("min_order_amount").notNull().default(0),
  maxDiscountAmount: integer("max_discount_amount"),
  usageLimit: integer("usage_limit"),
  usedCount: integer("used_count").notNull().default(0),
  startsAt: timestamp("starts_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const stockNotifications = pgTable("stock_notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  productId: uuid("product_id").references(() => products.id, { onDelete: 'cascade' }).notNull(),
  phoneOrEmail: text("phone_or_email").notNull(),
  status: text("status").notNull().default("pending"), // pending | notified
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  productIdx: index("stock_notify_product_idx").on(table.productId),
  statusIdx: index("stock_notify_status_idx").on(table.status),
}));

/** Durable transactional SMS queue. Idempotency is enforced by a unique event key. */
export const smsOutbox = pgTable("sms_outbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  eventType: text("event_type").notNull(),
  recipientType: text("recipient_type").notNull(), // admin | customer
  recipient: text("recipient").notNull(),
  messageType: text("message_type").notNull().default("text"), // text | template
  messageText: text("message_text"),
  templateId: integer("template_id"),
  templateParams: jsonb("template_params").$type<Array<{ name: string; value: string }>>().notNull().default([]),
  sourceType: text("source_type"),
  sourceId: text("source_id"),
  status: text("status").notNull().default("pending"), // pending | processing | retry | sent | failed | blocked | unknown
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
  lockedAt: timestamp("locked_at"),
  providerMessageId: text("provider_message_id"),
  providerPackId: text("provider_pack_id"),
  providerCost: text("provider_cost"),
  deliveryState: integer("delivery_state"),
  deliveryCheckedAt: timestamp("delivery_checked_at"),
  lastError: text("last_error"),
  metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  statusNextIdx: index("sms_outbox_status_next_idx").on(table.status, table.nextAttemptAt),
  createdIdx: index("sms_outbox_created_idx").on(table.createdAt),
  eventIdx: index("sms_outbox_event_idx").on(table.eventType, table.createdAt),
  recipientIdx: index("sms_outbox_recipient_idx").on(table.recipient, table.createdAt),
  providerMessageIdx: index("sms_outbox_provider_message_idx").on(table.providerMessageId),
}));
