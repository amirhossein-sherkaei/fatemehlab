import { z } from 'zod';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import { orderItems, productVariants, products } from '@/db/schema';
import { tomanToRial } from '@/lib/currency';
import { calculateProductVariantAggregates, normalizeProductVariantOption } from '@/lib/product-variant-utils';

export const productVariantInputSchema = z.object({
  id: z.string().uuid().optional(),
  option1Name: z.string().trim().min(1).max(40),
  option1Value: z.string().trim().min(1).max(80),
  option2Name: z.string().trim().max(40).default(''),
  option2Value: z.string().trim().max(80).default(''),
  sku: z.string().trim().max(80).optional().nullable(),
  price: z.coerce.number().int().min(0).max(214748364),
  compareAtPrice: z.preprocess(
    (value) => value === '' || value === null || value === undefined ? null : Number(value),
    z.number().int().positive().max(214748364).nullable(),
  ).optional(),
  stock: z.coerce.number().int().min(0).max(2147483647),
  image: z.string().max(2000).optional().nullable(),
});

export const productVariantsInputSchema = z.object({
  hasVariants: z.boolean().optional(),
  variants: z.array(productVariantInputSchema).max(200).optional().default([]),
});

export type ProductVariantInput = z.infer<typeof productVariantInputSchema>;

/** Upserts submitted variants and soft-disables removed rows so historical orders retain their references. */
export async function syncProductVariants(tx: any, productId: string, variants: ProductVariantInput[], enabled: boolean) {
  const existing = await tx.select().from(productVariants).where(eq(productVariants.productId, productId));
  const existingById = new Map<string, typeof productVariants.$inferSelect>(existing.map((row: typeof productVariants.$inferSelect) => [row.id, row]));
  const historicalVariantIds = new Set<string>();
  if (existing.length > 0) {
    const historicalRows = await tx.select({ productVariantId: orderItems.productVariantId })
      .from(orderItems)
      .where(inArray(orderItems.productVariantId, existing.map((row: typeof productVariants.$inferSelect) => row.id)));
    historicalRows.forEach((row: { productVariantId: string | null }) => { if (row.productVariantId) historicalVariantIds.add(row.productVariantId); });
  }

  if (enabled && variants.length === 0) throw new Error('VARIANT_REQUIRED');
  const combos = new Set<string>();
  const skus = new Set<string>();
  const submittedIds = new Set<string>();
  const first = variants[0];
  for (const variant of variants) {
    if (variant.id) {
      if (!existingById.has(variant.id)) throw new Error('VARIANT_ID_NOT_OWNED');
      if (submittedIds.has(variant.id)) throw new Error('VARIANT_DUPLICATE_ID');
      submittedIds.add(variant.id);
    }
    if (variant.option1Name !== first?.option1Name || variant.option2Name !== (first?.option2Name || '')) {
      throw new Error('VARIANT_OPTION_NAMES_MISMATCH');
    }
    if (variant.option2Name && !variant.option2Value.trim()) throw new Error('VARIANT_OPTION_VALUE_REQUIRED');
    if (!variant.option2Name && variant.option2Value.trim()) throw new Error('VARIANT_OPTION2_NAME_REQUIRED');
    const combo = JSON.stringify([normalizeProductVariantOption(variant.option1Value), normalizeProductVariantOption(variant.option2Value || '')]);
    if (combos.has(combo)) throw new Error('VARIANT_DUPLICATE_COMBINATION');
    combos.add(combo);
    if (variant.sku?.trim()) {
      const sku = variant.sku.trim().toLocaleUpperCase('en-US');
      if (skus.has(sku)) throw new Error('VARIANT_DUPLICATE_SKU');
      skus.add(sku);
    }
    if (variant.compareAtPrice != null && variant.compareAtPrice <= variant.price) throw new Error('VARIANT_COMPARE_PRICE_INVALID');
    if (variant.price <= 0 && enabled) throw new Error('VARIANT_PRICE_REQUIRED');
  }

  const retainedIds = new Set<string>();
  const existingByCombination = new Map<string, typeof productVariants.$inferSelect>(existing.map((row: typeof productVariants.$inferSelect) => [JSON.stringify([normalizeProductVariantOption(row.option1Value), normalizeProductVariantOption(row.option2Value || '')]), row]));
  if (enabled) {
    for (let index = 0; index < variants.length; index += 1) {
      const variant = variants[index];
      const values = {
        option1Name: variant.option1Name.trim(),
        option1Value: variant.option1Value.trim(),
        option2Name: variant.option2Name.trim(),
        option2Value: variant.option2Name.trim() ? variant.option2Value.trim() : '',
        sku: variant.sku?.trim().toLocaleUpperCase('en-US') || null,
        price: tomanToRial(variant.price),
        compareAtPrice: variant.compareAtPrice == null ? null : tomanToRial(variant.compareAtPrice),
        stock: variant.stock,
        image: variant.image?.trim() || null,
        isActive: true,
        sortOrder: index,
        updatedAt: new Date(),
      };
      const matchingExisting = existingByCombination.get(JSON.stringify([normalizeProductVariantOption(variant.option1Value), normalizeProductVariantOption(variant.option2Value || '')]));
      const targetId = matchingExisting?.id || variant.id;
      if (targetId) {
        if (!existingById.has(targetId)) throw new Error('VARIANT_ID_NOT_OWNED');
        const targetRow = existingById.get(targetId)!;
        if (historicalVariantIds.has(targetId) && (normalizeProductVariantOption(targetRow.option1Value) !== normalizeProductVariantOption(values.option1Value) || normalizeProductVariantOption(targetRow.option2Value || '') !== normalizeProductVariantOption(values.option2Value || ''))) {
          throw new Error('VARIANT_HAS_ORDER_HISTORY');
        }
        retainedIds.add(targetId);
        await tx.update(productVariants).set(values).where(eq(productVariants.id, targetId));
      } else {
        const [created] = await tx.insert(productVariants).values({ productId, ...values }).returning({ id: productVariants.id });
        retainedIds.add(created.id);
      }
    }
  }

  const disableIds = existing.filter((row: typeof productVariants.$inferSelect) => !retainedIds.has(row.id)).map((row: typeof productVariants.$inferSelect) => row.id);
  if (disableIds.length) {
    await tx.update(productVariants).set({ isActive: false, sku: null, updatedAt: new Date() }).where(inArray(productVariants.id, disableIds));
  }

  if (enabled) {
    const aggregate = calculateProductVariantAggregates(variants);
    const price = tomanToRial(aggregate.price);
    const compareAtPrice = aggregate.compareAtPrice == null ? null : tomanToRial(aggregate.compareAtPrice);
    const stock = aggregate.stock;
    await tx.update(products).set({ price, compareAtPrice, stock, hasVariants: true, updatedAt: new Date() }).where(eq(products.id, productId));
    return { price, compareAtPrice, stock, enabled: true };
  }
  await tx.update(products).set({ hasVariants: false, updatedAt: new Date() }).where(eq(products.id, productId));
  return { enabled: false };
}

