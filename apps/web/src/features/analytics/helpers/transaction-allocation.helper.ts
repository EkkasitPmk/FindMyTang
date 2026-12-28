import type { LocalTransaction } from "@/shared/lib/storages/dexie.storage";
import type {
  AnalyticsPeriod,
  LocalCategoryAllocation,
  LocalMatchedCategorySummary,
} from "../types/analytics.type";

export const toSatang = (amount: number): number =>
  Math.round(Number(amount) * 100);

export function getGuestPeriodBounds(
  period: AnalyticsPeriod,
  year: number,
  month: number,
): { start: string; endExclusive: string } {
  if (period === "year") {
    return {
      start: `${year}-01-01`,
      endExclusive: `${year + 1}-01-01`,
    };
  }
  const paddedMonth = String(month).padStart(2, "0");
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: `${year}-${paddedMonth}-01`,
    endExclusive: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

export function resolveLocalTransactionAllocations(
  tx: LocalTransaction,
): LocalCategoryAllocation[] {
  if (tx.splits && tx.splits.length > 0) {
    return [...tx.splits]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((split) => ({
        categoryId: split.categoryId ?? null,
        amount: Number(split.amount),
        note: split.note ?? null,
      }));
  }

  return [
    {
      categoryId: tx.categoryId ?? null,
      amount: Number(tx.amount),
      note: tx.note ?? null,
    },
  ];
}

export function resolveLocalAllocationCategoryKey(
  txType: string,
  categoryId: string | null,
): string {
  if (categoryId) return categoryId;
  if (txType === "ADJUSTMENT") return "uncategorized_adjustment";
  if (txType === "TRANSFER") return "uncategorized_transfer";
  return "uncategorized";
}

export function matchesLocalDrilldownCategory(
  txType: string,
  allocCategoryId: string | null,
  targetCategoryId: string,
): boolean {
  if (targetCategoryId === "uncategorized_adjustment") {
    return allocCategoryId === null && txType === "ADJUSTMENT";
  }
  if (targetCategoryId === "uncategorized_transfer") {
    return allocCategoryId === null && txType === "TRANSFER";
  }
  if (targetCategoryId === "uncategorized") {
    return (
      allocCategoryId === null &&
      txType !== "ADJUSTMENT" &&
      txType !== "TRANSFER"
    );
  }
  return allocCategoryId === targetCategoryId;
}

export function extractLocalMatchedCategorySummary(
  tx: LocalTransaction,
  targetCategoryId: string,
): LocalMatchedCategorySummary | null {
  const isSplit = Boolean(tx.splits && tx.splits.length > 0);
  const matched = resolveLocalTransactionAllocations(tx).filter((allocation) =>
    matchesLocalDrilldownCategory(
      tx.type,
      allocation.categoryId,
      targetCategoryId,
    ),
  );

  if (matched.length === 0) return null;

  const amountSatang = matched.reduce(
    (sum, allocation) => sum + toSatang(allocation.amount),
    0,
  );
  const splitNotes = isSplit
    ? matched
        .map((allocation) => allocation.note?.trim())
        .filter((note): note is string => Boolean(note))
    : [];
  const note = splitNotes.length > 0 ? splitNotes.join(", ") : tx.note || null;

  return {
    amount: amountSatang / 100,
    note,
    isSplit,
    totalAmount: isSplit ? Number(tx.amount) : undefined,
  };
}
