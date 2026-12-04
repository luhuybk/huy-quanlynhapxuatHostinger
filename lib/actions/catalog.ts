"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { generateSkuCode } from "@/lib/codegen";
import { nextSortOrder } from "@/lib/sort-order";
import { auth } from "@/auth";

async function requireAuth() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  return session;
}

// --- Supplier ---

export async function createSupplier(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên nhà cung cấp không được để trống");
  const note = String(formData.get("note") ?? "").trim() || null;

  await prisma.supplier.create({
    data: { name, note, sortOrder: await nextSortOrder("supplier") },
  });
  revalidatePath("/cai-dat");
}

export async function updateSupplier(id: string, formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên nhà cung cấp không được để trống");
  const note = String(formData.get("note") ?? "").trim() || null;

  await prisma.supplier.update({ where: { id }, data: { name, note } });
  revalidatePath("/cai-dat");
}

export async function deleteSupplier(id: string) {
  await requireAuth();
  await prisma.supplier.delete({ where: { id } });
  revalidatePath("/cai-dat");
}

export async function reorderSuppliers(orderedIds: string[]) {
  await requireAuth();
  await Promise.all(
    orderedIds.map((id, index) =>
      prisma.supplier.update({ where: { id }, data: { sortOrder: index } })
    )
  );
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
}

// --- Agent (đại lý) ---
//
// ownerId scopes visibility: null = shared (chung), visible to everyone.
// A STAFF-owned agent (and its EXPORT transactions) is only visible to that
// staff member — see the ownerId filters in app/(app)/{cai-dat,xuat-hang}/page.tsx.
// Only ADMIN can assign/reassign an owner; STAFF always creates/owns agents
// as themselves; SHARED creates shared (ownerId null) agents.

// The owner <Select> submits "none" for "Chung" since Radix Select can't use
// an empty string as an item value.
function parseOwnerId(formData: FormData): string | null {
  const raw = String(formData.get("ownerId") ?? "").trim();
  return raw && raw !== "none" ? raw : null;
}

export async function createAgent(formData: FormData) {
  const session = await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên đại lý không được để trống");
  const note = String(formData.get("note") ?? "").trim() || null;

  let ownerId: string | null = null;
  if (session.user.role === "STAFF") {
    ownerId = session.user.id;
  } else if (session.user.role === "ADMIN") {
    ownerId = parseOwnerId(formData);
  }

  await prisma.agent.create({
    data: { name, note, ownerId, sortOrder: await nextSortOrder("agent") },
  });
  revalidatePath("/cai-dat");
  revalidatePath("/xuat-hang");
}

export async function updateAgent(id: string, formData: FormData) {
  const session = await requireAuth();
  const existing = await prisma.agent.findUniqueOrThrow({ where: { id } });
  if (session.user.role === "STAFF" && existing.ownerId !== session.user.id) {
    throw new Error("Bạn không có quyền sửa đại lý này");
  }

  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên đại lý không được để trống");
  const note = String(formData.get("note") ?? "").trim() || null;

  const data: { name: string; note: string | null; ownerId?: string | null } = { name, note };
  if (session.user.role === "ADMIN" && formData.has("ownerId")) {
    data.ownerId = parseOwnerId(formData);
  }

  await prisma.agent.update({ where: { id }, data });
  revalidatePath("/cai-dat");
  revalidatePath("/xuat-hang");
}

export async function deleteAgent(id: string) {
  const session = await requireAuth();
  if (session.user.role === "STAFF") {
    const existing = await prisma.agent.findUniqueOrThrow({ where: { id } });
    if (existing.ownerId !== session.user.id) {
      throw new Error("Bạn không có quyền xoá đại lý này");
    }
  }
  await prisma.agent.delete({ where: { id } });
  revalidatePath("/cai-dat");
  revalidatePath("/xuat-hang");
}

export async function reorderAgents(orderedIds: string[]) {
  await requireAuth();
  await Promise.all(
    orderedIds.map((id, index) =>
      prisma.agent.update({ where: { id }, data: { sortOrder: index } })
    )
  );
  revalidatePath("/cai-dat");
  revalidatePath("/xuat-hang");
}

// --- Brand ---

export async function createBrand(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên brand không được để trống");

  await prisma.brand.create({
    data: { name, sortOrder: await nextSortOrder("brand") },
  });
  revalidatePath("/cai-dat");
}

export async function updateBrand(id: string, formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên brand không được để trống");

  await prisma.brand.update({ where: { id }, data: { name } });
  revalidatePath("/cai-dat");
}

