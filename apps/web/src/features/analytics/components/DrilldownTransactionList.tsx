"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { DrilldownTransaction } from "../schemas/analytics.response.schema";
import { format } from "date-fns";
import { th, enUS } from "date-fns/locale";
import { Asset } from "@/shared/lib/types/asset.type";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { formatCurrency } from "@/shared/lib/utils/currency.util";
import { cn } from "@/shared/lib/utils/core.util";
import {
  getTxAmountDisplay,
  groupTransactionsByDate,
  groupTransactionsByMonth,
} from "../helpers/drilldown.helper";
import { DrilldownTransactionItem } from "./DrilldownTransactionItem";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface DrilldownTransactionListProps {
  transactions: DrilldownTransaction[];
  category: {
    id: string;
    name: string;
    color: string | null;
    icon: string | null;
  };
  assets?: Asset[];
  period?: AnalyticsPeriod;
}

export const DrilldownTransactionList = ({
  transactions,
  category,
  assets,
  period = "month",
}: DrilldownTransactionListProps) => {
  const { t, currentLanguage } = useTranslation();
  const dateLocale = currentLanguage === "th" ? th : enUS;
  const [toggledMonths, setToggledMonths] = useState<Record<string, boolean>>(
    {},
  );

  if (transactions.length === 0) {
    return (
      <div className="text-center text-secondary-text py-10">
        {period === "year"
          ? t("noTransactionsThisYear")
          : t("noTransactionsThisMonth")}
      </div>
    );
  }

  const renderDateGroups = (
    grouped: Record<string, { dateObj: Date; txs: DrilldownTransaction[] }>,
  ) =>
    Object.entries(grouped).map(([dateKey, group]) => (
      <div key={dateKey}>
        <div className="text-sm font-medium text-secondary-text mb-2 ml-2">
          {format(group.dateObj, "MMM d, yyyy", { locale: dateLocale })}
        </div>
        <div className="bg-surface rounded-xl border border-border overflow-hidden divide-y divide-border">
          {group.txs.map((tx) => (
            <DrilldownTransactionItem
              key={tx.id}
              tx={tx}
              category={category}
              assets={assets}
            />
          ))}
        </div>
      </div>
    ));

  if (period === "year") {
    const monthGroups = groupTransactionsByMonth(transactions);
    const defaultOpenKey = monthGroups[0]?.monthKey ?? null;

    const toggleMonth = (monthKey: string) => {
      setToggledMonths((prev) => ({
        ...prev,
        [monthKey]: !(prev[monthKey] ?? monthKey === defaultOpenKey),
      }));
    };

    return (
      <div className="space-y-3">
        {monthGroups.map((monthGroup) => {
          const isOpen =
            toggledMonths[monthGroup.monthKey] ??
            monthGroup.monthKey === defaultOpenKey;
          const firstTxType =
            Object.values(monthGroup.dateGroups)[0]?.txs[0]?.type ?? "EXPENSE";
          const { signPrefix, colorClass } = getTxAmountDisplay(
            firstTxType,
            monthGroup.totalAmount,
          );
          const countLabel =
            monthGroup.transactionCount === 1 ? t("item") : t("items");

          return (
            <div key={monthGroup.monthKey} className="space-y-2">
              <Button
                variant="unstyled"
                type="button"
                hoverScale={1}
                tapScale={0.99}
                aria-expanded={isOpen}
                onClick={() => toggleMonth(monthGroup.monthKey)}
                className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-surface rounded-xl border border-border hover:bg-surface-secondary/50 transition-colors cursor-pointer text-left"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-semibold text-primary-text capitalize">
                    {format(monthGroup.dateObj, "MMMM yyyy", {
                      locale: dateLocale,
                    })}
                  </span>
                  <span className="text-xs text-secondary-text tabular-nums">
                    {monthGroup.transactionCount} {countLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={cn(
                      "text-sm font-semibold tabular-nums",
                      colorClass,
                    )}
                  >
                    {signPrefix}
                    {formatCurrency(Math.abs(monthGroup.totalAmount))}
                  </span>
                  <ChevronDown
                    className={cn(
                      "w-4 h-4 text-secondary-text transition-transform duration-200",
                      isOpen && "-rotate-180",
                    )}
                  />
                </div>
              </Button>

              {isOpen && (
                <div className="space-y-3 pl-1">
                  {renderDateGroups(monthGroup.dateGroups)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {renderDateGroups(groupTransactionsByDate(transactions))}
    </div>
  );
};
