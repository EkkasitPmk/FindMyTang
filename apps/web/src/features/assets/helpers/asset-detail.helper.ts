import { TrendingUp, TrendingDown, Minus, LucideIcon } from "lucide-react";
import { MONTHS } from "@/shared/lib/configs/date.config";
import {
  TransactionQuery,
  TransactionResponse,
} from "@/shared/lib/types/transaction.type";
import {
  AssetFilterType,
  AssetMonthlySummary,
  AssetSortType,
} from "../types/assets.type";
export type { AssetMonthlySummary };

export function getTransactionDateRange(
  isSearchMode: boolean,
  effectiveYear: string,
  effectiveMonth: string,
) {
  if (isSearchMode || effectiveYear === "Select") {
    return { from: undefined, to: undefined };
  }

  const year = Number(effectiveYear);
  if (effectiveMonth === "Select") {
    return {
      from: new Date(year, 0, 1).toISOString(),
      to: new Date(year, 11, 31, 23, 59, 59).toISOString(),
    };
  }

  const monthIndex = MONTHS.indexOf(effectiveMonth as (typeof MONTHS)[number]);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return {
    from: new Date(year, monthIndex, 1).toISOString(),
    to: new Date(year, monthIndex, lastDay, 23, 59, 59).toISOString(),
  };
}

export function buildAssetTransactionsQuery(params: {
  assetId?: string;
  isDeleted: boolean;
  sortType: AssetSortType;
  filterType: AssetFilterType;
  isSearchMode: boolean;
  debouncedSearchKeyword: string;
  from?: string;
  to?: string;
}): TransactionQuery | undefined {
  if (!params.assetId) return undefined;

  const isMonthlyFetchAll =
    !params.isSearchMode && Boolean(params.from && params.to);

  return {
    assetId: params.assetId,
    isDeleted: params.isDeleted,
    sortType: params.sortType,
    type:
      isMonthlyFetchAll || params.filterType === "ALL"
        ? undefined
        : params.filterType,
    searchKeyword:
      params.isSearchMode && params.debouncedSearchKeyword
        ? params.debouncedSearchKeyword
        : undefined,
    from: params.from,
    to: params.to,
    ...(isMonthlyFetchAll ? { pagination: "all" as const } : { limit: 100 }),
  };
}

export function shouldShowAssetLoading(
  isAssetsPending: boolean,
  isGuest: boolean,
  hasInitialAssets: boolean,
  includeDeleted: boolean,
  initialIncludeDeleted: boolean | undefined,
) {
  return (
    isAssetsPending &&
    (isGuest || !hasInitialAssets || includeDeleted !== initialIncludeDeleted)
  );
}

export function shouldFetchTransactions(
  isSearchMode: boolean,
  debouncedSearchKeyword: string,
  hasAvailableDates: boolean,
) {
  return (
    (!isSearchMode || Boolean(debouncedSearchKeyword)) && hasAvailableDates
  );
}

export function shouldShowTransactionsLoading(
  isSearchMode: boolean,
  isAvailableDatesPending: boolean,
  isTransactionsFetching: boolean,
  isFetchingNextPage: boolean,
  isTransactionsPending: boolean,
) {
  return (
    (!isSearchMode && isAvailableDatesPending) ||
    (isTransactionsFetching &&
      !isFetchingNextPage &&
      (isTransactionsPending || isSearchMode))
  );
}

export function getEffectiveYear(
  selectedYear: string,
  availableYears: string[],
  currentYearStr: string,
) {
  if (availableYears.length === 0) return currentYearStr;
  return availableYears.includes(selectedYear)
    ? selectedYear
    : availableYears[0] || currentYearStr;
}

export function getAvailableMonths(
  effectiveYear: string,
  availableDatesData: Record<string, string[]> | undefined,
  availableYearsLength: number,
  currentMonthStr: string,
) {
  if (effectiveYear === "Select" || effectiveYear === "All time") {
    return [];
  }
  const monthsForYear = availableDatesData?.[effectiveYear] || [];
  if (monthsForYear.length === 0 && availableYearsLength === 0) {
    return [currentMonthStr];
  }
  return [...monthsForYear].sort(
    (a, b) =>
      MONTHS.indexOf(b as (typeof MONTHS)[number]) -
      MONTHS.indexOf(a as (typeof MONTHS)[number]),
  );
}

export function getEffectiveMonth(
  selectedMonth: string,
  availableMonths: string[],
  currentMonthStr: string,
) {
  if (availableMonths.length === 0) return currentMonthStr;
  return availableMonths.includes(selectedMonth)
    ? selectedMonth
    : availableMonths[0] || currentMonthStr;
}

export function calculateAssetMonthlySummary(
  items: TransactionResponse[],
): AssetMonthlySummary {
  let income = 0;
  let expense = 0;
  let transfer = 0;
  let adjustment = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;
  let adjustmentCount = 0;

  for (const tx of items) {
    switch (tx.type) {
      case "INCOME":
        income += tx.amount;
        incomeCount++;
        break;
      case "EXPENSE":
        expense += tx.amount;
        expenseCount++;
        break;
      case "TRANSFER":
        transfer += tx.amount;
        transferCount++;
        break;
      case "ADJUSTMENT":
        adjustment += tx.amount;
        adjustmentCount++;
        break;
    }
  }

  return {
    income,
    expense,
    transfer,
    adjustment,
    net: income - expense,
    incomeCount,
    expenseCount,
    transferCount,
    adjustmentCount,
  };
}

export function getFilterTransactionCount(
  filterType: AssetFilterType,
  summary?: AssetMonthlySummary,
): number {
  if (!summary) return 0;
  const countMap: Record<string, number | undefined> = {
    INCOME: summary.incomeCount,
    EXPENSE: summary.expenseCount,
    TRANSFER: summary.transferCount,
    ADJUSTMENT: summary.adjustmentCount,
  };
  return (
    countMap[filterType] ??
    summary.incomeCount +
      summary.expenseCount +
      summary.transferCount +
      summary.adjustmentCount
  );
}

export interface NetFlowMeta {
  Icon: LucideIcon;
  colorClass: string;
  formatted: string;
}

export function getNetFlowMeta(netAmount: number, locale: string): NetFlowMeta {
  if (netAmount > 0) {
    return {
      Icon: TrendingUp,
      colorClass: "text-income",
      formatted: `+฿ ${netAmount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    };
  }
  if (netAmount < 0) {
    return {
      Icon: TrendingDown,
      colorClass: "text-expense",
      formatted: `-฿ ${Math.abs(netAmount).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    };
  }
  return {
    Icon: Minus,
    colorClass: "text-secondary-text",
    formatted: `฿ ${(0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  };
}
