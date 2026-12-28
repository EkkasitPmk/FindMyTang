import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { Prisma, TransactionType } from "@prisma/client";
import type { Request } from "express";
import { AnalyticsController } from "../controllers/analytics.controller";
import {
  CategoryBreakdownQueryDto,
  CategoryTransactionsQueryDto,
} from "../dto/analytics-query.dto";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsRepository } from "../repositories/analytics.repository";
import { PrismaService } from "../../../prisma/prisma.service";

describe("AnalyticsService & AnalyticsRepository", () => {
  describe("AnalyticsRepository.getTransactionsForYear", () => {
    it("queries transactions for the entire year without restricting transaction types", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsForYear("user-1", 2026);

      expect(findMany).toHaveBeenCalledWith({
        where: {
          userId: "user-1",
          date: {
            gte: new Date(2026, 0, 1),
            lt: new Date(2027, 0, 1),
          },
          deletedAt: null,
        },
        select: {
          amount: true,
          type: true,
          date: true,
        },
      });
    });
  });

  describe("AnalyticsService.getMonthlyTrends", () => {
    it("accumulates income, expense, transfer, and adjustment properly", async () => {
      const mockRepo = {
        getTransactionsForYear: jest.fn().mockResolvedValue([
          { date: new Date(2026, 2, 15), amount: 1000, type: "INCOME" },
          { date: new Date(2026, 2, 16), amount: 300, type: "EXPENSE" },
          { date: new Date(2026, 2, 17), amount: 500, type: "TRANSFER" },
          { date: new Date(2026, 2, 18), amount: 50, type: "ADJUSTMENT" },
        ]),
      };

      const service = new AnalyticsService(
        mockRepo as unknown as AnalyticsRepository,
      );
      const result = await service.getMonthlyTrends("user-1", 2026);

      expect(result.year).toBe(2026);
      expect(result.months[2]).toEqual({
        month: 3,
        income: 1000,
        expense: 300,
        transfer: 500,
        adjust: 50,
        net: 700,
      });
    });
  });

  describe("AnalyticsRepository split queries", () => {
    it("includes ordered splits with categories on getTransactionsForMonth", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsForMonth("user-1", 12, 2026, "EXPENSE");

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: {
            category: true,
            splits: {
              include: { category: true },
              orderBy: { displayOrder: "asc" },
            },
          },
        }),
      );
    });

    it("queries both parent categoryId and splits.some on getTransactionsByCategoryAndMonth", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsByCategoryAndMonth(
        "user-1",
        "cat-food",
        12,
        2026,
      );

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: "user-1",
            OR: [
              { categoryId: "cat-food" },
              { splits: { some: { categoryId: "cat-food" } } },
            ],
          }),
          include: expect.objectContaining({
            splits: { orderBy: { displayOrder: "asc" } },
          }),
        }),
      );
    });

    it("excludes fully-categorized split transactions from uncategorized drilldown", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsByCategoryAndMonth(
        "user-1",
        "uncategorized",
        12,
        2026,
      );

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            type: { in: [TransactionType.INCOME, TransactionType.EXPENSE] },
            OR: [
              { categoryId: null, splits: { none: {} } },
              { splits: { some: { categoryId: null } } },
            ],
          }),
        }),
      );
    });
  });

  describe("AnalyticsService split breakdown and drilldown", () => {
    const foodCat = {
      id: "cat-food",
      name: "Food",
      color: "#FF5733",
      icon: "utensils",
      type: "EXPENSE" as const,
    };
    const homeCat = {
      id: "cat-home",
      name: "Household",
      color: "#3B82F6",
      icon: "home",
      type: "EXPENSE" as const,
    };

    it("aggregates split allocations accurately without double-counting duplicate categories", async () => {
      const monthTxs = [
        {
          id: "tx-split-1",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(850),
          categoryId: null,
          category: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(300),
              note: "Bento",
              category: foodCat,
            },
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(200),
              note: "Coffee",
              category: foodCat,
            },
            {
              categoryId: "cat-home",
              amount: new Prisma.Decimal(350),
              note: "Tissue",
              category: homeCat,
            },
          ],
        },
        {
          id: "tx-single-1",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(150),
          categoryId: "cat-food",
          category: foodCat,
          splits: [],
        },
      ];
      const mockRepo = {
        getTransactionsForMonth: jest.fn().mockResolvedValue(monthTxs),
      };

      const service = new AnalyticsService(
        mockRepo as unknown as AnalyticsRepository,
      );
      const result = await service.getCategoryBreakdown(
        "user-1",
        12,
        2026,
        "EXPENSE",
      );

      expect(result.summary.expense).toBe(1000);
      expect(result.breakdown).toEqual([
        {
          categoryId: "cat-food",
          categoryName: "Food",
          categoryColor: "#FF5733",
          categoryIcon: "utensils",
          totalAmount: 650,
          transactionCount: 2,
          percentage: 65,
        },
        {
          categoryId: "cat-home",
          categoryName: "Household",
          categoryColor: "#3B82F6",
          categoryIcon: "home",
          totalAmount: 350,
          transactionCount: 1,
          percentage: 35,
        },
      ]);
    });

    it("routes hard-deleted split categories into uncategorized only for the affected split", async () => {
      const monthTxs = [
        {
          id: "tx-partial-uncat",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(500),
          categoryId: null,
          category: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(300),
              note: "Lunch",
              category: foodCat,
            },
            {
              categoryId: null,
              amount: new Prisma.Decimal(200),
              note: "Deleted cat item",
              category: null,
            },
          ],
        },
      ];
      const mockRepo = {
        getTransactionsForMonth: jest.fn().mockResolvedValue(monthTxs),
      };

      const service = new AnalyticsService(
        mockRepo as unknown as AnalyticsRepository,
      );
      const result = await service.getCategoryBreakdown(
        "user-1",
        12,
        2026,
        "EXPENSE",
      );

      expect(result.breakdown).toEqual([
        expect.objectContaining({
          categoryId: "cat-food",
          totalAmount: 300,
          transactionCount: 1,
        }),
        expect.objectContaining({
          categoryId: "uncategorized",
          categoryName: "Uncategorized",
          totalAmount: 200,
          transactionCount: 1,
        }),
      ]);
    });

    it("merges duplicate-category splits per receipt in drilldown and computes previous-month change from split portions", async () => {
      const currentMonthTxs = [
        {
          id: "tx-split-1",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(850),
          note: "Tops Market",
          date: new Date("2026-12-07T10:00:00.000Z"),
          categoryId: null,
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(300),
              note: "Bento",
            },
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(200),
              note: "Coffee",
            },
            {
              categoryId: "cat-home",
              amount: new Prisma.Decimal(350),
              note: "Tissue",
            },
          ],
        },
        {
          id: "tx-split-fallback-note",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(400),
          note: "7-Eleven",
          date: new Date("2026-12-06T09:00:00.000Z"),
          categoryId: null,
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(100),
              note: null,
            },
            {
              categoryId: "cat-home",
              amount: new Prisma.Decimal(300),
              note: "Soap",
            },
          ],
        },
      ];
      const prevMonthTxs = [
        {
          id: "tx-prev-split",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(1000),
          note: "Prev receipt",
          date: new Date("2026-11-10T09:00:00.000Z"),
          categoryId: null,
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(400),
              note: "Dinner",
            },
            {
              categoryId: "cat-home",
              amount: new Prisma.Decimal(600),
              note: "Detergent",
            },
          ],
        },
      ];
      const mockRepo = {
        getTransactionsByCategoryAndMonth: jest
          .fn()
          .mockResolvedValueOnce(currentMonthTxs)
          .mockResolvedValueOnce(prevMonthTxs),
        getCategory: jest.fn().mockResolvedValue(foodCat),
        getTransactionsForMonth: jest.fn().mockResolvedValue([
          { amount: new Prisma.Decimal(850), type: TransactionType.EXPENSE },
          { amount: new Prisma.Decimal(400), type: TransactionType.EXPENSE },
        ]),
      };

      const service = new AnalyticsService(
        mockRepo as unknown as AnalyticsRepository,
      );
      const result = await service.getCategoryTransactions(
        "user-1",
        "cat-food",
        12,
        2026,
      );

      expect(result.summary).toEqual({
        currentMonth: 600,
        previousMonth: 400,
        percentageChange: 50,
        percentageOfTotal: (600 / 1250) * 100,
      });
      expect(result.transactions).toEqual([
        {
          id: "tx-split-1",
          type: TransactionType.EXPENSE,
          amount: 500,
          note: "Bento, Coffee",
          date: "2026-12-07T10:00:00.000Z",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          isSplit: true,
          totalAmount: 850,
        },
        {
          id: "tx-split-fallback-note",
          type: TransactionType.EXPENSE,
          amount: 100,
          note: "7-Eleven",
          date: "2026-12-06T09:00:00.000Z",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          isSplit: true,
          totalAmount: 400,
        },
      ]);
    });

    it("extracts only uncategorized split amount when drilling down into uncategorized", async () => {
      const mockRepo = {
        getTransactionsByCategoryAndMonth: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: "tx-partial-uncat",
              type: TransactionType.EXPENSE,
              amount: new Prisma.Decimal(500),
              note: "Mixed receipt",
              date: new Date("2026-12-07T10:00:00.000Z"),
              categoryId: null,
              asset: { id: "asset-1", name: "KBank", type: "BANK" },
              toAsset: null,
              splits: [
                {
                  categoryId: "cat-food",
                  amount: new Prisma.Decimal(300),
                  note: "Lunch",
                },
                {
                  categoryId: null,
                  amount: new Prisma.Decimal(200),
                  note: "Orphan item",
                },
              ],
            },
          ])
          .mockResolvedValueOnce([]),
        getCategory: jest.fn().mockResolvedValue({
          id: "uncategorized",
          name: "Uncategorized",
          color: "#9CA3AF",
          icon: null,
          type: "EXPENSE" as const,
        }),
        getTransactionsForMonth: jest
          .fn()
          .mockResolvedValue([
            { amount: new Prisma.Decimal(500), type: TransactionType.EXPENSE },
          ]),
      };

      const service = new AnalyticsService(
        mockRepo as unknown as AnalyticsRepository,
      );
      const result = await service.getCategoryTransactions(
        "user-1",
        "uncategorized",
        12,
        2026,
      );

      expect(result.summary.currentMonth).toBe(200);
      expect(result.transactions).toEqual([
        {
          id: "tx-partial-uncat",
          type: TransactionType.EXPENSE,
          amount: 200,
          note: "Orphan item",
          date: "2026-12-07T10:00:00.000Z",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          isSplit: true,
          totalAmount: 500,
        },
      ]);
    });
  });

  describe("Yearly category breakdown and YoY drilldown (Phase 1)", () => {
    const foodCat = {
      id: "cat-food",
      name: "Food",
      color: "#FF5733",
      icon: "utensils",
      type: "EXPENSE" as const,
    };

    it("queries full-year date range on getTransactionsForMonth when period is year", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsForMonth(
        "user-1",
        6,
        2026,
        undefined,
        "year",
      );

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: "user-1",
            date: {
              gte: new Date(2026, 0, 1),
              lt: new Date(2027, 0, 1),
            },
            deletedAt: null,
          },
        }),
      );
    });

    it("queries full-year date range on getTransactionsByCategoryAndMonth when period is year", async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repository = new AnalyticsRepository({
        transaction: { findMany },
      } as unknown as PrismaService);

      await repository.getTransactionsByCategoryAndMonth(
        "user-1",
        "cat-food",
        1,
        2026,
        "year",
      );

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: "user-1",
            date: {
              gte: new Date(2026, 0, 1),
              lt: new Date(2027, 0, 1),
            },
          }),
        }),
      );
    });

    it("resolves soft-deleted categories in AnalyticsRepository.getCategory so historical drilldown does not 404", async () => {
      const findFirst = jest.fn().mockResolvedValue({
        id: "cat-old",
        name: "Old Category",
        color: "#111111",
        icon: "tag",
        type: "EXPENSE",
        deletedAt: new Date("2026-07-01T00:00:00.000Z"),
      });
      const repository = new AnalyticsRepository({
        category: { findFirst },
      } as unknown as PrismaService);

      const category = await repository.getCategory("user-1", "cat-old");

      expect(findFirst).toHaveBeenCalledWith({
        where: {
          id: "cat-old",
          userId: "user-1",
        },
      });
      expect(category?.id).toBe("cat-old");
    });

    it("computes yearly breakdown and summary in a single query across mixed transaction types", async () => {
      const yearTxs = [
        {
          id: "tx-jan-income",
          type: TransactionType.INCOME,
          amount: new Prisma.Decimal(50000),
          categoryId: "cat-salary",
          category: {
            id: "cat-salary",
            name: "Salary",
            color: "#16A34A",
            icon: "wallet",
          },
          splits: [],
        },
        {
          id: "tx-feb-food",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(600),
          categoryId: "cat-food",
          category: foodCat,
          splits: [],
        },
        {
          id: "tx-nov-split",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(400),
          categoryId: null,
          category: null,
          splits: [
            {
              categoryId: "cat-food",
              amount: new Prisma.Decimal(250),
              note: "Lunch",
              category: foodCat,
            },
            {
              categoryId: "cat-home",
              amount: new Prisma.Decimal(150),
              note: "Soap",
              category: {
                id: "cat-home",
                name: "Home",
                color: "#3B82F6",
                icon: "home",
              },
            },
          ],
        },
        {
          id: "tx-mar-transfer",
          type: TransactionType.TRANSFER,
          amount: new Prisma.Decimal(10000),
          categoryId: null,
          category: null,
          splits: [],
        },
        {
          id: "tx-apr-adjust",
          type: TransactionType.ADJUSTMENT,
          amount: new Prisma.Decimal(200),
          categoryId: null,
          category: null,
          splits: [],
        },
      ];
      const getTransactionsForMonth = jest.fn().mockResolvedValue(yearTxs);
      const service = new AnalyticsService({
        getTransactionsForMonth,
      } as unknown as AnalyticsRepository);

      const expenseResult = await service.getCategoryBreakdown(
        "user-1",
        1,
        2026,
        "EXPENSE",
        "year",
      );

      expect(getTransactionsForMonth).toHaveBeenCalledTimes(1);
      expect(getTransactionsForMonth).toHaveBeenCalledWith(
        "user-1",
        1,
        2026,
        undefined,
        "year",
      );
      expect(expenseResult.summary).toEqual({
        income: 50000,
        expense: 1000,
        transfer: 10000,
        adjust: 200,
        net: 49000,
      });
      expect(expenseResult.breakdown).toEqual([
        {
          categoryId: "cat-food",
          categoryName: "Food",
          categoryColor: "#FF5733",
          categoryIcon: "utensils",
          totalAmount: 850,
          transactionCount: 2,
          percentage: 85,
        },
        {
          categoryId: "cat-home",
          categoryName: "Home",
          categoryColor: "#3B82F6",
          categoryIcon: "home",
          totalAmount: 150,
          transactionCount: 1,
          percentage: 15,
        },
      ]);

      const transferResult = await service.getCategoryBreakdown(
        "user-1",
        1,
        2026,
        "TRANSFER",
        "year",
      );
      expect(transferResult.breakdown).toEqual([
        expect.objectContaining({
          categoryId: "uncategorized_transfer",
          totalAmount: 10000,
          transactionCount: 1,
        }),
        expect.objectContaining({
          categoryId: "uncategorized_adjustment",
          totalAmount: 200,
          transactionCount: 1,
        }),
      ]);
    });

    it("computes full-calendar-year YoY drilldown comparing year against year - 1", async () => {
      const currentYearTxs = [
        {
          id: "tx-2026-12",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(500),
          note: "Dinner",
          date: new Date("2026-12-10T10:00:00.000Z"),
          categoryId: "cat-food",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [],
        },
        {
          id: "tx-2026-02",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(700),
          note: "Groceries",
          date: new Date("2026-02-05T10:00:00.000Z"),
          categoryId: "cat-food",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [],
        },
      ];
      const prevYearTxs = [
        {
          id: "tx-2025-06",
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(1000),
          note: "Prev year food",
          date: new Date("2025-06-12T10:00:00.000Z"),
          categoryId: "cat-food",
          asset: { id: "asset-1", name: "KBank", type: "BANK" },
          toAsset: null,
          splits: [],
        },
      ];
      const getTransactionsByCategoryAndMonth = jest
        .fn()
        .mockResolvedValueOnce(currentYearTxs)
        .mockResolvedValueOnce(prevYearTxs);
      const getTransactionsForMonth = jest
        .fn()
        .mockResolvedValue([
          { amount: new Prisma.Decimal(2400), type: TransactionType.EXPENSE },
        ]);
      const service = new AnalyticsService({
        getTransactionsByCategoryAndMonth,
        getCategory: jest.fn().mockResolvedValue(foodCat),
        getTransactionsForMonth,
      } as unknown as AnalyticsRepository);

      const result = await service.getCategoryTransactions(
        "user-1",
        "cat-food",
        1,
        2026,
        "year",
      );

      expect(getTransactionsByCategoryAndMonth).toHaveBeenNthCalledWith(
        1,
        "user-1",
        "cat-food",
        1,
        2026,
        "year",
      );
      expect(getTransactionsByCategoryAndMonth).toHaveBeenNthCalledWith(
        2,
        "user-1",
        "cat-food",
        1,
        2025,
        "year",
      );
      expect(getTransactionsForMonth).toHaveBeenCalledWith(
        "user-1",
        1,
        2026,
        "EXPENSE",
        "year",
      );
      expect(result.summary).toEqual({
        currentMonth: 1200,
        previousMonth: 1000,
        percentageChange: 20,
        percentageOfTotal: 50,
      });
      expect(result.transactions).toHaveLength(2);
    });

    it("validates query DTOs and controller parameters for period, month, and year", async () => {
      const validBreakdownDto = plainToInstance(CategoryBreakdownQueryDto, {
        period: "year",
        year: "2026",
        type: "EXPENSE",
      });
      expect(await validate(validBreakdownDto)).toHaveLength(0);

      const invalidBreakdownDto = plainToInstance(CategoryBreakdownQueryDto, {
        period: "week",
      });
      expect(await validate(invalidBreakdownDto)).not.toHaveLength(0);

      const validTxDto = plainToInstance(CategoryTransactionsQueryDto, {
        period: "year",
        year: "2025",
      });
      expect(await validate(validTxDto)).toHaveLength(0);

      const invalidTxDto = plainToInstance(CategoryTransactionsQueryDto, {
        period: "quarter",
      });
      expect(await validate(invalidTxDto)).not.toHaveLength(0);

      const mockService = {
        getCategoryBreakdown: jest.fn().mockResolvedValue({
          summary: { income: 0, expense: 0, transfer: 0, adjust: 0, net: 0 },
          breakdown: [],
        }),
        getCategoryTransactions: jest.fn().mockResolvedValue({
          category: foodCat,
          summary: {
            currentMonth: 0,
            previousMonth: 0,
            percentageChange: 0,
            percentageOfTotal: 0,
          },
          transactions: [],
        }),
        getMonthlyTrends: jest
          .fn()
          .mockResolvedValue({ year: 2026, months: [] }),
      };
      const controller = new AnalyticsController(
        mockService as unknown as AnalyticsService,
      );
      const req = { user: { id: "user-1" } } as unknown as Request;

      // Backward-compatible default period ("month")
      await controller.getCategoryBreakdown(req, {
        month: "6",
        year: "2026",
      });
      expect(mockService.getCategoryBreakdown).toHaveBeenCalledWith(
        "user-1",
        6,
        2026,
        "EXPENSE",
        "month",
      );

      // Yearly breakdown without month parameter
      await controller.getCategoryBreakdown(req, {
        period: "year",
        year: "2025",
        type: "INCOME",
      });
      expect(mockService.getCategoryBreakdown).toHaveBeenCalledWith(
        "user-1",
        1,
        2025,
        "INCOME",
        "year",
      );

      // Yearly drilldown without month parameter
      await controller.getCategoryTransactions(req, "cat-food", {
        period: "year",
        year: "2025",
      });
      expect(mockService.getCategoryTransactions).toHaveBeenCalledWith(
        "user-1",
        "cat-food",
        1,
        2025,
        "year",
      );

      // Rejects malformed or out-of-range inputs at boundary
      await expect(
        controller.getCategoryBreakdown(req, { month: "13", year: "2026" }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.getCategoryBreakdown(req, { month: "abc", year: "2026" }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.getCategoryBreakdown(req, { period: "year", year: "1800" }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.getCategoryTransactions(req, "cat-food", {
          period: "year",
          month: "0",
          year: "2026",
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.getMonthlyTrends(req, { year: "not-a-year" }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
