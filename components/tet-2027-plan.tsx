"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Search, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { setTetStock } from "@/lib/actions/tet-plan";
import {
  TET_GIFTS,
  TET_ITEMS,
  TET_PERFUME_KEY,
  TET_PERFUME_RESERVE,
  TET_PERFUME_WEEKS,
  TET_START,
  TET_UPDATED,
  type TetItem,
} from "@/lib/tet-2027";

type Saved = { key: string; stock: number; updatedBy: string | null; updatedAt: string };
type Calc = TetItem & {
  have: number;
  edited: Saved | null;
  need: number;
  urgent: number;
  cases: number;
  outBy: string | null;
};

const nf = new Intl.NumberFormat("vi-VN");
const n = (x: number) => nf.format(x);
const ddmm = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
};
const hot = (o: string | null) =>
  o === "đã hết" || /\/12$/.test(o ?? "") || (/\/1$/.test(o ?? "") && parseInt(o ?? "0") <= 8);

function calc(r: TetItem, edited: Saved | null): Calc {
  const have = edited ? edited.stock : r.stock;
  const need = Math.max(0, r.total - have);
  const urgent = Math.min(need, Math.max(0, r.urgentTarget - have));
  const cases = r.unitsPerCase > 1 && need ? Math.ceil(need / r.unitsPerCase) : 0;
  let outBy: string | null = null;
  if (have <= 0) outBy = "đã hết";
  else {
    let cum = 0;
    for (let i = 0; i < r.weeks.length; i++) {
      const w = r.weeks[i];
      if (w > 0 && cum + w > have) {
        const d = new Date(TET_START + "T00:00:00");
        d.setDate(d.getDate() + Math.floor((i + (have - cum) / w) * 7));
        outBy = `${d.getDate()}/${d.getMonth() + 1}`;
        break;
      }
      cum += w;
    }
  }
  return { ...r, have, edited, need, urgent, cases, outBy };
}

