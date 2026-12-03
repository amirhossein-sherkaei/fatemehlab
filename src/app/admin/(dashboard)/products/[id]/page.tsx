import { Suspense } from 'react';
import { db } from '@/lib/db';
import { products, productVariants } from '@/db/schema';
import { asc, eq, and } from 'drizzle-orm';
import EditForm from './edit-form';

export const instant = false;

function Skeleton() {
  return <div className="p-8 text-center text-[#77717b]">در حال بارگذاری محصول...</div>;
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (product.length === 0) {
    return <div className="p-8 text-center text-rose-500">محصول یافت نشد</div>;
  }
  const variants = await db.select().from(productVariants).where(and(eq(productVariants.productId, id), eq(productVariants.isActive, true))).orderBy(asc(productVariants.sortOrder));
  return <EditForm product={{ ...product[0], variants }} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content params={params} />
    </Suspense>
  );
}