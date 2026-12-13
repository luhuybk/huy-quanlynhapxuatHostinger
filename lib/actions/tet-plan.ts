"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

// Tồn đếm tay cho tab tạm "Trữ Tết 2027". stock = null là bỏ số sửa, quay về tồn gốc.
export async function setTetStock(key: string, stock: number | null) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  if (!key || key.length > 191) throw new Error("Mã không hợp lệ");

  if (stock === null) {
    await prisma.tetPlanStock.deleteMany({ where: { key } });
  } else {
    if (!Number.isFinite(stock) || stock < 0 || stock > 10_000_000) throw new Error("Số tồn không hợp lệ");
    const value = Math.round(stock);
    const by = session.user.name ?? null;
    await prisma.tetPlanStock.upsert({
      where: { key },
      create: { key, stock: value, updatedBy: by },
      update: { stock: value, updatedBy: by },
    });
  }
  revalidatePath("/hang-can-order");
}
