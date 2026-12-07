import React from "react";
import { getCategoryIcon } from "@/shared/lib/configs/category-icons.config";
import { TranslationKey } from "@/shared/lib/configs/translations.config";
import { TransactionSplitResponse } from "@/shared/lib/types/transaction.type";
import { formatAmount } from "@/shared/lib/utils/currency.util";

interface TransactionSplitBreakdownDetailsProps {
  splits: TransactionSplitResponse[];
  locale: string;
  t: (key: TranslationKey) => string;
}

export default function TransactionSplitBreakdownDetails({
  splits,
  locale,
  t,
}: Readonly<TransactionSplitBreakdownDetailsProps>) {
  return (
    <div className="pb-1 space-y-1">
      <p className="text-secondary-text capitalize">{t("splitBreakdown")}:</p>
      <div className="rounded-xl border border-border bg-surface-secondary/40 divide-y divide-border/60">
        {splits.map((split) => {
          const icon = getCategoryIcon(split.category?.icon ?? undefined);
          const color = split.category?.color || "var(--color-secondary-text)";
          return (
            <div
              key={split.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-6 w-6 rounded-md inline-flex items-center justify-center shrink-0"
                  style={{
                    color,
                    backgroundColor: split.category?.color
                      ? `${split.category.color}24`
                      : "var(--color-surface-secondary)",
                  }}
                >
                  {React.createElement(icon, { size: 13 })}
                </span>
                <div className="min-w-0 flex flex-col">
                  <span className="text-xs font-medium text-primary-text truncate">
                    {split.category?.name || t("uncategorized")}
                  </span>
                  {split.note?.trim() && (
                    <span className="text-[11px] text-secondary-text truncate">
                      {split.note}
                    </span>
                  )}
                </div>
              </div>
              <span className="text-xs font-medium tabular-nums text-primary-text shrink-0">
                {formatAmount(split.amount, locale)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
