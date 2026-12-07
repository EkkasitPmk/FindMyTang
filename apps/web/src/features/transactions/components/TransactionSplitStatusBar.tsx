"use client";
import { Check } from "lucide-react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { formatAmount } from "@/shared/lib/utils/currency.util";
import type { SplitBalanceSummary } from "../types/transactions.type";

interface TransactionSplitStatusBarProps {
  rowCount: number;
  isManualTotal: boolean;
  balance: SplitBalanceSummary;
  onSyncTotalToSplitSum: () => void;
}

export default function TransactionSplitStatusBar({
  rowCount,
  isManualTotal,
  balance,
  onSyncTotalToSplitSum,
}: Readonly<TransactionSplitStatusBarProps>) {
  const { t, locale } = useTranslation();

  if (!isManualTotal) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary/60 px-3 py-2 text-xs tabular-nums">
        <span className="font-medium text-secondary-text">
          {t("splitAutoSumLabel").replace("{count}", String(rowCount))}
        </span>
        <span className="font-semibold text-primary-text">
          {formatAmount(balance.totalSplitAmount, locale)}
        </span>
      </div>
    );
  }

  let statusBadge = (
    <span className="font-semibold text-expense">
      {t("splitExcessLabel").replace(
        "{amount}",
        formatAmount(balance.excessAmount, locale),
      )}
    </span>
  );
  if (balance.isBalanced) {
    statusBadge = (
      <span className="inline-flex items-center gap-1 font-semibold text-income">
        <Check className="size-3.5" />
        {t("splitBalancedLabel")}
      </span>
    );
  } else if (balance.remainingAmount > 0) {
    statusBadge = (
      <span className="font-semibold text-amber-600 dark:text-amber-400">
        {t("splitRemainingLabel").replace(
          "{amount}",
          formatAmount(balance.remainingAmount, locale),
        )}
      </span>
    );
  }

  const allocatedText = t("splitAllocatedLabel")
    .replace("{allocated}", formatAmount(balance.totalSplitAmount, locale))
    .replace("{total}", formatAmount(balance.targetTotalAmount, locale));

  const showMatchButton = !balance.isBalanced && balance.totalSplitAmount > 0;

  if (!showMatchButton) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-border bg-surface-secondary/60 px-3 py-2 text-xs tabular-nums">
        <span className="font-medium text-secondary-text">{allocatedText}</span>
        {statusBadge}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-surface-secondary/60 px-3 py-2 text-xs tabular-nums">
      <p className="font-medium text-secondary-text">{allocatedText}</p>
      <div className="flex items-center justify-between gap-2">
        {statusBadge}
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={onSyncTotalToSplitSum}
          className="h-7 shrink-0 rounded-lg border-primary/30 bg-surface px-2.5 text-[11px] font-medium text-primary hover:bg-primary-light hover:text-primary"
        >
          {t("splitMatchTotal")}
        </Button>
      </div>
    </div>
  );
}
