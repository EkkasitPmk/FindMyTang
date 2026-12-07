"use client";
import React, { useCallback, type ChangeEvent } from "react";
import { ChevronDown, Tag, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/animate-ui/primitives/radix/collapsible";
import { Input } from "@/shared/components/customs/Input";
import { getCategoryIcon } from "@/shared/lib/configs/category-icons.config";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import type { Category } from "@/shared/lib/types/category.type";
import { cn } from "@/shared/lib/utils/core.util";
import {
  getFormattedAmount,
  parseAmountDigits,
} from "@/shared/lib/utils/currency.util";
import { useCurrencyInput } from "../hooks/useCurrencyInput.hook";
import type { SplitDraftItem } from "../types/transactions.type";
import TransactionCategoryList from "./TransactionCategoryList";

interface TransactionSplitRowCardProps {
  row: SplitDraftItem;
  category: Category | undefined;
  categories: Category[];
  isLoadingCategoryList: boolean;
  isPickerOpen: boolean;
  showFillRemaining: boolean;
  onTogglePicker: (rowId: string | null) => void;
  onUpdateRow: (
    rowId: string,
    patch: Partial<Omit<SplitDraftItem, "id">>,
  ) => void;
  onRemoveRow: (rowId: string) => void;
  onFillRemaining: (rowId: string) => void;
  onEditCategory?: () => void;
}

export default function TransactionSplitRowCard({
  row,
  category,
  categories,
  isLoadingCategoryList,
  isPickerOpen,
  showFillRemaining,
  onTogglePicker,
  onUpdateRow,
  onRemoveRow,
  onFillRemaining,
  onEditCategory,
}: Readonly<TransactionSplitRowCardProps>) {
  const { t } = useTranslation();
  const categoryIcon = category ? getCategoryIcon(category.icon) : Tag;
  const { displayAmount } = getFormattedAmount(row.amountDigits);

  const handleAmountChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      onUpdateRow(row.id, {
        amountDigits: parseAmountDigits(event.target.value),
      });
    },
    [onUpdateRow, row.id],
  );

  const { inputRef, handleChange: handleCurrencyInput } = useCurrencyInput(
    displayAmount,
    handleAmountChange,
  );

  return (
    <Collapsible
      open={isPickerOpen}
      onOpenChange={(open) => onTogglePicker(open ? row.id : null)}
      className="space-y-2 rounded-xl border border-border bg-surface p-2.5"
    >
      <div className="flex items-center gap-2">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="outline"
            hoverScale={1}
            tapScale={0.99}
            className={cn(
              "h-auto min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 py-1.5 text-left font-normal",
              isPickerOpen
                ? "border-primary bg-primary-light/30"
                : "border-border bg-surface-secondary/40 hover:bg-surface-secondary/70",
            )}
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
              style={{
                color: category?.color || "var(--color-secondary-text)",
                backgroundColor: category?.color
                  ? `${category.color}26`
                  : "var(--color-surface-secondary)",
              }}
            >
              {React.createElement(categoryIcon, { className: "size-3.5" })}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-xs font-medium",
                category ? "text-primary-text" : "text-secondary-text",
              )}
            >
              {category?.name ?? t("splitSelectCategory")}
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-secondary-text transition-transform",
                isPickerOpen && "rotate-180",
              )}
            />
          </Button>
        </CollapsibleTrigger>

        <div className="relative w-28 shrink-0 sm:w-32">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-secondary-text">
            ฿
          </span>
          <Input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            placeholder="0.00"
            value={displayAmount}
            aria-label={t("amountStr")}
            onChange={handleCurrencyInput}
            className="h-8 border-border bg-surface-secondary/50 py-1.5 pl-6 pr-2 text-right text-sm font-semibold tabular-nums"
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("delete")}
          onClick={() => onRemoveRow(row.id)}
          className="text-expense/75 active:bg-expense/15 active:text-expense lg:text-secondary-text lg:hover:bg-expense/10 lg:hover:text-expense"
        >
          <Trash2 className="size-3.75" />
        </Button>
      </div>

      <CollapsibleContent>
        <div className="border-t border-border/60 pt-2">
          <TransactionCategoryList
            categories={categories}
            activeCategoryId={row.categoryId || null}
            onSelectCategory={(categoryId) => {
              onUpdateRow(row.id, { categoryId });
              onTogglePicker(null);
            }}
            onEditClick={onEditCategory}
            isLoadingCategoryList={isLoadingCategoryList}
            containerClassName="px-0"
            hideLabel
          />
        </div>
      </CollapsibleContent>

      <div className="flex items-center gap-2">
        <Input
          type="text"
          maxLength={255}
          value={row.note}
          placeholder={t("splitItemNotePlaceholder")}
          onChange={(e) => onUpdateRow(row.id, { note: e.target.value })}
          className="h-7 flex-1 border-border/70 bg-surface-secondary/30 px-2.5 py-1 text-xs placeholder:text-secondary-text/70"
        />
        {showFillRemaining && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onFillRemaining(row.id)}
            className="h-7 rounded-lg border-primary/30 bg-primary-light px-2 text-[11px] font-medium text-primary hover:bg-primary/15 hover:text-primary"
          >
            {t("splitFillRemaining")}
          </Button>
        )}
      </div>
    </Collapsible>
  );
}