export async function deleteBrand(id: string) {
  await requireAuth();
  await prisma.brand.delete({ where: { id } });
  revalidatePath("/cai-dat");
}

export async function reorderBrands(orderedIds: string[]) {
  await requireAuth();
  await Promise.all(
    orderedIds.map((id, index) =>
      prisma.brand.update({ where: { id }, data: { sortOrder: index } })
    )
  );
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
  revalidatePath("/xuat-hang");
  revalidatePath("/so-do-kho");
}

// --- Category (phân loại: Sáp, Xịt phồng, Dưỡng...) ---

function revalidateCategoryPages() {
  revalidatePath("/cai-dat");
  revalidatePath("/hang-can-order");
}

export async function createCategory(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên phân loại không được để trống");
  if (await prisma.category.findUnique({ where: { name } })) {
    throw new Error(`Đã có phân loại "${name}"`);
  }
  await prisma.category.create({
    data: { name, sortOrder: await nextSortOrder("category") },
  });
  revalidateCategoryPages();
}

export async function updateCategory(id: string, formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Tên phân loại không được để trống");
  const dup = await prisma.category.findUnique({ where: { name } });
  if (dup && dup.id !== id) throw new Error(`Đã có phân loại "${name}"`);
  await prisma.category.update({ where: { id }, data: { name } });
  revalidateCategoryPages();
}

// Xoá phân loại không xoá SKU: các mã đó chỉ về "Chưa phân loại" (SetNull).
export async function deleteCategory(id: string) {
  await requireAuth();
  await prisma.category.delete({ where: { id } });
  revalidateCategoryPages();
}

export async function reorderCategories(orderedIds: string[]) {
  await requireAuth();
  await Promise.all(
    orderedIds.map((id, index) =>
      prisma.category.update({ where: { id }, data: { sortOrder: index } })
    )
  );
  revalidateCategoryPages();
}

// Gán phân loại cho nhiều mã một lần (chọn nhiều dòng ở bảng SKU).
// categoryId null = bỏ phân loại.
export async function setSkusCategory(skuIds: string[], categoryId: string | null) {
  await requireAuth();
  if (skuIds.length === 0) return;
  await prisma.sku.updateMany({ where: { id: { in: skuIds } }, data: { categoryId } });
  revalidateCategoryPages();
}

// --- Tình trạng hàng bên hãng & thứ tự hiển thị (trang Order theo hình) ---

// Hãng báo còn/hết: chỉ là cờ để lúc order biết mã nào đang không đặt được.
export async function setSkusSupplierStock(skuIds: string[], outOfStock: boolean) {
  await requireAuth();
  if (skuIds.length === 0) return;
  await prisma.sku.updateMany({
    where: { id: { in: skuIds } },
    data: { supplierOutOfStock: outOfStock, supplierStockAt: new Date() },
  });
  revalidatePath("/hang-can-order");
}

// Kiểm kho: nhân viên đánh dấu mã sắp hết / hết trong kho của mình. null =
// đủ hàng (bỏ đánh dấu). Ghi tên người kiểm để chủ biết ai báo, lúc nào.
export type StockLevel = "LOW" | "OUT";
export async function setSkusStockLevel(skuIds: string[], level: StockLevel | null) {
  const session = await requireAuth();
  if (skuIds.length === 0) return;
  if (level !== null && level !== "LOW" && level !== "OUT") throw new Error("Tình trạng không hợp lệ");
  await prisma.sku.updateMany({
    where: { id: { in: skuIds } },
    data: {
      stockLevel: level,
      stockCheckAt: level ? new Date() : null,
      stockCheckBy: level ? session.user.name : null,
    },
  });
  revalidatePath("/hang-can-order");
}

// Sắp lại thứ tự một nhóm mã (cùng brand + phân loại) mà không đụng tới các
// mã khác: lấy đúng các "chỗ" sortOrder nhóm đang giữ rồi chia lại theo thứ tự
// mới. Nhờ vậy thứ tự của brand/nhóm khác (và bảng SKU ở Cài đặt) vẫn nguyên.
export async function reorderSkuGroup(orderedIds: string[]) {
  await requireAuth();
  if (new Set(orderedIds).size !== orderedIds.length) throw new Error("Danh sách bị trùng mã");
  const rows = await prisma.sku.findMany({
    where: { id: { in: orderedIds } },
    select: { sortOrder: true },
  });
  if (rows.length !== orderedIds.length) {
    throw new Error("Danh sách mã đã thay đổi, hãy tải lại trang");
  }
  const slots = rows.map((r) => r.sortOrder).sort((a, b) => a - b);
  // Hiếm khi có hai mã trùng sortOrder; nếu có thì giãn ra cho khỏi hoà nhau.
  for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
  await prisma.$transaction(
    orderedIds.map((id, i) => prisma.sku.update({ where: { id }, data: { sortOrder: slots[i] } }))
  );
  revalidatePath("/hang-can-order");
  revalidatePath("/cai-dat");
}

