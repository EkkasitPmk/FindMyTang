import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../../prisma/prisma.service";
import { Prisma, TransactionType } from "@prisma/client";
import type { AnalyticsPeriod } from "../dto/analytics-query.dto";

function getPeriodDateRange(
  period: AnalyticsPeriod,
  year: number,
  month: number,
): { startDate: Date; endDate: Date } {
  if (period === "year") {
    return {
      startDate: new Date(year, 0, 1),
      endDate: new Date(year + 1, 0, 1),
    };
  }
  return {
    startDate: new Date(year, month - 1, 1),
    endDate: new Date(year, month, 1),
  };
}

@Injectable()
export class AnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getTransactionsForMonth(
    userId: string,
    month: number,
    year: number,
    type?: "INCOME" | "EXPENSE" | "TRANSFER" | "ADJUSTMENT",
    period: AnalyticsPeriod = "month",
  ) {
    const { startDate, endDate } = getPeriodDateRange(period, year, month);

    let typeFilter: TransactionType | { in: TransactionType[] } | undefined;
    if (type === "TRANSFER") {
      typeFilter = {
        in: [TransactionType.TRANSFER, TransactionType.ADJUSTMENT],
      };
    } else if (type) {
      typeFilter = type;
    }

    const where = {
      userId,
      date: {
        gte: startDate,
        lt: endDate,
      },
      deletedAt: null,
      ...(typeFilter && { type: typeFilter }),
    };

    return this.prisma.transaction.findMany({
      where,
      include: {
        category: true,
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
  }

  async getTransactionsForYear(userId: string, year: number) {
    const startDate = new Date(year, 0, 1);
    const endDate = new Date(year + 1, 0, 1);

    return this.prisma.transaction.findMany({
      where: {
        userId,
        date: {
          gte: startDate,
          lt: endDate,
        },
        deletedAt: null,
      },
      select: {
        amount: true,
        type: true,
        date: true,
      },
    });
  }

  async getActiveAssets(userId: string) {
    return this.prisma.asset.findMany({
      where: {
        userId,
        deletedAt: null,
        isArchived: false,
      },
      select: {
        id: true,
        name: true,
        type: true,
        balance: true,
      },
    });
  }

  async getTransactionsByCategoryAndMonth(
    userId: string,
    categoryId: string,
    month: number,
    year: number,
    period: AnalyticsPeriod = "month",
  ) {
    const { startDate, endDate } = getPeriodDateRange(period, year, month);

    let categoryFilter: Prisma.TransactionWhereInput = {
      OR: [{ categoryId }, { splits: { some: { categoryId } } }],
    };
    if (categoryId === "uncategorized_adjustment") {
      categoryFilter = { categoryId: null, type: TransactionType.ADJUSTMENT };
    } else if (categoryId === "uncategorized_transfer") {
      categoryFilter = { categoryId: null, type: TransactionType.TRANSFER };
    } else if (categoryId === "uncategorized") {
      categoryFilter = {
        type: { in: [TransactionType.INCOME, TransactionType.EXPENSE] },
        OR: [
          { categoryId: null, splits: { none: {} } },
          { splits: { some: { categoryId: null } } },
        ],
      };
    }

    return this.prisma.transaction.findMany({
      where: {
        userId,
        ...categoryFilter,
        date: {
          gte: startDate,
          lt: endDate,
        },
        deletedAt: null,
      },
      include: {
        asset: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        toAsset: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        splits: {
          orderBy: { displayOrder: "asc" },
        },
      },
      orderBy: {
        date: "desc",
      },
    });
  }

  async getCategory(userId: string, categoryId: string) {
    if (categoryId === "uncategorized_adjustment") {
      return {
        id: "uncategorized_adjustment",
        name: "Adjustment",
        color: "#6B7280",
        icon: null,
        type: "ADJUSTMENT" as const,
      };
    }
    if (categoryId === "uncategorized_transfer") {
      return {
        id: "uncategorized_transfer",
        name: "Transfer",
        color: "#3B82F6",
        icon: null,
        type: "TRANSFER" as const,
      };
    }
    if (categoryId === "uncategorized") {
      return {
        id: "uncategorized",
        name: "Uncategorized",
        color: "#9CA3AF",
        icon: null,
        type: "EXPENSE" as const,
      };
    }

    // Include soft-deleted categories so historical transactions remain drillable without 404.
    return this.prisma.category.findFirst({
      where: {
        id: categoryId,
        userId,
      },
    });
  }
}
