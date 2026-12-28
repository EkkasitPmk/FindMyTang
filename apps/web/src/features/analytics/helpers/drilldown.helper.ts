import { format, type Locale } from "date-fns";
import { DrilldownTransaction } from "../schemas/analytics.response.schema";
import { toSatang } from "./transaction-allocation.helper";
import type { TranslationKey } from "@/shared/lib/configs/translations.config";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface MonthlyDrilldownGroup {
  monthKey: string;
  year: number;
  month: number;
  dateObj: Date;
  totalAmount: number;
  transactionCount: number;
  dateGroups: Record<string, { dateObj: Date; txs: DrilldownTransaction[] }>;
}

export const getTxTime = (dateStr: string): string | null => {
  const txDate = new Date(dateStr);
  const isMidnight =
    dateStr.includes("T00:00:00") ||
    (txDate.getHours() === 0 &&
      txDate.getMinutes() === 0 &&
      txDate.getSeconds() === 0);
  return isMidnight ? null : format(txDate, "HH:mm");
};

export const getTxAmountDisplay = (
  type: string,
  amount: number,
): { signPrefix: string; colorClass: string } => {
  if (type === "TRANSFER") {
    return { signPrefix: "", colorClass: "text-primary-text" };
  }
  const isPositive = type === "INCOME" || (type === "ADJUSTMENT" && amount > 0);
  return {
    signPrefix: isPositive ? "+" : "-",
    colorClass: isPositive ? "text-income" : "text-expense",
  };
};

export const getAssetBadgeStyle = (
  color?: string | null,
): { color: string; backgroundColor: string } => ({
  color: color || "var(--chart-2)",
  backgroundColor: color?.startsWith("#")
    ? `${color}1A`
    : "var(--surface-secondary)",
});

export const groupTransactionsByDate = (
  transactions: DrilldownTransaction[],
): Record<string, { dateObj: Date; txs: DrilldownTransaction[] }> => {
  return transactions.reduce(
    (acc, tx) => {
      const txDate = new Date(tx.date);
      const dateKey = format(txDate, "yyyy-MM-dd");
      if (!acc[dateKey]) {
        acc[dateKey] = {
          dateObj: txDate,
          txs: [],
        };
      }
      acc[dateKey].txs.push(tx);
      return acc;
    },
    {} as Record<string, { dateObj: Date; txs: DrilldownTransaction[] }>,
  );
};

export const groupTransactionsByMonth = (
  transactions: DrilldownTransaction[],
): MonthlyDrilldownGroup[] => {
  const buckets = new Map<
    string,
    {
      year: number;
      month: number;
      dateObj: Date;
      totalSatang: number;
      txs: DrilldownTransaction[];
    }
  >();

  for (const tx of transactions) {
    const txDate = new Date(tx.date);
    const year = txDate.getFullYear();
    const month = txDate.getMonth() + 1;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;

    let bucket = buckets.get(monthKey);
    if (!bucket) {
      bucket = {
        year,
        month,
        dateObj: new Date(year, month - 1, 1),
        totalSatang: 0,
        txs: [],
      };
      buckets.set(monthKey, bucket);
    }
    bucket.totalSatang += toSatang(tx.amount);
    bucket.txs.push(tx);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([monthKey, bucket]) => {
      const sortedTxs = [...bucket.txs].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
      return {
        monthKey,
        year: bucket.year,
        month: bucket.month,
        dateObj: bucket.dateObj,
        totalAmount: bucket.totalSatang / 100,
        transactionCount: sortedTxs.length,
        dateGroups: groupTransactionsByDate(sortedTxs),
      };
    });
};

export const resolveSummaryLabels = (
  period: AnalyticsPeriod,
  month: number | undefined,
  year: number | undefined,
  currentPeriod: { month: number; year: number },
  t: (key: TranslationKey) => string,
  dateLocale: Locale,
) => {
  const targetYear = year ?? currentPeriod.year;

  if (period === "year") {
    const isCurrentYear = !year || year === currentPeriod.year;
    return {
      currentLabel: isCurrentYear
        ? t("totalThisYear")
        : `${t("yearLabel")} ${targetYear}`,
      currentBarLabel: isCurrentYear ? t("thisYear") : String(targetYear),
      prevBarLabel: isCurrentYear ? t("lastYear") : String(targetYear - 1),
      compareLabel: t("fromLastYear"),
    };
  }

  const targetMonth = month ?? 1;
  const isCurrentMonth =
    (!month || month === currentPeriod.month) &&
    (!year || year === currentPeriod.year);
  const currentDate = new Date(targetYear, targetMonth - 1, 1);
  const prevMonthDate = new Date(targetYear, targetMonth - 2, 1);

  return {
    currentLabel: isCurrentMonth
      ? t("totalThisMonth")
      : format(currentDate, "MMMM yyyy", { locale: dateLocale }),
    currentBarLabel: isCurrentMonth
      ? t("thisMonth")
      : format(currentDate, "MMM", { locale: dateLocale }),
    prevBarLabel: isCurrentMonth
      ? t("lastMonth")
      : format(prevMonthDate, "MMM", { locale: dateLocale }),
    compareLabel: t("fromLastMonth"),
  };
};
