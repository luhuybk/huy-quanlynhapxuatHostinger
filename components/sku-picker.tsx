"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { zoneColor } from "@/lib/zone-colors";
import { skuDisplayName } from "@/lib/sku-label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

export type SkuOption = {
  id: string;
  code: string;
  name: string;
  size?: string | null;
  brandId: string;
  brandName: string;
  unitsPerCase: number;
  isQuickCreate: boolean;
  // Khu vực đang chứa — hiện ngay trong danh sách để lúc nhập/xuất biết luôn
  // hàng nằm ở đâu mà không phải mở sơ đồ.
  zoneCode?: string | null;
  zoneColor?: string | null;
};

export function SkuPicker({
  skus,
  value,
  onSelect,
}: {
  skus: SkuOption[];
  value: { skuId: string | null; skuName: string; brandId: string };
  onSelect: (v: {
    skuId: string | null;
    skuName: string;
    brandId: string;
    unitsPerCase: number;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Stable sort: keeps quick-create items first while preserving the
  // catalog's manually configured order (skus arrive pre-sorted by sortOrder).
  const sorted = useMemo(
    () =>
      [...skus].sort((a, b) => {
        if (a.isQuickCreate !== b.isQuickCreate) return a.isQuickCreate ? -1 : 1;
        return 0;
      }),
    [skus]
  );

  const q = query.trim().toLowerCase();
  const exactMatch = skus.some(
    (s) => s.name.toLowerCase() === q || skuDisplayName(s).toLowerCase() === q
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {value.skuName || "Chọn hoặc nhập tên sản phẩm..."}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Tìm hoặc nhập tên sản phẩm mới..."
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>Không tìm thấy sản phẩm</CommandEmpty>
            <CommandGroup>
              {sorted
                .filter((s) =>
                  q
                    ? `${skuDisplayName(s)} ${s.code} ${s.brandName}`
                        .toLowerCase()
                        .includes(q)
                    : true
                )
                .map((s) => (
                  <CommandItem
                    key={s.id}
                    value={s.id}
                    onSelect={() => {
                      onSelect({
                        skuId: s.id,
                        skuName: skuDisplayName(s),
                        brandId: s.brandId,
                        unitsPerCase: s.unitsPerCase,
                      });
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value.skuId === s.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <div className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-1.5">
                        {s.zoneCode && (
                          <span
                            className={cn(
                              "rounded px-1 text-xs font-medium",
                              zoneColor(s.zoneColor ?? "teal").badge
                            )}
                          >
                            {s.zoneCode}
                          </span>
                        )}
                        <span className="truncate">{s.name}</span>
                        {s.size && (
                          <span className="shrink-0 rounded border px-1 text-xs font-medium">
                            {s.size}
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {s.brandName} · {s.code}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              {query.trim() && !exactMatch && (
                <CommandItem
                  value={`__create__${query}`}
                  onSelect={() => {
                    onSelect({
                      skuId: null,
                      skuName: query.trim(),
                      brandId: value.brandId,
                      unitsPerCase: 1,
                    });
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Tạo mới &quot;{query.trim()}&quot;
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
