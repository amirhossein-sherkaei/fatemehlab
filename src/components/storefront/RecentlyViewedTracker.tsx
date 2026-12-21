'use client';

import { useEffect } from 'react';
import { useCartStore } from '@/store/cart';
import { getPublicProductName } from '@/lib/product-content';

export default function RecentlyViewedTracker({ product }: { product: any }) {
  const addRecentlyViewed = useCartStore((state) => state.addRecentlyViewed);

  useEffect(() => {
    if (product) {
      addRecentlyViewed({
        id: product.id,
        name: getPublicProductName(product.name),
        slug: product.slug,
        price: product.price,
        mainImage: product.mainImage,
      });
    }
  }, [product, addRecentlyViewed]);

  return null;
}