export const dynamic = 'force-dynamic';

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { skuImageUrl } from "@/lib/sku-image";
import { Button } from "@/components/ui/button";
import { OrderCatalog, type CatalogSku } from "@/components/order-catalog";

export default async function OrderByPicturePage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string }>;
}) {
  const { brandId } = await searchParams;
  const [brands, skus, categories, pending] = await Promise.all([
    prisma.brand.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    prisma.sku.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        size: true,
        brandId: true,
        unitsPerCase: true,
        categoryId: true,
        imageUpdatedAt: true,
        supplierOutOfStock: true,
        supplierStockAt: true,
        stockLevel: true,
        stockCheckAt: true,
        stockCheckBy: true,
      },
    }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    // Mã đang nằm trong một đợt order chưa về kho: hiện "Đang về" để lúc kiểm
    // kho / order khỏi đặt trùng lần nữa.
    prisma.vnOrderItem.findMany({
      where: { skuId: { not: null }, vnOrder: { arrived: false } },
      select: { skuId: true, vnOrder: { select: { date: true } } },
    }),
  ]);

  const pendingAt = new Map<string, Date>();
  for (const p of pending) {
    const prev = pendingAt.get(p.skuId!);
    if (!prev || p.vnOrder.date > prev) pendingAt.set(p.skuId!, p.vnOrder.date);
  }

  const catalog: CatalogSku[] = skus.map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    size: s.size,
    brandId: s.brandId,
    unitsPerCase: s.unitsPerCase,
    categoryId: s.categoryId,
    imageUrl: skuImageUrl(s),
    supplierOutOfStock: s.supplierOutOfStock,
    supplierStockAt: s.supplierStockAt?.toISOString() ?? null,
    stockLevel: s.stockLevel === "LOW" || s.stockLevel === "OUT" ? s.stockLevel : null,
    stockCheckAt: s.stockCheckAt?.toISOString() ?? null,
    stockCheckBy: s.stockCheckBy,
    pendingOrderAt: pendingAt.get(s.id)?.toISOString() ?? null,
  }));
  // Chỉ hiện brand có sản phẩm, kèm số mã để biết brand nào đã có ảnh.
  const brandList = brands
    .map((b) => ({ ...b, count: catalog.filter((s) => s.brandId === b.id).length }))
    .filter((b) => b.count > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/hang-can-order" aria-label="Quay lại Hàng cần order">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold">Order theo hình</h1>
        </div>
      </div>
      <OrderCatalog brands={brandList} skus={catalog} categories={categories} initialBrandId={brandId} />
    </div>
  );
}
