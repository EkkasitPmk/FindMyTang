import { useGuestStore } from "@/shared/lib/storages/guest.storage";
import { db, LocalCategory } from "@/shared/lib/storages/dexie.storage";
import http from "@/shared/lib/api/http";
import {
  DrilldownResponse,
  drilldownResponseSchema,
} from "../schemas/analytics.response.schema";
import {
  extractLocalMatchedCategorySummary,
  getGuestPeriodBounds,
  toSatang,
} from "../helpers/transaction-allocation.helper";
import type {
  AnalyticsPeriod,
  LocalMatchedCategorySummary,
} from "../types/analytics.type";

type DrilldownCategoryInfo =
  | LocalCategory
  | {
      id: string;
      name: string;
      color: string;
      icon: string | null;
      type: string;
    }
  | undefined;

const resolveGuestDrilldownCategory = async (
  categoryId: string,
): Promise<DrilldownCategoryInfo> => {
  if (categoryId === "uncategorized_adjustment") {
    return {
      id: "uncategorized_adjustment",
      name: "Adjustment",
      color: "#6B7280",
      icon: null,
      type: "ADJUSTMENT",
    };
  }
  if (categoryId === "uncategorized_transfer") {
    return {
      id: "uncategorized_transfer",
      name: "Transfer",
      color: "#3B82F6",
      icon: null,
      type: "TRANSFER",
    };
  }
  if (categoryId === "uncategorized") {
    return {
      id: "uncategorized",
      name: "Uncategorized",
      color: "#9CA3AF",
      icon: null,
      type: "EXPENSE",
    };
  }
  return db.categories.get(categoryId);
};

const getGuestDrilldown = async (
  categoryId: string,
  month: number,
  year: number,
  period: AnalyticsPeriod = "month",
): Promise<DrilldownResponse> => {
  const currentRange = getGuestPeriodBounds(period, year, month);
  const prevMonth = period === "year" ? 1 : month === 1 ? 12 : month - 1;
  const prevYear = period === "year" ? year - 1 : month === 1 ? year - 1 : year;
  const prevRange = getGuestPeriodBounds(period, prevYear, prevMonth);

  const [category, allCurrentTxs, allPrevTxs, assets] = await Promise.all([
    resolveGuestDrilldownCategory(categoryId),
    db.transactions
      .filter(
        (t) =>
          !t.deletedAt &&
          t.date >= currentRange.start &&
          t.date < currentRange.endExclusive,
      )
      .toArray(),
    db.transactions
      .filter(
        (t) =>
          !t.deletedAt &&
          t.date >= prevRange.start &&
          t.date < prevRange.endExclusive,
      )
      .toArray(),
    db.assets.toArray(),
  ]);

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const currentEntries = allCurrentTxs
    .map((tx) => ({
      tx,
      matched: extractLocalMatchedCategorySummary(tx, categoryId),
    }))
    .filter(
      (
        entry,
      ): entry is {
        tx: (typeof allCurrentTxs)[number];
        matched: LocalMatchedCategorySummary;
      } => entry.matched !== null,
    );

  const currentTotal =
    currentEntries.reduce(
      (sum, entry) => sum + toSatang(entry.matched.amount),
      0,
    ) / 100;
  const prevTotal =
    allPrevTxs.reduce((sum, t) => {
      const matched = extractLocalMatchedCategorySummary(t, categoryId);
      return matched ? sum + toSatang(matched.amount) : sum;
    }, 0) / 100;

  const type = category?.type || "EXPENSE";
  const totalAllType =
    allCurrentTxs.reduce(
      (sum, t) => (t.type === type ? sum + toSatang(t.amount) : sum),
      0,
    ) / 100;

  let percentageChange = 0;
  if (prevTotal > 0) {
    percentageChange = ((currentTotal - prevTotal) / prevTotal) * 100;
  } else if (currentTotal > 0) {
    percentageChange = 100;
  }

  const formattedTxs = currentEntries
    .map(({ tx: t, matched }) => {
      const asset = assetMap.get(t.assetId);
      const toAsset = t.toAssetId ? assetMap.get(t.toAssetId) : undefined;
      return {
        id: t.id,
        type: t.type,
        amount: matched.amount,
        note: matched.note,
        date: t.date,
        asset: {
          id: t.assetId,
          name: asset?.name || "Unknown",
          type: asset?.type || "OTHER",
        },
        toAsset: toAsset
          ? {
              id: toAsset.id,
              name: toAsset.name,
              type: toAsset.type,
            }
          : null,
        ...(matched.isSplit
          ? { isSplit: true, totalAmount: matched.totalAmount }
          : {}),
      };
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return drilldownResponseSchema.parse({
    category: {
      id: category?.id || categoryId,
      name: category?.name || "Uncategorized",
      color: category?.color || null,
      icon: category?.icon || null,
    },
    summary: {
      currentMonth: currentTotal,
      previousMonth: prevTotal,
      percentageChange,
      percentageOfTotal:
        totalAllType > 0 ? (currentTotal / totalAllType) * 100 : 0,
    },
    transactions: formattedTxs,
  });
};

export const getDrilldownApi = async (
  categoryId: string,
  month: number,
  year: number,
  period: AnalyticsPeriod = "month",
): Promise<DrilldownResponse> => {
  if (useGuestStore.getState().isGuest) {
    return getGuestDrilldown(categoryId, month, year, period);
  }

  const params = period === "year" ? { period, year } : { month, year };
  const response = await http.get<DrilldownResponse>(
    `/analytics/categories/${categoryId}/transactions`,
    { params },
  );
  return drilldownResponseSchema.parse(response.data);
};
