"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Copy, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  TET_GIFTS,
  TET_ITEMS,
  TET_PERFUME_RESERVE,
  TET_PERFUME_WEEKS,
  TET_UPDATED,
  type TetItem,
} from "@/lib/tet-2027";

const nf = new Intl.NumberFormat("vi-VN");
const n = (x: number) => nf.format(x);
const cases = (r: TetItem) =>
  r.unitsPerCase > 1 ? Math.ceil(r.need / r.unitsPerCase) : 0;
const hot = (o: string | null) =>
  o === "đã hết" || /\/12$/.test(o ?? "") || (/\/1$/.test(o ?? "") && parseInt(o ?? "0") <= 8);

const PERFUME_KEY = "tet27-nuoc-hoa-ton";
// Tồn nước hoa đếm được lưu trong trình duyệt này.
const perfumeListeners = new Set<() => void>();
const readPerfume = () => {
  try {
    return localStorage.getItem(PERFUME_KEY) ?? "";
  } catch {
    return "";
  }
};
const writePerfume = (v: string) => {
  try {
    localStorage.setItem(PERFUME_KEY, v);
  } catch {}
  perfumeListeners.forEach((f) => f());
};
const subscribePerfume = (f: () => void) => {
  perfumeListeners.add(f);
  return () => perfumeListeners.delete(f);
};

function orderText(brand: string, items: TetItem[]) {
  return (
    `Đơn đặt hàng ${brand} – trữ Tết 2027\n` +
    items
      .map((r) => {
        const c = cases(r);
        return `- ${r.name}: ${r.need}${c ? ` (≈ ${c} thùng × ${r.unitsPerCase})` : ""}${r.urgent ? ` – cần gấp ${r.urgent}` : ""}`;
      })
      .join("\n")
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Đã copy, dán qua Zalo/Messenger cho hãng");
  } catch {
    toast.error("Không copy được, hãy chọn chữ và copy tay");
  }
}

