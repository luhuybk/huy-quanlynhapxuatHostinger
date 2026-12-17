"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Minus,
  Pencil,
  Check,
  X,
  Copy,
  Eye,
  EyeOff,
  Search,
  ShoppingCart,
  PackageCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import {
  createChinaOrderItem,
  updateChinaOrderItem,
  toggleChinaOrderItem,
  toggleChinaOrderItemArrived,
  deleteChinaOrderItem,
  markChinaOrderItemsOrdered,
} from "@/lib/actions/china-order-items";
import { CopyOrderDialog } from "@/components/copy-order-dialog";
import { buildOrderText } from "@/lib/order-text";

type Role = "ADMIN" | "SHARED" | "STAFF";

type ChinaOrderItemRow = {
  id: string;
  itemName: string;
  quantity: number;
  note: string | null;
  ordered: boolean;
  arrived: boolean;
  createdAt: Date;
  createdBy: { name: string };
};

type Patch = { id: string; ordered?: boolean; arrived?: boolean };

function formatDate(d: Date) {
  const x = new Date(d);
  return `${x.getDate()}/${x.getMonth() + 1}`;
}

function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

// Ô số lượng có nút −/+ to, bấm trên điện thoại dễ hơn gõ bàn phím số.
function QtyStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex h-10 shrink-0 items-center rounded-md border">
      <button
        type="button"
        aria-label="Bớt"
        className="flex h-full w-9 items-center justify-center text-muted-foreground active:bg-muted"
        onClick={() => onChange(Math.max(1, value - 1))}
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        value={value || ""}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-full w-12 bg-transparent text-center tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label="Thêm"
        className="flex h-full w-9 items-center justify-center text-muted-foreground active:bg-muted"
        onClick={() => onChange((value || 0) + 1)}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ChinaOrderList({
  role,
  items,
}: {
  role: Role;
  items: ChinaOrderItemRow[];
}) {
  const router = useRouter();
  const isAdmin = role === "ADMIN";
  const [isPending, startTransition] = useTransition();

  // Bấm Đã đặt / Đã về đổi ngay trên màn hình, không chờ máy chủ (DB ở xa, chậm).
  const [list, applyPatch] = useOptimistic(items, (cur, p: Patch) =>
    cur.map((it) => (it.id === p.id ? { ...it, ...p, id: it.id } : it))
  );

  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState(1);
  const [newNote, setNewNote] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editQty, setEditQty] = useState(1);
  const [editNote, setEditNote] = useState("");

  const [query, setQuery] = useState("");
  const [copyOpen, setCopyOpen] = useState(false);
  // Mục đã về chỉ còn giá trị tra lại, nên ẩn mặc định cho danh sách gọn.
  const [showArrived, setShowArrived] = useState(false);

  const pending = list.filter((it) => !it.ordered && !it.arrived);

  const groups = useMemo(() => {
    const q = fold(query.trim());
    const match = (it: ChinaOrderItemRow) =>
      !q || fold(`${it.itemName} ${it.note ?? ""}`).includes(q);
    const shown = list.filter(match);
    return {
      todo: shown.filter((it) => !it.ordered && !it.arrived),
      waiting: shown.filter((it) => it.ordered && !it.arrived),
      arrived: shown.filter((it) => it.arrived),
    };
  }, [list, query]);
  const arrivedTotal = list.filter((it) => it.arrived).length;

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error("Vui lòng nhập tên hàng");
      return;
    }
    if (!newQty || newQty <= 0) {
      toast.error("Số lượng không hợp lệ");
      return;
    }
    const formData = new FormData();
    formData.set("itemName", newName.trim());
    formData.set("quantity", String(newQty));
    formData.set("note", newNote);

    startTransition(async () => {
      try {
        await createChinaOrderItem(formData);
        toast.success("Đã thêm vào danh sách cần order");
        setNewName("");
        setNewQty(1);
        setNewNote("");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Có lỗi xảy ra");
      }
    });
  }

  function startEdit(item: ChinaOrderItemRow) {
    setEditingId(item.id);
    setEditName(item.itemName);
    setEditQty(item.quantity);
    setEditNote(item.note ?? "");
  }

  function handleSaveEdit(id: string) {
    if (!editName.trim()) {
      toast.error("Vui lòng nhập tên hàng");
      return;
    }
    if (!editQty || editQty <= 0) {
      toast.error("Số lượng không hợp lệ");
      return;
    }
    const formData = new FormData();
    formData.set("itemName", editName.trim());
    formData.set("quantity", String(editQty));
    formData.set("note", editNote);

    startTransition(async () => {
      try {
        await updateChinaOrderItem(id, formData);
        toast.success("Đã cập nhật");
        setEditingId(null);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Có lỗi xảy ra");
      }
    });
  }

  function toggle(it: ChinaOrderItemRow, field: "ordered" | "arrived") {
    const next = !it[field];
    startTransition(async () => {
      applyPatch({ id: it.id, [field]: next });
      try {
        if (field === "ordered") await toggleChinaOrderItem(it.id, next);
        else await toggleChinaOrderItemArrived(it.id, next);
        if (field === "arrived" && next && !showArrived) {
          toast.success(`Đã về: ${it.itemName}`);
        }
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Có lỗi xảy ra");
      }
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      try {
        await deleteChinaOrderItem(id);
        toast.success("Đã xoá");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không thể xoá");
      }
    });
  }

  function renderItem(it: ChinaOrderItemRow) {
    if (editingId === it.id) {
      return (
        <li key={it.id} className="flex flex-col gap-2 p-3">
          <Input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            placeholder="Tên hàng"
            autoFocus
          />
          <div className="flex gap-2">
            <QtyStepper value={editQty} onChange={setEditQty} />
            <Input
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="Ghi chú"
              className="h-10"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditingId(null)}>
              <X className="h-4 w-4" /> Huỷ
            </Button>
            <Button disabled={isPending} onClick={() => handleSaveEdit(it.id)}>
              <Check className="h-4 w-4" /> Lưu
            </Button>
          </div>
        </li>
      );
    }

    return (
      <li
        key={it.id}
        className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p
              className={cn(
                "min-w-0 flex-1 font-medium break-words",
                it.arrived && "text-muted-foreground line-through"
              )}
            >
              {it.itemName}
            </p>
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm tabular-nums">
              SL {it.quantity}
            </span>
          </div>
          {it.note && (
            <p className="mt-0.5 text-sm break-words text-amber-600 dark:text-amber-400">
              {it.note}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="mr-auto truncate text-xs text-muted-foreground sm:mr-2 sm:w-28">
            {formatDate(it.createdAt)} · {it.createdBy.name}
          </span>
          <button
            type="button"
            onClick={() => toggle(it, "ordered")}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-sm font-medium transition-colors",
              it.ordered
                ? "border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-400"
                : "text-muted-foreground active:bg-muted"
            )}
          >
            {it.ordered ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
            Đặt
          </button>
          <button
            type="button"
            onClick={() => toggle(it, "arrived")}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-sm font-medium transition-colors",
              it.arrived
                ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground active:bg-muted"
            )}
          >
            {it.arrived ? <Check className="h-4 w-4" /> : <PackageCheck className="h-4 w-4" />}
            Về
          </button>
          <div className="flex shrink-0 items-center">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sửa"
              onClick={() => startEdit(it)}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            {isAdmin && (
              <ConfirmDeleteButton
                disabled={isPending}
                title="Xoá mục này?"
                description={`"${it.itemName}" sẽ bị xoá khỏi danh sách cần order.`}
                onConfirm={() => handleDelete(it.id)}
              />
            )}
          </div>
        </div>
      </li>
    );
  }

  function renderGroup(
    title: string,
    hint: string,
    rows: ChinaOrderItemRow[],
    dot: string
  ) {
    if (rows.length === 0) return null;
    return (
      <section className="flex flex-col gap-2">
        <h2 className="flex items-baseline gap-2 px-1 text-sm font-semibold">
          <span className={cn("h-2 w-2 shrink-0 self-center rounded-full", dot)} />
          {title}
          <span className="font-normal text-muted-foreground">
            {rows.length} mục · {hint}
          </span>
        </h2>
        <ul className="divide-y rounded-lg border">{rows.map(renderItem)}</ul>
      </section>
    );
  }

  const nothing =
    groups.todo.length + groups.waiting.length + (showArrived ? groups.arrived.length : 0) === 0;

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-2 rounded-lg border p-3 md:flex-row md:items-center"
      >
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Tên hàng cần order..."
          className="h-10 md:flex-[2]"
        />
        <div className="flex gap-2 md:flex-[2]">
          <QtyStepper value={newQty} onChange={setNewQty} />
          <Input
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Ghi chú (không bắt buộc)"
            className="h-10 min-w-0"
          />
        </div>
        <Button type="submit" disabled={isPending} className="h-10">
          <Plus className="h-4 w-4" /> Thêm
        </Button>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm hàng..."
            className="h-10 pl-9"
          />
        </div>
        <Button
          variant="outline"
          className="h-10"
          disabled={pending.length === 0}
          onClick={() => setCopyOpen(true)}
        >
          <Copy className="h-4 w-4" /> Copy hàng chưa đặt ({pending.length})
        </Button>
      </div>

      {renderGroup("Chưa đặt", "cần báo đặt", groups.todo, "bg-destructive")}
      {renderGroup("Đã đặt", "chờ hàng về", groups.waiting, "bg-sky-500")}
      {showArrived && renderGroup("Đã về", "tra lại", groups.arrived, "bg-emerald-500")}

      {nothing && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {query ? "Không tìm thấy hàng nào" : "Không có hàng cần order"}
        </p>
      )}

      {arrivedTotal > 0 && (
        <Button
          variant="ghost"
          className="self-center text-muted-foreground"
          onClick={() => setShowArrived((v) => !v)}
        >
          {showArrived ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showArrived ? "Ẩn" : "Hiện"} {arrivedTotal} mục đã về
        </Button>
      )}

      <CopyOrderDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        title="Copy hàng Trung chưa đặt"
        // Ghi chú bên này thường là ghi chú nội bộ ("đã báo đặt 30/5"), nên
        // mặc định không gửi kèm.
        defaultIncludeNotes={false}
        build={({ includeNotes }) =>
          buildOrderText({
            title: "Đặt hàng",
            items: pending.map((it) => ({ ...it, skuId: null })),
            includeNotes,
          })
        }
        markCount={() => pending.length}
        onMarkOrdered={async () => {
          await markChinaOrderItemsOrdered(pending.map((it) => it.id));
          router.refresh();
        }}
      />
    </div>
  );
}