/** Restore a reserved variant unit and keep the parent stock aligned with the current catalog mode. */
export async function refreshProductVariantAggregateStock(tx: any, productId: string, restoredQuantity: number) {
  const [parent] = await tx.select({ hasVariants: products.hasVariants, stock: products.stock })
    .from(products).where(eq(products.id, productId)).limit(1);
  if (!parent) return 0;

  // If the product was converted back to a single-SKU product after the order,
  // the released unit returns to the current base stock instead of disappearing.
  if (!parent.hasVariants) {
    const stock = Number(parent.stock || 0) + restoredQuantity;
    if (!Number.isSafeInteger(stock) || stock > 2147483647) throw new Error('VARIANT_STOCK_OVERFLOW');
    await tx.update(products).set({ stock, updatedAt: new Date() }).where(eq(products.id, productId));
    return stock;
  }

  const [aggregate] = await tx.select({ total: sql<number>`coalesce(sum(${productVariants.stock}), 0)` })
    .from(productVariants)
    .where(and(eq(productVariants.productId, productId), eq(productVariants.isActive, true)));
  const stock = Number(aggregate?.total ?? 0);
  if (!Number.isSafeInteger(stock) || stock > 2147483647) throw new Error('VARIANT_STOCK_OVERFLOW');
  await tx.update(products).set({ stock, updatedAt: new Date() }).where(eq(products.id, productId));
  return stock;
}


/**
 * Restore one cancelled order line using the same parent-product -> variant
 * lock order as checkout and admin edits. Legacy order lines created before
 * variants existed cannot be assigned to a specific new option safely.
 */
export async function restoreOrderLineStock(
  tx: any,
  item: { productId: string; productVariantId: string | null; quantity: number },
): Promise<{ legacyVariantAllocationRequired: boolean }> {
  await tx.execute(sql`SELECT id FROM products WHERE id = ${item.productId} FOR UPDATE`);
  const [parent] = await tx.select({ hasVariants: products.hasVariants, stock: products.stock })
    .from(products).where(eq(products.id, item.productId)).limit(1);
  if (!parent) return { legacyVariantAllocationRequired: false };

  if (item.productVariantId) {
    const [restoredVariant] = await tx.update(productVariants)
      .set({ stock: sql`${productVariants.stock} + ${item.quantity}`, updatedAt: new Date() })
      .where(and(
        eq(productVariants.id, item.productVariantId),
        eq(productVariants.productId, item.productId),
        lte(productVariants.stock, 2_147_483_647 - item.quantity),
      ))
      .returning({ id: productVariants.id });
    if (!restoredVariant) throw new Error('VARIANT_STOCK_RESTORE_FAILED');
    await refreshProductVariantAggregateStock(tx, item.productId, item.quantity);
    return { legacyVariantAllocationRequired: false };
  }

  if (parent.hasVariants) {
    // Do not inflate the aggregate product stock with an unassigned legacy unit.
    // The operator must choose which active model/color receives this returned unit.
    await refreshProductVariantAggregateStock(tx, item.productId, 0);
    return { legacyVariantAllocationRequired: true };
  }

  const stock = Number(parent.stock || 0) + item.quantity;
  if (!Number.isSafeInteger(stock) || stock > 2_147_483_647) throw new Error('VARIANT_STOCK_OVERFLOW');
  await tx.update(products).set({ stock, updatedAt: new Date() }).where(eq(products.id, item.productId));
  return { legacyVariantAllocationRequired: false };
}