export function Tet2027Plan() {
  const [q, setQ] = useState("");
  const perfumeStock = useSyncExternalStore(subscribePerfume, readPerfume, () => "");

  const total = TET_ITEMS.reduce((s, r) => s + r.need, 0);
  const urgent = TET_ITEMS.reduce((s, r) => s + r.urgent, 0);

  const brands = useMemo(() => {
    const s = q.trim().toLowerCase();
    const by = new Map<string, TetItem[]>();
    for (const r of TET_ITEMS) {
      if (s && !`${r.name} ${r.brand}`.toLowerCase().includes(s)) continue;
      const a = by.get(r.brand) ?? [];
      a.push(r);
      by.set(r.brand, a);
    }
    return [...by.entries()]
      .map(([brand, items]) => ({
        brand,
        items: items.sort((a, b) => b.need - a.need),
        total: items.reduce((x, r) => x + r.need, 0),
        urgent: items.reduce((x, r) => x + r.urgent, 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [q]);

  const perfumeOrders = TET_PERFUME_WEEKS.reduce((s, w) => s + w.orders, 0);
  const perfumeNeed = Math.ceil(perfumeOrders * (1 + TET_PERFUME_RESERVE));
  const perfumeTo8Jan = Math.ceil(
    TET_PERFUME_WEEKS.slice(0, 4).reduce((s, w) => s + w.orders, 0) * (1 + TET_PERFUME_RESERVE)
  );
  const stockNum = perfumeStock.trim() === "" ? null : Math.max(0, Math.round(+perfumeStock) || 0);
  const perfumeMore = stockNum === null ? null : Math.max(0, perfumeNeed - stockNum);

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border bg-muted/40 p-4 text-sm">
        <p className="font-medium">Kế hoạch trữ hàng Tết 2027 · chốt ngày {TET_UPDATED}</p>
        <p className="mt-1 text-muted-foreground">
          Tết 06/02/2027. Số dưới đây đã gồm dự phòng 20% và đủ hàng bán tới 26/2 (hãng nghỉ Tết).
          Đặt gấp = cần đặt ngay để không đứt hàng trước 8/1. Phần còn lại đặt trước 25/12 để hàng về
          kho trước 5/1. Tồn lấy từ Sapo, riêng Roug theo kho đếm 12/12.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Tổng cần đặt" value={`${n(total)} sp`} sub={`${TET_ITEMS.length} mã, chưa tính quà`} />
        <Stat label="Đặt gấp (ngay)" value={`${n(urgent)} sp`} sub="đủ bán tới 8/1" accent />
        <Stat label="Đợt 2 (trước 25/12)" value={`${n(total - urgent)} sp`} sub="cho cao điểm và sau Tết" />
      </div>

      <div className="rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">Nước hoa mini tặng mỗi đơn</h3>
          <span className="text-sm text-muted-foreground">từ 12/12 tới 26/2</span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Stat label="Cần có cả mùa Tết" value={`${n(perfumeNeed)} chai`} sub={`≈ ${n(perfumeOrders)} đơn gửi đi + dự phòng 20%`} accent />
          <Stat label="Riêng tới 8/1" value={`${n(perfumeTo8Jan)} chai`} sub="phải có sẵn ngay" />
          <div className="rounded-lg border p-3">
            <label className="text-xs text-muted-foreground" htmlFor="perfume-stock">
              Tồn nước hoa mini đếm được
            </label>
            <Input
              id="perfume-stock"
              type="number"
              inputMode="numeric"
              className="mt-1 h-10 text-base"
              placeholder="Gõ số chai đang có"
              value={perfumeStock}
              onChange={(e) => writePerfume(e.target.value)}
            />
            <p className="mt-1 text-sm">
              {perfumeMore === null ? (
                <span className="text-muted-foreground">Gõ tồn để biết cần làm thêm bao nhiêu</span>
              ) : perfumeMore > 0 ? (
                <>Cần làm thêm <b className="text-red-600 dark:text-red-400">{n(perfumeMore)} chai</b></>
              ) : (
                <b>Đủ cho cả mùa Tết</b>
              )}
            </p>
          </div>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Số đơn dự kiến từng tuần</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 font-medium">Tuần</th>
                  <th className="py-1 text-right font-medium">Đơn gửi đi</th>
                  <th className="py-1 text-right font-medium">Nước hoa (gồm dự phòng)</th>
                </tr>
              </thead>
              <tbody>
                {TET_PERFUME_WEEKS.map((w) => (
                  <tr key={w.label} className="border-t">
                    <td className="py-1">{w.label}</td>
                    <td className="py-1 text-right tabular-nums">{n(w.orders)}</td>
                    <td className="py-1 text-right tabular-nums">
                      {n(Math.ceil(w.orders * (1 + TET_PERFUME_RESERVE)))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-muted-foreground">
              Theo nhịp đơn Tết năm ngoái: 2 tuần cuối trước Tết đơn gấp 2,3 và 3,3 lần tuần thường,
              tuần sát Tết gần như dừng giao.
            </p>
          </div>
        </details>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="h-10 pl-9 text-base"
          placeholder="Tìm mã hoặc hãng…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Tìm mã hoặc hãng"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {brands.map((b) => (
          <div key={b.brand} className="flex flex-col rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
              <div>
                <h3 className="text-base font-semibold">{b.brand}</h3>
                <p className="text-sm text-muted-foreground">
                  {b.items.length} mã · {n(b.total)} sp
                  {b.urgent ? <> · <span className="font-medium text-red-600 dark:text-red-400">gấp {n(b.urgent)}</span></> : null}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => copy(orderText(b.brand, b.items))}>
                <Copy className="h-4 w-4" /> Copy đơn
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Sản phẩm</th>
                    <th className="px-2 py-2 text-right font-medium">Tồn</th>
                    <th className="px-2 py-2 text-right font-medium">Hết khoảng</th>
                    <th className="px-2 py-2 text-right font-medium">Gấp</th>
                    <th className="px-3 py-2 text-right font-medium">Tổng đặt</th>
                  </tr>
                </thead>
                <tbody>
                  {b.items.map((r) => {
                    const c = cases(r);
                    return (
                      <tr key={r.name} className="border-t align-top">
                        <td className="px-3 py-2">
                          <div className="font-medium">{r.name}</div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {r.counted ? <Badge variant="secondary">Kho đếm 12/12</Badge> : null}
                            {r.supplierOut ? <Badge variant="destructive">Hãng báo hết</Badge> : null}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{n(r.stock)}</td>
                        <td className={`px-2 py-2 text-right ${hot(r.outBy) ? "font-medium text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
                          {r.outBy ?? "sau Tết"}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{r.urgent ? n(r.urgent) : "–"}</td>
                        <td className="px-3 py-2 text-right">
                          <b className="tabular-nums">{n(r.need)}</b>
                          {c ? <div className="text-xs text-muted-foreground">≈ {c} thùng × {r.unitsPerCase}</div> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {brands.length === 0 ? <p className="text-sm text-muted-foreground">Không có mã nào khớp.</p> : null}
      </div>

      {TET_GIFTS.length ? (
        <div className="rounded-xl border p-4 text-sm">
          <h3 className="text-base font-semibold">Quà tặng khác cần thêm</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {TET_GIFTS.map((g) => (
              <li key={g.name}>
                {g.name === "Quà tăng 1" ? "Quà tặng 1 (gói quà)" : g.name}: còn {n(g.stock)}, cần thêm <b>{n(g.need)}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${accent ? "text-red-600 dark:text-red-400" : ""}`}>{value}</div>
      {sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}
