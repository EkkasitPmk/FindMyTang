import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, TransactionType } from "@prisma/client";
import type { AnalyticsPeriod } from "../dto/analytics-query.dto";
import { AnalyticsRepository } from "../repositories/analytics.repository";

type BreakdownType = "INCOME" | "EXPENSE" | "TRANSFER" | "ADJUSTMENT";

type AnalyticsCategory = {
  id?: string;
  name: string;
  color: string | null;
  icon: string | null;
};

type AnalyticsSplit = {
  categoryId: string | null;
  amount: Prisma.Decimal | number;
  note: string | null;
  category?: AnalyticsCategory | null;
};

type AnalyticsTransactionLike = {
  id: string;
  type: TransactionType;
  amount: Prisma.Decimal | number;
  note?: string | null;
  categoryId: string | null;
  category?: AnalyticsCategory | null;
  splits?: AnalyticsSplit[];
};

type CategoryAllocation = {
  categoryId: string | null;
  category: AnalyticsCategory | null;
  amount: Prisma.Decimal;
  note: string | null;
};

type CategoryBucket = {
  categoryId: string;
  categoryName: string;
  categoryColor: string | null;
  categoryIcon: string | null;
};

function resolveTransactionAllocations(
  tx: AnalyticsTransactionLike,
): CategoryAllocation[] {
  if (tx.splits && tx.splits.length > 0) {
    return tx.splits.map((split) => ({
      categoryId: split.categoryId,
      category: split.category ?? null,
      amount: new Prisma.Decimal(split.amount),
      note: split.note ?? null,
    }));
  }

  return [
    {
      categoryId: tx.categoryId,
      category: tx.category ?? null,
      amount: new Prisma.Decimal(tx.amount),
      note: tx.note ?? null,
    },
  ];
}

function resolveAllocationBucket(
  txType: TransactionType,
  allocation: CategoryAllocation,
): CategoryBucket {
  if (allocation.categoryId) {
    return {
      categoryId: allocation.categoryId,
      categoryName: allocation.category?.name ?? "Uncategorized",
      categoryColor: allocation.category?.color ?? null,
      categoryIcon: allocation.category?.icon ?? null,
    };
  }

  if (txType === TransactionType.ADJUSTMENT) {
    return {
      categoryId: "uncategorized_adjustment",
      categoryName: "Adjustment",
      categoryColor: "#6B7280",
      categoryIcon: null,
    };
  }
  if (txType === TransactionType.TRANSFER) {
    return {
      categoryId: "uncategorized_transfer",
      categoryName: "Transfer",
      categoryColor: "#3B82F6",
      categoryIcon: null,
    };
  }
  return {
    categoryId: "uncategorized",
    categoryName: "Uncategorized",
    categoryColor: "#9CA3AF",
    categoryIcon: null,
  };
}

function matchesDrilldownCategory(
  txType: TransactionType,
  allocCategoryId: string | null,
  targetCategoryId: string,
): boolean {
  if (targetCategoryId === "uncategorized_adjustment") {
    return allocCategoryId === null && txType === TransactionType.ADJUSTMENT;
  }
  if (targetCategoryId === "uncategorized_transfer") {
    return allocCategoryId === null && txType === TransactionType.TRANSFER;
  }
  if (targetCategoryId === "uncategorized") {
    return (
      allocCategoryId === null &&
      txType !== TransactionType.ADJUSTMENT &&
      txType !== TransactionType.TRANSFER
    );
  }
  return allocCategoryId === targetCategoryId;
}

function extractMatchedCategorySummary(
  tx: AnalyticsTransactionLike,
  targetCategoryId: string,
): {
  amount: Prisma.Decimal;
  note: string | null;
  isSplit: boolean;
  totalAmount?: number;
} {
  const isSplit = Boolean(tx.splits && tx.splits.length > 0);
  const matched = resolveTransactionAllocations(tx).filter((allocation) =>
    matchesDrilldownCategory(tx.type, allocation.categoryId, targetCategoryId),
  );
  const amount = matched.reduce(
    (sum, allocation) => sum.plus(allocation.amount),
    new Prisma.Decimal(0),
  );

  const splitNotes = isSplit
    ? matched
        .map((allocation) => allocation.note?.trim())
        .filter((note): note is string => Boolean(note))
    : [];
  const note =
    splitNotes.length > 0 ? splitNotes.join(", ") : (tx.note ?? null);

  return {
    amount,
    note,
    isSplit,
    totalAmount: isSplit ? Number(tx.amount) : undefined,
  };
}

