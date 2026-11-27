"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Check, Minus, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { zoneColor } from "@/lib/zone-colors";
import { compareZoneCode, skuDisplayName } from "@/lib/sku-label";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { ListSummary, type SummaryStat } from "@/components/list-summary";
import { SortHeader } from "@/components/sort-header";
import {
  updateItemFlags,
  updateTransactionsFlags,
  updateItemsFlags,
  deleteTransaction,
} from "@/lib/actions/transactions";
import { TransactionForm, type EditableTransaction } from "@/components/transaction-form";
import type { SkuOption } from "@/components/sku-picker";

type Role = "ADMIN" | "SHARED" | "STAFF";

type TransactionListItem = {
  id: string;
  code: string;
  date: Date;
  note: string | null;
  supplier: { id: string; name: string } | null;
  agent: { id: string; name: string } | null;
  createdBy: { name: string };
  paidDebt: boolean;
  receivedWarehouse: boolean;
  goodsShipped: boolean;
  paid: boolean;
  settled: boolean;
  items: {
    id: string;
    unitType: string;
    quantityInput: number;
    quantityUnits: number;
    matchedQuantity: boolean;
    matchedDebt: boolean;
    sku: {
      id: string;
      name: string;
      code: string;
      brandId: string;
      unitsPerCase: number;
      brand: { name: string };
      zone: { code: string; color: string } | null;
    };
  }[];
};

type Brand = { id: string; name: string };
type Partner = { id: string; name: string };

function formatDate(d: Date) {
  return new Date(d).toLocaleDateString("vi-VN");
}

// Trên điện thoại bảng hẹp, bỏ bớt 2 số của năm cho vừa màn hình.
function formatDateShort(d: Date) {
  return new Date(d).toLocaleDateString("vi-VN", {
    day: "numeric",
    month: "numeric",
    year: "2-digit",
  });
}

function partnerName(t: TransactionListItem) {
  return t.supplier?.name ?? t.agent?.name ?? "";
}

