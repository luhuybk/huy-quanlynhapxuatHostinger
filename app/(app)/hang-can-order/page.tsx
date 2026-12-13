export const dynamic = 'force-dynamic';

import Link from "next/link";
import { Images } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { auth } from "@/auth";
import { getChinaOrderItems } from "@/lib/get-china-order-items";
import { getVnOrders } from "@/lib/get-vn-orders";
import { ChinaOrderList } from "@/components/china-order-list";
import { VnOrderForm } from "@/components/vn-order-form";
import { VnOrderList } from "@/components/vn-order-list";
import { VnOrderFilters } from "@/components/vn-order-filters";
import { Tet2027Plan } from "@/components/tet-2027-plan";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string; status?: string; tab?: string }>;
}) {
  const filters = await searchParams;
  const session = await auth();
  const role = session?.user.role ?? "SHARED";

  const [chinaItems, vnOrders, brands, skus, tetStocks] = await Promise.all([
    getChinaOrderItems(),
    getVnOrders(filters),
    prisma.brand.findMany({ orderBy: { name: "asc" } }),
    prisma.sku.findMany({
      orderBy: [{ brand: { name: "asc" } }, { sortOrder: "asc" }],
      include: {
        brand: { select: { name: true } },
        zone: { select: { code: true, color: true } },
      },
    }),
    prisma.tetPlanStock.findMany(),
  ]);

  const skuOptions = skus.map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    size: s.size,
    brandId: s.brandId,
    brandName: s.brand.name,
    unitsPerCase: s.unitsPerCase,
    isQuickCreate: s.isQuickCreate,
    zoneCode: s.zone?.code ?? null,
    zoneColor: s.zone?.color ?? null,
  }));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Hàng cần order</h1>

      {/* ?tab=china để trang Tổng quan mở thẳng tab hàng Trung. */}
      <Tabs defaultValue={filters.tab === "china" ? "china" : filters.tab === "tet" ? "tet" : "vn"}>
        <TabsList>
          <TabsTrigger value="vn">Hàng Việt Nam</TabsTrigger>
          <TabsTrigger value="china">Hàng Trung</TabsTrigger>
          {/* Tab tạm thời cho mùa Tết 2027, xoá sau Tết. */}
          <TabsTrigger value="tet">Trữ Tết 2027</TabsTrigger>
        </TabsList>

        <TabsContent value="vn" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" asChild>
              <Link href="/hang-can-order/theo-hinh">
                <Images className="h-4 w-4" /> Order theo hình
              </Link>
            </Button>
            <VnOrderForm brands={brands} skus={skuOptions} />
          </div>
          <VnOrderFilters brands={brands} />
          <VnOrderList
            role={role}
            orders={vnOrders}
            brands={brands}
            skus={skuOptions}
          />
        </TabsContent>

        <TabsContent value="china" className="mt-4">
          <ChinaOrderList role={role} items={chinaItems} />
        </TabsContent>

        <TabsContent value="tet" className="mt-4">
          <Tet2027Plan
            saved={tetStocks.map((s) => ({
              key: s.key,
              stock: s.stock,
              updatedBy: s.updatedBy,
              updatedAt: s.updatedAt.toISOString(),
            }))}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