function sumByType(
  transactions: Array<{
    type: TransactionType;
    amount: Prisma.Decimal | number;
  }>,
  type: TransactionType,
): number {
  return transactions
    .filter((t) => t.type === type)
    .reduce(
      (sum, t) => sum.plus(new Prisma.Decimal(t.amount)),
      new Prisma.Decimal(0),
    )
    .toNumber();
}

function matchesBreakdownType(
  txType: TransactionType,
  targetType: BreakdownType,
): boolean {
  if (targetType === "TRANSFER") {
    return (
      txType === TransactionType.TRANSFER ||
      txType === TransactionType.ADJUSTMENT
    );
  }
  return txType === targetType;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly analyticsRepo: AnalyticsRepository) {}

  async getCategoryBreakdown(
    userId: string,
    month: number,
    year: number,
    type: BreakdownType,
    period: AnalyticsPeriod = "month",
  ) {
    // upgrade to SQL GROUP BY if a user exceeds ~50k transactions/year.
    const allTxs = await this.analyticsRepo.getTransactionsForMonth(
      userId,
      month,
      year,
      undefined,
      period,
    );

    let total = new Prisma.Decimal(0);
    const categoryMap = new Map<
      string,
      CategoryBucket & {
        totalAmount: Prisma.Decimal;
        transactionIds: Set<string>;
      }
    >();

    for (const t of allTxs) {
      if (!matchesBreakdownType(t.type, type)) continue;
      for (const allocation of resolveTransactionAllocations(t)) {
        total = total.plus(allocation.amount);
        const bucket = resolveAllocationBucket(t.type, allocation);

        let entry = categoryMap.get(bucket.categoryId);
        if (!entry) {
          entry = {
            ...bucket,
            totalAmount: new Prisma.Decimal(0),
            transactionIds: new Set<string>(),
          };
          categoryMap.set(bucket.categoryId, entry);
        }
        entry.totalAmount = entry.totalAmount.plus(allocation.amount);
        entry.transactionIds.add(t.id);
      }
    }

    const totalNumber = total.toNumber();
    const breakdown = Array.from(categoryMap.values())
      .map((cat) => {
        const totalAmount = cat.totalAmount.toNumber();
        return {
          categoryId: cat.categoryId,
          categoryName: cat.categoryName,
          categoryColor: cat.categoryColor,
          categoryIcon: cat.categoryIcon,
          totalAmount,
          transactionCount: cat.transactionIds.size,
          percentage: totalNumber > 0 ? (totalAmount / totalNumber) * 100 : 0,
        };
      })
      .sort((a, b) => b.totalAmount - a.totalAmount);

    const income = sumByType(allTxs, TransactionType.INCOME);
    const expense = sumByType(allTxs, TransactionType.EXPENSE);
    const transfer = sumByType(allTxs, TransactionType.TRANSFER);
    const adjust = sumByType(allTxs, TransactionType.ADJUSTMENT);

    return {
      summary: {
        income,
        expense,
        transfer,
        adjust,
        net: new Prisma.Decimal(income).minus(expense).toNumber(),
      },
      breakdown,
    };
  }

  async getMonthlyTrends(userId: string, year: number) {
    const transactions = await this.analyticsRepo.getTransactionsForYear(
      userId,
      year,
    );

    const months = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      income: 0,
      expense: 0,
      transfer: 0,
      adjust: 0,
      net: 0,
    }));

    for (const t of transactions) {
      const monthIndex = t.date.getMonth();
      const amount = Number(t.amount);
      if (t.type === "INCOME") {
        months[monthIndex].income += amount;
      } else if (t.type === "EXPENSE") {
        months[monthIndex].expense += amount;
      } else if (t.type === "TRANSFER") {
        months[monthIndex].transfer += amount;
      } else if (t.type === "ADJUSTMENT") {
        months[monthIndex].adjust += amount;
      }
      months[monthIndex].net =
        months[monthIndex].income - months[monthIndex].expense;
    }

    return {
      year,
      months,
    };
  }

  async getAssetDistribution(userId: string) {
    const assets = await this.analyticsRepo.getActiveAssets(userId);

    let totalAssets = 0;
    const typeMap = new Map<
      string,
      {
        assetType: string;
        totalBalance: number;
        assets: Array<{ id: string; name: string; balance: number }>;
      }
    >();

    for (const a of assets) {
      const balance = Number(a.balance);
      if (balance <= 0) continue;

      totalAssets += balance;

      if (!typeMap.has(a.type)) {
        typeMap.set(a.type, {
          assetType: a.type,
          totalBalance: 0,
          assets: [],
        });
      }

      const group = typeMap.get(a.type)!;
      group.totalBalance += balance;
      group.assets.push({
        id: a.id,
        name: a.name,
        balance,
      });
    }

    const distribution = Array.from(typeMap.values())
      .map((group) => ({
        ...group,
        percentage:
          totalAssets > 0 ? (group.totalBalance / totalAssets) * 100 : 0,
      }))
      .sort((a, b) => b.totalBalance - a.totalBalance);

    return {
      totalAssets,
      distribution,
    };
  }

  async getCategoryTransactions(
    userId: string,
    categoryId: string,
    month: number,
    year: number,
    period: AnalyticsPeriod = "month",
  ) {
    const currentPeriodTxs =
      await this.analyticsRepo.getTransactionsByCategoryAndMonth(
        userId,
        categoryId,
        month,
        year,
        period,
      );
    const categoryInfo = await this.analyticsRepo.getCategory(
      userId,
      categoryId,
    );

    if (!categoryInfo) throw new NotFoundException("Category not found");

    let prevMonth = month - 1;
    let prevYear = year;
    if (period === "year") {
      prevMonth = 1;
      prevYear = year - 1;
    } else if (prevMonth === 0) {
      prevMonth = 12;
      prevYear--;
    }

    const prevPeriodTxs =
      await this.analyticsRepo.getTransactionsByCategoryAndMonth(
        userId,
        categoryId,
        prevMonth,
        prevYear,
        period,
      );

    const currentPeriodEntries = currentPeriodTxs.map((tx) => ({
      tx,
      matched: extractMatchedCategorySummary(tx, categoryId),
    }));
    const currentPeriodTotal = currentPeriodEntries
      .reduce(
        (sum, entry) => sum.plus(entry.matched.amount),
        new Prisma.Decimal(0),
      )
      .toNumber();
    const prevPeriodTotal = prevPeriodTxs
      .reduce(
        (sum, tx) =>
          sum.plus(extractMatchedCategorySummary(tx, categoryId).amount),
        new Prisma.Decimal(0),
      )
      .toNumber();

    let percentageChange = 0;
    if (prevPeriodTotal > 0) {
      percentageChange =
        ((currentPeriodTotal - prevPeriodTotal) / prevPeriodTotal) * 100;
    } else if (currentPeriodTotal > 0) {
      percentageChange = 100;
    }

    const allCurrentPeriodTxs =
      await this.analyticsRepo.getTransactionsForMonth(
        userId,
        month,
        year,
        categoryInfo.type,
        period,
      );
    const totalAllCurrentPeriod = allCurrentPeriodTxs
      .reduce(
        (sum, t) => sum.plus(new Prisma.Decimal(t.amount)),
        new Prisma.Decimal(0),
      )
      .toNumber();

    const percentageOfTotal =
      totalAllCurrentPeriod > 0
        ? (currentPeriodTotal / totalAllCurrentPeriod) * 100
        : 0;

    return {
      category: {
        id: categoryInfo.id,
        name: categoryInfo.name,
        color: categoryInfo.color,
        icon: categoryInfo.icon,
      },
      // monthly (MoM) and yearly (YoY) periods to keep the API response schema backward compatible.
      summary: {
        currentMonth: currentPeriodTotal,
        previousMonth: prevPeriodTotal,
        percentageChange,
        percentageOfTotal,
      },
      transactions: currentPeriodEntries.map(({ tx, matched }) => ({
        id: tx.id,
        type: tx.type,
        amount: matched.amount.toNumber(),
        note: matched.note,
        date: tx.date.toISOString(),
        asset: tx.asset,
        toAsset: tx.toAsset ?? null,
        ...(matched.isSplit
          ? { isSplit: true, totalAmount: matched.totalAmount }
          : {}),
      })),
    };
  }
}