function MatchSummary({
  items,
  field,
  onToggle,
}: {
  items: TransactionListItem["items"];
  field: ItemFlagKey;
  // Có thì bấm vào để khớp hết các món của phiếu (hoặc bỏ hết nếu đã khớp đủ).
  onToggle?: () => void;
}) {
  const matched = items.filter((i) => i[field]).length;
  const total = items.length;
  const allMatched = matched === total;
  const badge = (
    <Badge
      variant={allMatched ? "success" : "outline"}
      className={cn(onToggle && "cursor-pointer hover:border-foreground/40")}
    >
      {matched}/{total}
    </Badge>
  );
  if (!onToggle || total === 0) return badge;
  return (
    <button
      type="button"
      className="-m-2 p-2"
      title={allMatched ? "Bỏ khớp tất cả món" : "Khớp tất cả món của phiếu"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {badge}
    </button>
  );
}

type ItemFlagKey = "matchedQuantity" | "matchedDebt";

const ITEM_FLAGS: { key: ItemFlagKey; label: string }[] = [
  { key: "matchedQuantity", label: "Khớp SL" },
  { key: "matchedDebt", label: "Khớp CN" },
];

// Khớp CN dính tới tiền nên giữ cho admin, như ô tick trong chi tiết phiếu.
function canSetItemFlag(key: ItemFlagKey, isAdmin: boolean) {
  return isAdmin || key === "matchedQuantity";
}

function StatusBadge({
  done,
  doneLabel,
  pendingLabel = "Chưa",
  onToggle,
}: {
  done: boolean;
  doneLabel: string;
  pendingLabel?: string;
  // Có thì bấm thẳng vào nhãn để tick/bỏ tick, khỏi mở chi tiết phiếu.
  onToggle?: () => void;
}) {
  // Chỉ tô xanh khi đã xong; việc chưa xong để trung tính, nhìn cả bảng sẽ
  // thấy ngay dòng nào "thiếu màu xanh" thay vì cả cột rực lên một màu.
  // Trên điện thoại thu lại còn dấu tích / gạch ngang cho vừa màn hình —
  // tiêu đề cột vẫn cho biết đang nói về việc gì.
  const badge = (
    <Badge
      variant={done ? "success" : "outline"}
      title={done ? doneLabel : pendingLabel}
      className={cn("px-1.5 sm:px-2.5", onToggle && "cursor-pointer hover:border-foreground/40")}
    >
      <span className="sm:hidden">
        {done ? <Check className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
      </span>
      <span className="hidden sm:inline">{done ? doneLabel : pendingLabel}</span>
    </Badge>
  );
  if (!onToggle) return badge;
  return (
    <button
      type="button"
      // Vùng bấm rộng hơn cái nhãn cho dễ trúng trên điện thoại.
      className="-m-2 p-2"
      aria-label={done ? `Bỏ đánh dấu ${doneLabel}` : `Đánh dấu ${doneLabel}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {badge}
    </button>
  );
}

type FlagKey = "paidDebt" | "receivedWarehouse" | "goodsShipped" | "paid" | "settled";

// Các cờ của từng loại phiếu, theo đúng thứ tự cột trong bảng.
const FLAGS: Record<"IMPORT" | "EXPORT", { key: FlagKey; label: string; doneLabel: string }[]> = {
  IMPORT: [
    { key: "receivedWarehouse", label: "Nhập kho", doneLabel: "Đã nhập" },
    { key: "paidDebt", label: "Đã TT công nợ", doneLabel: "Đã TT" },
  ],
  EXPORT: [
    { key: "goodsShipped", label: "Đã xuất", doneLabel: "Đã xuất" },
    { key: "paid", label: "Đã thanh toán", doneLabel: "Đã TT" },
    { key: "settled", label: "Tất toán", doneLabel: "Tất toán" },
  ],
};

// Tài khoản không phải admin chỉ tick được việc kho (nhập kho / đã xuất), còn
// các cột tiền giữ cho admin — giống quy định trong bảng chi tiết phiếu.
function canSetFlag(key: FlagKey, isAdmin: boolean) {
  return isAdmin || key === "receivedWarehouse" || key === "goodsShipped";
}

// Số phiếu còn dang dở của danh sách đang xem. Các key lọc khớp với
// STATUS_FILTERS trong date-range-filter.tsx nên bấm vào là lọc được ngay.
function pendingStats(
  type: "IMPORT" | "EXPORT",
  transactions: TransactionListItem[]
): SummaryStat[] {
  return type === "IMPORT"
    ? [
        {
          label: "chưa nhập kho",
          count: transactions.filter((t) => !t.receivedWarehouse).length,
          filterKey: "receivedWarehouse",
          filterValue: "0",
        },
        {
          label: "chưa TT công nợ",
          count: transactions.filter((t) => !t.paidDebt).length,
          filterKey: "paidDebt",
          filterValue: "0",
        },
      ]
    : [
        {
          label: "chưa xuất",
          count: transactions.filter((t) => !t.goodsShipped).length,
          filterKey: "goodsShipped",
          filterValue: "0",
        },
        {
          label: "chưa thanh toán",
          count: transactions.filter((t) => !t.paid).length,
          filterKey: "paid",
          filterValue: "0",
        },
        {
          label: "chưa tất toán",
          count: transactions.filter((t) => !t.settled).length,
          filterKey: "settled",
          filterValue: "0",
        },
      ];
}

export function TransactionList({
  type,
  role,
  transactions,
  suppliers,
  agents,
  brands,
  skus,
}: {
  type: "IMPORT" | "EXPORT";
  role: Role;
  transactions: TransactionListItem[];
  suppliers?: Partner[];
  agents?: Partner[];
  brands: Brand[];
  skus: SkuOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isAdmin = role === "ADMIN";
  const [isPending, startTransition] = useTransition();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Tick hiện ra ngay, không chờ server trả lời; xong transition thì danh
  // sách đã được làm mới nên bỏ lớp tạm này đi.
  const [optimistic, applyOptimistic] = useOptimistic(
    transactions,
    (
      rows,
      change:
        | { kind: "flag"; ids: string[]; key: FlagKey; value: boolean }
        | { kind: "item"; itemIds: string[]; key: ItemFlagKey; value: boolean }
    ) =>
      change.kind === "flag"
        ? rows.map((t) => (change.ids.includes(t.id) ? { ...t, [change.key]: change.value } : t))
        : rows.map((t) => ({
            ...t,
            items: t.items.map((it) =>
              change.itemIds.includes(it.id) ? { ...it, [change.key]: change.value } : it
            ),
          }))
  );
  const rows = optimistic;

  // Lựa chọn gắn với bộ lọc đang xem: đổi bộ lọc là bỏ chọn hết, khỏi lỡ tay
  // đánh dấu cả những phiếu đã khuất khỏi màn hình.
  const filterKey = searchParams.toString();
  const [selection, setSelection] = useState({ filterKey, ids: new Set<string>() });
  const selectedIds = new Set(
    selection.filterKey === filterKey
      ? rows.filter((t) => selection.ids.has(t.id)).map((t) => t.id)
      : []
  );
  const allSelected = rows.length > 0 && selectedIds.size === rows.length;

  function setSelected(ids: Set<string>) {
    setSelection({ filterKey, ids });
  }

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  const activePartnerId = searchParams.get("partnerId");

  // Bấm tên đối tác/đại lý trong bảng để chỉ xem phiếu của họ; bấm lần nữa để bỏ lọc.
  function filterByPartner(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (activePartnerId === id) params.delete("partnerId");
    else params.set("partnerId", id);
    router.push(`${pathname}?${params.toString()}`);
  }
  // Xếp các món theo khu để đi một vòng kho là lấy/cất đủ, khỏi chạy qua lại.
  const [sortByZone, setSortByZone] = useState(false);
  // Derived from the (possibly refreshed) transactions prop so toggling a
  // checkbox in the dialog reflects the latest state without closing it.
  const detail = rows.find((t) => t.id === detailId) ?? null;
  const editing = transactions.find((t) => t.id === editingId) ?? null;

  const detailItems = useMemo(() => {
    if (!detail) return [];
    if (!sortByZone) return detail.items;
    return [...detail.items].sort(
      (a, b) =>
        compareZoneCode(a.sku.zone?.code, b.sku.zone?.code) ||
        a.sku.name.localeCompare(b.sku.name, "vi")
    );
  }, [detail, sortByZone]);

  function toggleFlag(
    itemId: string,
    key: "matchedQuantity" | "matchedDebt",
    currentValue: boolean
  ) {
    startTransition(async () => {
      try {
        await updateItemFlags(itemId, type, { [key]: !currentValue });
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể cập nhật");
      }
    });
  }

  // Đặt một cờ cho một hay nhiều phiếu. Chỉ gửi những phiếu thật sự đổi, để
  // "Hoàn tác" trả đúng những phiếu đó về như cũ.
  function setFlag(ids: string[], key: FlagKey, value: boolean) {
    const changed = rows.filter((t) => ids.includes(t.id) && t[key] !== value).map((t) => t.id);
    if (changed.length === 0) {
      const flag = FLAGS[type].find((f) => f.key === key)!;
      toast(`Các phiếu đã chọn đều ${value ? "đã" : "chưa"} "${flag.label}" rồi`);
      return;
    }
    commitFlag(changed, key, value, true);
  }

  // Không đọc `rows` ở đây: hàm này còn được gọi lại từ nút "Hoàn tác" của
  // toast, lúc đó `rows` trong closure đã cũ.
  function commitFlag(ids: string[], key: FlagKey, value: boolean, undoable: boolean) {
    const flag = FLAGS[type].find((f) => f.key === key)!;
    startTransition(async () => {
      applyOptimistic({ kind: "flag", ids, key, value });
      try {
        await updateTransactionsFlags(ids, type, { [key]: value });
        router.refresh();
        if (!undoable) return;
        const who = ids.length === 1 ? "1 phiếu" : `${ids.length} phiếu`;
        toast.success(`${value ? "Đã đánh dấu" : "Đã bỏ"} "${flag.label}" cho ${who}`, {
          action: { label: "Hoàn tác", onClick: () => commitFlag(ids, key, !value, false) },
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể cập nhật");
      }
    });
  }

  // Khớp SL / khớp CN cho mọi món của các phiếu `ids`. Chỉ gửi những món thật
  // sự đổi, để "Hoàn tác" trả lại đúng tình trạng từng món (vd. 2/5 chứ
  // không phải 0/5).
  function setItemFlag(ids: string[], key: ItemFlagKey, value: boolean) {
    const itemIds = rows
      .filter((t) => ids.includes(t.id))
      .flatMap((t) => t.items.filter((it) => it[key] !== value).map((it) => it.id));
    const label = ITEM_FLAGS.find((f) => f.key === key)!.label;
    if (itemIds.length === 0) {
      toast(`Các món đã ${value ? "" : "bỏ "}"${label}" hết rồi`);
      return;
    }
    commitItemFlag(itemIds, key, value, true);
  }

  function commitItemFlag(itemIds: string[], key: ItemFlagKey, value: boolean, undoable: boolean) {
    const label = ITEM_FLAGS.find((f) => f.key === key)!.label;
    startTransition(async () => {
      applyOptimistic({ kind: "item", itemIds, key, value });
      try {
        await updateItemsFlags(itemIds, type, { [key]: value });
        router.refresh();
        if (!undoable) return;
        toast.success(`${value ? "Đã" : "Đã bỏ"} "${label}" cho ${itemIds.length} món`, {
          action: { label: "Hoàn tác", onClick: () => commitItemFlag(itemIds, key, !value, false) },
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể cập nhật");
      }
    });
  }

  function toggleHeaderFlag(id: string, key: FlagKey, currentValue: boolean) {
    commitFlag([id], key, !currentValue, false);
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      try {
        await deleteTransaction(id);
        toast.success("Đã xoá phiếu");
        setDetailId(null);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể xoá phiếu");
      }
    });
  }

  const editableTransaction: EditableTransaction | undefined = editing
    ? {
        id: editing.id,
        date: editing.date,
        // Lấy thẳng id của đối tác/đại lý — tra theo tên sẽ chọn nhầm khi có
        // hai đối tác trùng tên, và làm mất liên kết nếu tên đã đổi.
        partnerId:
          (type === "IMPORT" ? editing.supplier?.id : editing.agent?.id) ?? "",
        note: editing.note,
        paidDebt: editing.paidDebt,
        receivedWarehouse: editing.receivedWarehouse,
        goodsShipped: editing.goodsShipped,
        paid: editing.paid,
        settled: editing.settled,
        items: editing.items.map((it) => ({
          skuId: it.sku.id,
          skuName: skuDisplayName(it.sku),
          brandId: it.sku.brandId,
          unitsPerCase: it.sku.unitsPerCase,
          unitType: it.unitType as "CASE" | "UNIT",
          quantityInput: it.quantityInput,
          matchedQuantity: it.matchedQuantity,
          matchedDebt: it.matchedDebt,
        })),
      }
    : undefined;

  // Nút của thanh "Đã chọn N phiếu", xếp theo đúng trình tự làm việc: phiếu
  // nhập thì hàng vào kho → khớp số lượng → khớp công nợ → trả tiền.
  const flagAction = (key: FlagKey) => ({
    key,
    label: FLAGS[type].find((f) => f.key === key)!.label,
    allowed: canSetFlag(key, isAdmin),
    run: () => setFlag([...selectedIds], key, true),
  });
  const itemAction = (key: ItemFlagKey) => ({
    key,
    label: ITEM_FLAGS.find((f) => f.key === key)!.label,
    allowed: canSetItemFlag(key, isAdmin),
    run: () => setItemFlag([...selectedIds], key, true),
  });
  const bulkActions = (
    type === "IMPORT"
      ? [
          flagAction("receivedWarehouse"),
          itemAction("matchedQuantity"),
          itemAction("matchedDebt"),
          flagAction("paidDebt"),
        ]
      : [flagAction("goodsShipped"), flagAction("paid"), flagAction("settled")]
  ).filter((a) => a.allowed);

  return (
    <>
      <ListSummary
        total={transactions.length}
        totalLabel="phiếu"
        stats={pendingStats(type, transactions)}
      />
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 p-2">
          <span className="px-1 font-medium">Đã chọn {selectedIds.size} phiếu</span>
          <span className="text-muted-foreground">→ đánh dấu:</span>
          {bulkActions.map((a) => (
            <Button key={a.key} size="sm" variant="outline" onClick={a.run}>
              <Check className="h-4 w-4" /> {a.label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Bỏ chọn
          </Button>
        </div>
      )}
      <div className="-mx-4 px-4 sm:mx-0 sm:px-0">
        <Table
          // Thêm cột chọn phiếu nên trên điện thoại ép đệm ô lại cho vừa màn hình.
          className="sm:min-w-[720px] [&_td]:px-1.5 [&_th]:px-1.5 sm:[&_td]:px-3 sm:[&_th]:px-3"
          containerClassName="max-h-[calc(100vh-22rem)]"
        >
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 pr-0">
                <Checkbox
                  aria-label="Chọn tất cả phiếu đang hiện"
                  checked={allSelected ? true : selectedIds.size > 0 ? "indeterminate" : false}
                  onCheckedChange={() =>
                    setSelected(allSelected ? new Set() : new Set(rows.map((t) => t.id)))
                  }
                />
              </TableHead>
              <TableHead>
                <SortHeader field="date">Ngày</SortHeader>
              </TableHead>
              <TableHead>
                <SortHeader field="partner">
                  {type === "IMPORT" ? "Đối tác" : "Đại lý"}
                </SortHeader>
              </TableHead>
              <TableHead className="hidden sm:table-cell">Số SKU</TableHead>
              {type === "IMPORT" ? (
                <>
                  <TableHead>
                    <span className="sm:hidden">Kho</span>
                    <span className="hidden sm:inline">Nhập kho</span>
                  </TableHead>
                  <TableHead className="hidden sm:table-cell">Khớp SL</TableHead>
                  <TableHead className="hidden sm:table-cell">Khớp công nợ</TableHead>
                  <TableHead>
                    <span className="sm:hidden">CN</span>
                    <span className="hidden sm:inline">Đã TT CN</span>
                  </TableHead>
                </>
              ) : (
                <>
                  <TableHead>
                    <span className="sm:hidden">Xuất</span>
                    <span className="hidden sm:inline">Đã xuất</span>
                  </TableHead>
                  <TableHead>
                    <span className="sm:hidden">TT</span>
                    <span className="hidden sm:inline">Đã TT</span>
                  </TableHead>
                  <TableHead>
                    <span className="sm:hidden">T.toán</span>
                    <span className="hidden sm:inline">Tất toán</span>
                  </TableHead>
                </>
              )}
              {isAdmin && <TableHead className="hidden w-20 sm:table-cell" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => (
              <TableRow
                key={t.id}
                className="cursor-pointer"
                data-state={selectedIds.has(t.id) ? "selected" : undefined}
                onClick={() => setDetailId(t.id)}
              >
                <TableCell className="w-8 pr-0" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    aria-label={`Chọn phiếu ${t.code}`}
                    checked={selectedIds.has(t.id)}
                    onCheckedChange={() => toggleSelected(t.id)}
                  />
                </TableCell>
                <TableCell>
                  <span className="sm:hidden">{formatDateShort(t.date)}</span>
                  <span className="hidden sm:inline">{formatDate(t.date)}</span>
                </TableCell>
                <TableCell>
                  {(() => {
                    const partner = t.supplier ?? t.agent;
                    if (!partner) return null;
                    const active = activePartnerId === partner.id;
                    return (
                      <button
                        type="button"
                        title={active ? "Bỏ lọc" : `Chỉ xem phiếu của ${partner.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          filterByPartner(partner.id);
                        }}
                        className={cn(
                          "block max-w-[6.5rem] cursor-pointer truncate text-left underline-offset-4 hover:underline sm:max-w-none",
                          active && "font-semibold underline"
                        )}
                      >
                        {partner.name}
                      </button>
                    );
                  })()}
                </TableCell>
                <TableCell className="hidden sm:table-cell">{t.items.length}</TableCell>
                {type === "IMPORT" ? (
                  <>
                    <TableCell>
                      <StatusBadge
                        done={t.receivedWarehouse}
                        doneLabel="Đã nhập"
                        onToggle={
                          canSetFlag("receivedWarehouse", isAdmin)
                            ? () => setFlag([t.id], "receivedWarehouse", !t.receivedWarehouse)
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <MatchSummary
                        items={t.items}
                        field="matchedQuantity"
                        onToggle={
                          canSetItemFlag("matchedQuantity", isAdmin)
                            ? () =>
                                setItemFlag(
                                  [t.id],
                                  "matchedQuantity",
                                  !t.items.every((it) => it.matchedQuantity)
                                )
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <MatchSummary
                        items={t.items}
                        field="matchedDebt"
                        onToggle={
                          canSetItemFlag("matchedDebt", isAdmin)
                            ? () =>
                                setItemFlag(
                                  [t.id],
                                  "matchedDebt",
                                  !t.items.every((it) => it.matchedDebt)
                                )
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        done={t.paidDebt}
                        doneLabel="Đã TT"
                        onToggle={
                          canSetFlag("paidDebt", isAdmin)
                            ? () => setFlag([t.id], "paidDebt", !t.paidDebt)
                            : undefined
                        }
                      />
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell>
                      <StatusBadge
                        done={t.goodsShipped}
                        doneLabel="Đã xuất"
                        onToggle={
                          canSetFlag("goodsShipped", isAdmin)
                            ? () => setFlag([t.id], "goodsShipped", !t.goodsShipped)
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        done={t.paid}
                        doneLabel="Đã TT"
                        onToggle={
                          canSetFlag("paid", isAdmin)
                            ? () => setFlag([t.id], "paid", !t.paid)
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        done={t.settled}
                        doneLabel="Tất toán"
                        onToggle={
                          canSetFlag("settled", isAdmin)
                            ? () => setFlag([t.id], "settled", !t.settled)
                            : undefined
                        }
                      />
                    </TableCell>
                  </>
                )}
                {isAdmin && (
                  <TableCell
                    className="hidden gap-1 sm:flex"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditingId(t.id)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <ConfirmDeleteButton
                      disabled={isPending}
                      description={`Phiếu ${t.code} (${partnerName(t)}) sẽ bị xoá vĩnh viễn.`}
                      onConfirm={() => handleDelete(t.id)}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
            {transactions.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={(type === "IMPORT" ? 8 : 7) + (isAdmin ? 1 : 0)}
                  className="text-center text-muted-foreground"
                >
                  Không có phiếu nào
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-h-[90vh] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Chi tiết phiếu {detail?.code}</DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <p className="break-words">
                  <span className="text-muted-foreground">Ngày: </span>
                  {formatDate(detail.date)}
                </p>
                <p className="break-words">
                  <span className="text-muted-foreground">
                    {type === "IMPORT" ? "Đối tác" : "Đại lý"}:{" "}
                  </span>
                  {partnerName(detail)}
                </p>
                <p className="break-words">
                  <span className="text-muted-foreground">Người tạo: </span>
                  {detail.createdBy.name}
                </p>
              </div>

              {type === "IMPORT" ? (
                <div className="flex flex-wrap items-center gap-6">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={detail.receivedWarehouse}
                      disabled={isPending}
                      onCheckedChange={() =>
                        toggleHeaderFlag(
                          detail.id,
                          "receivedWarehouse",
                          detail.receivedWarehouse
                        )
                      }
                    />
                    <span>Nhập kho</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={detail.paidDebt}
                      disabled={isPending || !isAdmin}
                      onCheckedChange={() =>
                        toggleHeaderFlag(detail.id, "paidDebt", detail.paidDebt)
                      }
                    />
                    <span>Đã TT Công nợ</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-6">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={detail.goodsShipped}
                      disabled={isPending}
                      onCheckedChange={() =>
                        toggleHeaderFlag(
                          detail.id,
                          "goodsShipped",
                          detail.goodsShipped
                        )
                      }
                    />
                    <span>Đã xuất hàng</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={detail.paid}
                      disabled={isPending || !isAdmin}
                      onCheckedChange={() =>
                        toggleHeaderFlag(detail.id, "paid", detail.paid)
                      }
                    />
                    <span>Đã thanh toán</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={detail.settled}
                      disabled={isPending || !isAdmin}
                      onCheckedChange={() =>
                        toggleHeaderFlag(detail.id, "settled", detail.settled)
                      }
                    />
                    <span>Tất toán</span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">Sản phẩm ({detail.items.length})</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSortByZone((v) => !v)}
                >
                  {sortByZone ? "Theo thứ tự nhập" : "Xếp theo khu"}
                </Button>
              </div>

              {/* Điện thoại: mỗi sản phẩm một thẻ, khỏi phải kéo ngang. */}
              <div className="flex flex-col gap-2 sm:hidden">
                {detailItems.map((it) => (
                  <div key={it.id} className="flex flex-col gap-2 rounded-lg border p-3">
                    <div>
                      <p className="flex items-center gap-1.5 font-medium">
                        {it.sku.zone && (
                          <span
                            className={cn(
                              "rounded px-1 text-xs",
                              zoneColor(it.sku.zone.color).badge
                            )}
                          >
                            {it.sku.zone.code}
                          </span>
                        )}
                        {skuDisplayName(it.sku)}
                      </p>
                      <p className="text-muted-foreground">{it.sku.brand.name}</p>
                    </div>
                    <p>
                      <span className="font-medium">{it.quantityInput}</span>{" "}
                      {it.unitType === "CASE" ? "Thùng" : "Lẻ"}
                      <span className="text-muted-foreground">
                        {" "}
                        = {it.quantityUnits} sp
                      </span>
                    </p>
                    {type === "IMPORT" && (
                      <div className="flex flex-wrap gap-x-6 gap-y-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`d-qty-${it.id}`}
                            checked={it.matchedQuantity}
                            disabled={isPending}
                            onCheckedChange={() =>
                              toggleFlag(it.id, "matchedQuantity", it.matchedQuantity)
                            }
                          />
                          <label htmlFor={`d-qty-${it.id}`}>Khớp SL</label>
                        </div>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`d-debt-${it.id}`}
                            checked={it.matchedDebt}
                            disabled={isPending || !isAdmin}
                            onCheckedChange={() =>
                              toggleFlag(it.id, "matchedDebt", it.matchedDebt)
                            }
                          />
                          <label htmlFor={`d-debt-${it.id}`}>Khớp CN</label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto sm:block">
                <Table className="min-w-[620px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Khu</TableHead>
                      <TableHead>Sản phẩm</TableHead>
                      <TableHead>Số lượng</TableHead>
                      <TableHead>Đơn vị</TableHead>
                      <TableHead>Quy đổi</TableHead>
                      <TableHead>Brand</TableHead>
                      {type === "IMPORT" && (
                        <>
                          <TableHead className="text-center">Khớp SL</TableHead>
                          <TableHead className="text-center">Khớp CN</TableHead>
                        </>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailItems.map((it) => (
                      <TableRow key={it.id}>
                        <TableCell>
                          {it.sku.zone ? (
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-xs font-medium",
                                zoneColor(it.sku.zone.color).badge
                              )}
                            >
                              {it.sku.zone.code}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>{skuDisplayName(it.sku)}</TableCell>
                        <TableCell className="font-medium">{it.quantityInput}</TableCell>
                        <TableCell>
                          {it.unitType === "CASE" ? "Thùng" : "Lẻ"}
                        </TableCell>
                        <TableCell>{it.quantityUnits} sp</TableCell>
                        <TableCell>{it.sku.brand.name}</TableCell>
                        {type === "IMPORT" && (
                          <>
                            <TableCell className="text-center">
                              <Checkbox
                                checked={it.matchedQuantity}
                                disabled={isPending}
                                onCheckedChange={() =>
                                  toggleFlag(it.id, "matchedQuantity", it.matchedQuantity)
                                }
                              />
                            </TableCell>
                            <TableCell className="text-center">
                              <Checkbox
                                checked={it.matchedDebt}
                                disabled={isPending || !isAdmin}
                                onCheckedChange={() =>
                                  toggleFlag(it.id, "matchedDebt", it.matchedDebt)
                                }
                              />
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {detail.note && (
                <p className="text-muted-foreground">
                  Ghi chú: {detail.note}
                </p>
              )}
              {isAdmin && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="w-fit"
                    onClick={() => {
                      setEditingId(detail.id);
                      setDetailId(null);
                    }}
                  >
                    <Pencil className="h-4 w-4" /> Sửa phiếu
                  </Button>
                  <ConfirmDeleteButton
                    disabled={isPending}
                    label="Xoá phiếu"
                    description={`Phiếu ${detail.code} (${partnerName(detail)}) sẽ bị xoá vĩnh viễn.`}
                    onConfirm={() => {
                      setDetailId(null);
                      handleDelete(detail.id);
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {editableTransaction && (
        <TransactionForm
          type={type}
          role={role}
          suppliers={suppliers}
          agents={agents}
          brands={brands}
          skus={skus}
          editingTransaction={editableTransaction}
          open={!!editing}
          onOpenChange={(o) => !o && setEditingId(null)}
          hideTrigger
        />
      )}
    </>
  );
}
