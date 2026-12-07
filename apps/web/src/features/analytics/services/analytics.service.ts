import http from "@/shared/lib/api/http";
import {
  CategoryBreakdownResponse,
  categoryBreakdownResponseSchema,
} from "../schemas/analytics.response.schema";
import { useGuestStore } from "@/shared/lib/storages/guest.storage";
import {
  db,
  type LocalCategory,
  type LocalTransaction,
} from "@/shared/lib/storages/dexie.storage";
import {
  resolveLocalAllocationCategoryKey,
  resolveLocalTransactionAllocations,
  toSatang,
} from "../helpers/transaction-allocation.helper";

type BreakdownType = "INCOME" | "EXPENSE" | "TRANSFER" | "ADJUSTMENT";

const matchesBreakdownType = (
  txType: string,
  targetType: BreakdownType,
): boolean =>
  txType === targetType ||
  (targetType === "TRANSFER" &&
    (txType === "TRANSFER" || txType === "ADJUSTMENT"));

const resolveCategoryDisplay = (
  categoryId: string,
  categoryMap: Map<string, LocalCategory>,
) => {
  const cat = categoryMap.get(categoryId);
  if (cat?.name) {
    return {
      name: cat.name,
      color: cat.color || null,
      icon: cat.icon || null,
    };
  }
  if (categoryId === "uncategorized_adjustment") {
    return { name: "Adjustment", color: "#6B7280", icon: null };
  }
  if (categoryId === "uncategorized_transfer") {
    return { name: "Transfer", color: "#3B82F6", icon: null };
  }
  return { name: "Uncategorized", color: "#9CA3AF", icon: null };
};

const addTransactionAllocations = (
  tx: LocalTransaction,
  categoryTotals: Map<string, { totalSatang: number; txIds: Set<string> }>,
): number => {
  let addedSatang = 0;
  for (const allocation of resolveLocalTransactionAllocations(tx)) {
    const allocSatang = toSatang(allocation.amount);
    addedSatang += allocSatang;
    const catId = resolveLocalAllocationCategoryKey(
      tx.type,
      allocation.categoryId,
    );

    let existing = categoryTotals.get(catId);
    if (!existing) {
      existing = { totalSatang: 0, txIds: new Set<string>() };
      categoryTotals.set(catId, existing);
    }
    existing.totalSatang += allocSatang;
    existing.txIds.add(tx.id);
  }
  return addedSatang;
};

const getGuestCategoryBreakdown = async (
  month: number,
  year: number,
  type: BreakdownType,
): Promise<CategoryBreakdownResponse> => {
  const startOfMonthStr = `${year}-${String(month).padStart(2, "0")}-01`;
  const endOfMonth = new Date(year, month, 0);
  const endOfMonthStr = `${year}-${String(month).padStart(2, "0")}-${String(endOfMonth.getDate()).padStart(2, "0")}T23:59:59`;

  const [transactions, categories] = await Promise.all([
    db.transactions
      .filter(
        (t) =>
          !t.deletedAt && t.date >= startOfMonthStr && t.date <= endOfMonthStr,
      )
      .toArray(),
    db.categories.filter((c) => !c.deletedAt).toArray(),
  ]);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  let incomeSatang = 0;
  let expenseSatang = 0;
  let transferSatang = 0;
  let adjustSatang = 0;
  let totalTypeSatang = 0;
  const categoryTotals = new Map<
    string,
    { totalSatang: number; txIds: Set<string> }
  >();

  for (const t of transactions) {
    const txSatang = toSatang(t.amount);
    if (t.type === "INCOME") incomeSatang += txSatang;
    if (t.type === "EXPENSE") expenseSatang += txSatang;
    if (t.type === "TRANSFER") transferSatang += txSatang;
    if (t.type === "ADJUSTMENT") adjustSatang += txSatang;

    if (matchesBreakdownType(t.type, type)) {
      totalTypeSatang += addTransactionAllocations(t, categoryTotals);
    }
  }

  const totalTypeAmount = totalTypeSatang / 100;
  const breakdown = Array.from(categoryTotals.entries())
    .map(([categoryId, data]) => {
      const display = resolveCategoryDisplay(categoryId, categoryMap);
      const totalAmount = data.totalSatang / 100;
      return {
        categoryId,
        categoryName: display.name,
        categoryColor: display.color,
        categoryIcon: display.icon,
        totalAmount,
        percentage:
          totalTypeAmount > 0 ? (totalAmount / totalTypeAmount) * 100 : 0,
        transactionCount: data.txIds.size,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);

  return categoryBreakdownResponseSchema.parse({
    summary: {
      income: incomeSatang / 100,
      expense: expenseSatang / 100,
      transfer: transferSatang / 100,
      adjust: adjustSatang / 100,
      net: (incomeSatang - expenseSatang) / 100,
    },
    breakdown,
  });
};

export const getCategoryBreakdownApi = async (
  month: number,
  year: number,
  type: BreakdownType = "EXPENSE",
): Promise<CategoryBreakdownResponse> => {
  if (useGuestStore.getState().isGuest) {
    return getGuestCategoryBreakdown(month, year, type);
  }

  const response = await http.get<CategoryBreakdownResponse>(
    "/analytics/categories",
    {
      params: { month, year, type },
    },
  );
  return categoryBreakdownResponseSchema.parse(response.data);
};
