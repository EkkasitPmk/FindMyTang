import React from "react";
import { ArrowRightLeft, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { TransactionResponse } from "@/shared/lib/types/transaction.type";
import { getCategoryIcon } from "@/shared/lib/configs/category-icons.config";
import {
  getOrderedSplits,
  getPrimarySplitCategory,
} from "@/shared/lib/helpers/transaction-item.helper";
import CategoryIconBox from "./CategoryIconBox";

interface TransactionIconProps {
  transaction: TransactionResponse;
}

export function TransactionIcon({
  transaction,
}: Readonly<TransactionIconProps>) {
  const orderedSplits = getOrderedSplits(transaction);
  if (orderedSplits.length >= 2) {
    const primaryCategory = getPrimarySplitCategory(transaction);
    const fallbackIcon = getCategoryIcon();

    return (
      <span className="relative inline-flex shrink-0">
        {primaryCategory ? (
          <CategoryIconBox
            iconName={primaryCategory.icon}
            color={primaryCategory.color}
          />
        ) : (
          <span className="bg-surface-secondary rounded-lg p-2 text-secondary-text inline-flex items-center justify-center shrink-0">
            {React.createElement(fallbackIcon, { size: 18 })}
          </span>
        )}
        <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums ring-2 ring-surface">
          {orderedSplits.length}
        </span>
      </span>
    );
  }

  if (transaction.category?.icon) {
    return (
      <CategoryIconBox
        iconName={transaction.category.icon}
        color={transaction.category.color}
      />
    );
  }

  if (transaction.type === "TRANSFER") {
    if (transaction.toAssetId === null) {
      return (
        <span className="bg-expense/15 rounded-lg p-2 text-expense inline-flex items-center justify-center shrink-0">
          <ArrowUpRight size={18} />
        </span>
      );
    }
    return (
      <span className="bg-transfer/15 rounded-lg p-2 text-transfer inline-flex items-center justify-center shrink-0">
        <ArrowRightLeft size={18} />
      </span>
    );
  }

  if (transaction.type === "ADJUSTMENT") {
    return (
      <span className="bg-info/15 rounded-lg p-2 text-info inline-flex items-center justify-center shrink-0">
        <SlidersHorizontal size={18} />
      </span>
    );
  }

  if (transaction.category) {
    return (
      <CategoryIconBox
        iconName={transaction.category.icon}
        color={transaction.category.color}
      />
    );
  }

  const icon = getCategoryIcon();
  return (
    <span className="bg-surface-secondary rounded-lg p-2 text-secondary-text inline-flex items-center justify-center shrink-0">
      {React.createElement(icon, { size: 18 })}
    </span>
  );
}