// --- Sku ---

// Select của khu vực gửi "none" khi chưa gán khu, vì Radix Select không nhận
// value rỗng — giống parseOwnerId ở trên.
function parseZoneId(formData: FormData): string | null {
  const raw = String(formData.get("zoneId") ?? "").trim();
  return raw && raw !== "none" ? raw : null;
}

function parseCategoryId(formData: FormData): string | null {
  const raw = String(formData.get("categoryId") ?? "").trim();
  return raw && raw !== "none" ? raw : null;
}

export async function createSku(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  const brandId = String(formData.get("brandId") ?? "");
  const unitsPerCase = Number(formData.get("unitsPerCase") ?? 1);
  const supplierId = String(formData.get("supplierId") ?? "") || null;
  const size = String(formData.get("size") ?? "").trim() || null;
  const zoneId = parseZoneId(formData);
  const categoryId = parseCategoryId(formData);
  const isQuickCreate = formData.get("isQuickCreate") === "on";
  let code = String(formData.get("code") ?? "").trim();

  if (!name) throw new Error("Tên sản phẩm không được để trống");
  if (!brandId) throw new Error("Vui lòng chọn brand");
  if (!unitsPerCase || unitsPerCase < 1) {
    throw new Error("Số lượng lẻ/thùng phải lớn hơn 0");
  }

  if (!code) {
    const brand = await prisma.brand.findUniqueOrThrow({
      where: { id: brandId },
    });
    code = await generateSkuCode(brand.name);
  }

  await prisma.sku.create({
    data: {
      code,
      name,
      size,
      brandId,
      unitsPerCase,
      supplierId,
      zoneId,
      categoryId,
      isQuickCreate,
      sortOrder: await nextSortOrder("sku"),
    },
  });
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
  revalidatePath("/xuat-hang");
  revalidatePath("/so-do-kho");
}

export async function updateSku(id: string, formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  const brandId = String(formData.get("brandId") ?? "");
  const unitsPerCase = Number(formData.get("unitsPerCase") ?? 1);
  const supplierId = String(formData.get("supplierId") ?? "") || null;
  const size = String(formData.get("size") ?? "").trim() || null;
  const zoneId = parseZoneId(formData);
  const categoryId = parseCategoryId(formData);
  const isQuickCreate = formData.get("isQuickCreate") === "on";

  if (!name) throw new Error("Tên sản phẩm không được để trống");
  if (!brandId) throw new Error("Vui lòng chọn brand");
  if (!unitsPerCase || unitsPerCase < 1) {
    throw new Error("Số lượng lẻ/thùng phải lớn hơn 0");
  }

  await prisma.sku.update({
    where: { id },
    data: { name, size, brandId, unitsPerCase, supplierId, zoneId, categoryId, isQuickCreate },
  });
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
  revalidatePath("/xuat-hang");
  revalidatePath("/so-do-kho");
}

export async function deleteSku(id: string) {
  await requireAuth();
  await prisma.sku.delete({ where: { id } });
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
  revalidatePath("/xuat-hang");
  revalidatePath("/so-do-kho");
}

export async function reorderSkus(orderedIds: string[]) {
  await requireAuth();
  await Promise.all(
    orderedIds.map((id, index) =>
      prisma.sku.update({ where: { id }, data: { sortOrder: index } })
    )
  );
  revalidatePath("/cai-dat");
  revalidatePath("/hang-ve-kho");
  revalidatePath("/xuat-hang");
  revalidatePath("/so-do-kho");
}

export async function findOrCreateSkuByName(
  name: string,
  brandId: string
): Promise<{ id: string; code: string; unitsPerCase: number }> {
  await requireAuth();
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Tên sản phẩm không được để trống");

  const existing = await prisma.sku.findFirst({
    where: { name: trimmedName, brandId },
  });
  if (existing) return existing;

  const brand = await prisma.brand.findUniqueOrThrow({
    where: { id: brandId },
  });
  const code = await generateSkuCode(brand.name);

  const created = await prisma.sku.create({
    data: { code, name: trimmedName, brandId, unitsPerCase: 1, sortOrder: await nextSortOrder("sku") },
  });
  revalidatePath("/cai-dat");
  return created;
}