function orderText(brand: string, items: Calc[]) {
  return (
    `Đơn đặt hàng ${brand} – trữ Tết 2027\n` +
    items
      .filter((r) => r.need > 0)
      .map(
        (r) =>
          `- ${r.name}: ${r.need}${r.cases ? ` (≈ ${r.cases} thùng × ${r.unitsPerCase})` : ""}${r.urgent ? ` – cần gấp ${r.urgent}` : ""}`
      )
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

export function Tet2027Plan({ saved }: { saved: Saved[] }) {
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [stocks, setStocks] = useState<Record<string, Saved>>(() =>
    Object.fromEntries(saved.map((s) => [s.key, s]))
  );
  const [, startTransition] = useTransition();

  function save(key: string, raw: string, original: number) {
    const v = raw.trim();
    const value = v === "" ? null : Math.max(0, Math.round(Number(v)));
    if (value !== null && !Number.isFinite(value)) return;
    const prev = stocks[key];
    if ((value === null && !prev) || (prev && value === prev.stock)) return;
    // Gõ lại đúng số gốc thì coi như bỏ số sửa (trừ nước hoa, không có số gốc).
    const clear = value === null || (key !== TET_PERFUME_KEY && value === original);
    if (clear && !prev) return;
    setStocks((s) => {
      const next = { ...s };
      if (clear) delete next[key];
      else next[key] = { key, stock: value!, updatedBy: "bạn", updatedAt: new Date().toISOString() };
      return next;
    });
    startTransition(async () => {
      try {
        await setTetStock(key, clear ? null : value);
        toast.success(clear ? "Đã bỏ số sửa" : "Đã lưu tồn");
      } catch {
        toast.error("Chưa lưu được, thử lại");
        setStocks((s) => {
          const next = { ...s };
          if (prev) next[key] = prev;
          else delete next[key];
          return next;
        });
      }
    });
  }

  const all = useMemo(() => TET_ITEMS.map((r) => calc(r, stocks[r.name] ?? null)), [stocks]);
  const gifts = useMemo(() => TET_GIFTS.map((r) => calc(r, stocks[r.name] ?? null)), [stocks]);
  const total = all.reduce((s, r) => s + r.need, 0);
  const urgent = all.reduce((s, r) => s + r.urgent, 0);
  const needCount = all.filter((r) => r.need > 0).length;
  const editedCount = all.filter((r) => r.edited).length;

  const brands = useMemo(() => {
    const s = q.trim().toLowerCase();
    const by = new Map<string, Calc[]>();
    for (const r of all) {
      if (s && !`${r.name} ${r.brand}`.toLowerCase().includes(s)) continue;
      if (!s && !showAll && r.need === 0 && !r.edited) continue;
      const a = by.get(r.brand) ?? [];
      a.push(r);
      by.set(r.brand, a);
    }
    return [...by.entries()]
      .map(([brand, items]) => ({
        brand,
        items: items.sort((a, b) => b.need - a.need || b.forecast - a.forecast),
        total: items.reduce((x, r) => x + r.need, 0),
        urgent: items.reduce((x, r) => x + r.urgent, 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [all, q, showAll]);

  const pWeeks = TET_PERFUME_WEEKS.map((w) => Math.ceil(w.orders * (1 + TET_PERFUME_RESERVE)));
  const perfumeOrders = TET_PERFUME_WEEKS.reduce((s, w) => s + w.orders, 0);
  const perfumeNeed = pWeeks.reduce((s, x) => s + x, 0);
  const perfumeTo8Jan = pWeeks.slice(0, 4).reduce((s, x) => s + x, 0);
  const perfumeSaved = stocks[TET_PERFUME_KEY] ?? null;
  const perfumeMore = perfumeSaved ? Math.max(0, perfumeNeed - perfumeSaved.stock) : null;
  let perfumeOut: string | null = null;
  if (perfumeSaved) {
    let cum = 0;
    for (let i = 0; i < pWeeks.length; i++) {
      if (cum + pWeeks[i] > perfumeSaved.stock) {
        const d = new Date(TET_START + "T00:00:00");
        d.setDate(d.getDate() + Math.floor((i + (perfumeSaved.stock - cum) / pWeeks[i]) * 7));
        perfumeOut = `${d.getDate()}/${d.getMonth() + 1}`;
        break;
      }
      cum += pWeeks[i];
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border bg-muted/40 p-4 text-sm">
        <p className="font-medium">Kế hoạch trữ hàng Tết 2027 · chốt ngày {TET_UPDATED}</p>
        <p className="mt-1 text-muted-foreground">
          Tết 06/02/2027. Số dưới đây đã gồm dự phòng 20% và đủ hàng bán tới 26/2 (hãng nghỉ Tết).
          Đặt gấp = cần đặt ngay để không đứt hàng trước 8/1. Phần còn lại đặt trước 25/12 để hàng về
          kho trước 5/1.
        </p>
        <p className="mt-1 text-muted-foreground">
          Tồn gốc lấy từ Sapo. Tồn thực tế khác thì gõ số đếm vào ô Tồn rồi bấm Enter: số cần đặt tự
          tính lại và lưu chung cho mọi người. Xoá trống ô để quay về số gốc.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Tổng cần đặt"
          value={`${n(total)} sp`}
          sub={`${needCount} mã, chưa tính quà${editedCount ? ` · ${editedCount} mã đã sửa tồn` : ""}`}
        />
        <Stat label="Đặt gấp (ngay)" value={`${n(urgent)} sp`} sub="đủ bán tới 8/1" accent />
        <Stat label="Đợt 2 (trước 25/12)" value={`${n(total - urgent)} sp`} sub="cho cao điểm và sau Tết" />
      </div>

      <div className="rounded-xl border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">Nước hoa mini tặng mỗi đơn</h3>
          <span className="text-sm text-muted-foreground">
            từ 12/12 tới 12/3 · hàng Trung, sau Tết về chậm
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Stat
            label="Cần có tới 12/3"
            value={`${n(perfumeNeed)} chai`}
            sub={`≈ ${n(perfumeOrders)} đơn gửi đi + dự phòng 20%`}
          />
          <div className="rounded-lg border p-3">
            <label className="text-xs text-muted-foreground" htmlFor="perfume-stock">
              Tồn nước hoa mini đếm được
            </label>
            <StockInput
              id="perfume-stock"
              className="mt-1 h-10 w-full text-base"
              value={perfumeSaved?.stock ?? null}
              placeholder="Gõ số chai đang có"
              onCommit={(v) => save(TET_PERFUME_KEY, v, -1)}
            />
            {perfumeSaved ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {perfumeSaved.updatedBy ?? "Đã"} sửa {ddmm(perfumeSaved.updatedAt)}
              </p>
            ) : null}
          </div>
          {perfumeMore === null ? (
            <Stat label="Riêng tới 8/1" value={`${n(perfumeTo8Jan)} chai`} sub="phải có sẵn ngay" />
          ) : (
            <Stat
              label="Cần đặt thêm"
              value={perfumeMore ? `${n(perfumeMore)} chai` : "Đủ"}
              sub={perfumeOut ? `Tồn hiện tại hết khoảng ${perfumeOut}: lô hàng Trung phải về trước ngày này` : "Đủ dùng tới 12/3"}
              accent={perfumeMore > 0}
            />
          )}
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
                {TET_PERFUME_WEEKS.map((w, i) => (
                  <tr key={w.label} className="border-t">
                    <td className="py-1">{w.label}</td>
                    <td className="py-1 text-right tabular-nums">{n(w.orders)}</td>
                    <td className="py-1 text-right tabular-nums">{n(pWeeks[i])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-muted-foreground">
              Theo nhịp đơn Tết năm ngoái: 2 tuần cuối trước Tết đơn gấp 2,3 và 3,3 lần tuần thường,
              tuần sát Tết gần như dừng giao, tuần thứ 4 sau Tết đã về 81%.
            </p>
          </div>
        </details>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-10 pl-9 text-base"
            placeholder="Tìm mã hoặc hãng…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Tìm mã hoặc hãng"
          />
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Hiện cả mã còn đủ hàng
        </label>
      </div>

      <div className="grid gap-4 2xl:grid-cols-2">
        {brands.map((b) => (
          <div key={b.brand} className="flex min-w-0 flex-col rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
              <div>
                <h3 className="text-base font-semibold">{b.brand}</h3>
                <p className="text-sm text-muted-foreground">
                  {b.total ? `${b.items.filter((r) => r.need > 0).length} mã cần đặt · ${n(b.total)} sp` : "Đủ hàng"}
                  {b.urgent ? (
                    <>
                      {" "}· <span className="font-medium text-red-600 dark:text-red-400">gấp {n(b.urgent)}</span>
                    </>
                  ) : null}
                </p>
              </div>
              {b.total ? (
                <Button variant="outline" size="sm" onClick={() => copy(orderText(b.brand, b.items))}>
                  <Copy className="h-4 w-4" /> Copy đơn
                </Button>
              ) : null}
            </div>
            <ItemTable items={b.items} onSave={save} />
          </div>
        ))}
        {brands.length === 0 ? <p className="text-sm text-muted-foreground">Không có mã nào khớp.</p> : null}
      </div>

      {gifts.length ? (
        <div className="flex min-w-0 flex-col rounded-xl border">
          <div className="border-b p-3">
            <h3 className="text-base font-semibold">Quà tặng khác</h3>
          </div>
          <ItemTable items={gifts} onSave={save} />
        </div>
      ) : null}
    </div>
  );
}

type OnSave = (key: string, v: string, original: number) => void;

function Badges({ r }: { r: Calc }) {
  if (!r.edited && !r.counted && !r.supplierOut) return null;
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {r.edited ? (
        <Badge variant="secondary">
          {r.edited.updatedBy ?? "Đã"} sửa tồn {ddmm(r.edited.updatedAt)}
        </Badge>
      ) : r.counted ? (
        <Badge variant="secondary">Kho đếm 12/12</Badge>
      ) : null}
      {r.supplierOut ? <Badge variant="destructive">Hãng báo hết</Badge> : null}
    </div>
  );
}

function StockCell({ r, onSave, align }: { r: Calc; onSave: OnSave; align: "start" | "end" }) {
  return (
    <>
      <div className={`flex items-center gap-1 ${align === "end" ? "justify-end" : ""}`}>
        <StockInput
          className={`h-9 w-24 text-right text-base ${r.edited ? "border-primary" : ""}`}
          value={r.have}
          ariaLabel={`Tồn – ${r.name}`}
          onCommit={(v) => onSave(r.name, v, r.stock)}
        />
        {r.edited ? (
          <button
            type="button"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            title="Quay về số gốc"
            aria-label={`Quay về tồn gốc – ${r.name}`}
            onClick={() => onSave(r.name, "", r.stock)}
          >
            <Undo2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {r.edited ? <div className="mt-0.5 text-xs text-muted-foreground">gốc {n(r.stock)}</div> : null}
    </>
  );
}

const outClass = (r: Calc) =>
  hot(r.outBy) ? "font-medium text-red-600 dark:text-red-400" : "text-muted-foreground";
const label = (r: Calc) => (r.name === "Quà tăng 1" ? "Quà tặng 1 (gói quà)" : r.name);

function ItemTable({ items, onSave }: { items: Calc[]; onSave: OnSave }) {
  return (
    <>
      {/* Điện thoại: mỗi mã một thẻ, không phải kéo ngang. */}
      <ul className="lg:hidden">
        {items.map((r) => (
          <li key={r.name} className="border-t p-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">{label(r)}</div>
                <Badges r={r} />
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xs text-muted-foreground">Tổng đặt</div>
                <b className="text-lg tabular-nums">{r.need ? n(r.need) : "–"}</b>
                {r.cases ? (
                  <div className="text-xs text-muted-foreground">
                    ≈ {r.cases} thùng × {r.unitsPerCase}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="mt-2 flex items-start gap-4">
              <div>
                <div className="mb-0.5 text-xs text-muted-foreground">Tồn (sửa được)</div>
                <StockCell r={r} onSave={onSave} align="start" />
              </div>
              <div>
                <div className="mb-0.5 text-xs text-muted-foreground">Hết khoảng</div>
                <div className={`flex h-9 items-center ${outClass(r)}`}>{r.outBy ?? "sau Tết"}</div>
              </div>
              <div>
                <div className="mb-0.5 text-xs text-muted-foreground">Gấp</div>
                <div className="flex h-9 items-center tabular-nums">{r.urgent ? n(r.urgent) : "–"}</div>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="whitespace-nowrap text-left text-muted-foreground">
              <th className="px-3 py-2 font-medium">Sản phẩm</th>
              <th className="px-2 py-2 text-right font-medium">Tồn (sửa được)</th>
              <th className="px-2 py-2 text-right font-medium">Hết khoảng</th>
              <th className="px-2 py-2 text-right font-medium">Gấp</th>
              <th className="px-3 py-2 text-right font-medium">Tổng đặt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.name} className="border-t align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{label(r)}</div>
                  <Badges r={r} />
                </td>
                <td className="px-2 py-2 text-right">
                  <StockCell r={r} onSave={onSave} align="end" />
                </td>
                <td className={`px-2 py-2 text-right ${outClass(r)}`}>{r.outBy ?? "sau Tết"}</td>
                <td className="px-2 py-2 text-right tabular-nums">{r.urgent ? n(r.urgent) : "–"}</td>
                <td className="px-3 py-2 text-right">
                  <b className="tabular-nums">{r.need ? n(r.need) : "–"}</b>
                  {r.cases ? (
                    <div className="whitespace-nowrap text-xs text-muted-foreground">
                      ≈ {r.cases} thùng × {r.unitsPerCase}
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Ô số: gõ xong bấm Enter hoặc rời ô mới lưu. key theo giá trị để cập nhật khi số đổi.
function StockInput({
  value,
  onCommit,
  className,
  placeholder,
  ariaLabel,
  id,
}: {
  value: number | null;
  onCommit: (v: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
}) {
  return (
    <Input
      key={value ?? "empty"}
      id={id}
      type="number"
      inputMode="numeric"
      min={0}
      className={className}
      placeholder={placeholder}
      aria-label={ariaLabel}
      defaultValue={value ?? ""}
      onBlur={(e) => onCommit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${accent ? "text-red-600 dark:text-red-400" : ""}`}>
        {value}
      </div>
      {sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}
