import { beforeEach, describe, expect, it, vi } from "vitest";
import http from "@/shared/lib/api/http";
import {
  CategoryType,
  TransactionType,
  type LocalAsset,
  type LocalCategory,
  type LocalTransaction,
} from "@/shared/lib/storages/dexie.storage";
import { AssetType } from "@/shared/lib/types/asset.type";
import { getCategoryBreakdownApi } from "./analytics.service";
import { getDrilldownApi } from "./drilldown.service";

let isGuestMode = true;
let mockTransactions: LocalTransaction[] = [];
let mockCategories: LocalCategory[] = [];
let mockAssets: LocalAsset[] = [];

vi.mock("@/shared/lib/api/http", () => ({
  default: { get: vi.fn() },
}));

vi.mock("@/shared/lib/storages/guest.storage", () => ({
  useGuestStore: {
    getState: () => ({ isGuest: isGuestMode }),
  },
}));

vi.mock("@/shared/lib/storages/dexie.storage", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/shared/lib/storages/dexie.storage")
    >();
  return {
    ...actual,
    db: {
      transactions: {
        filter: vi.fn((predicate: (t: LocalTransaction) => boolean) => ({
          toArray: vi.fn(async () => mockTransactions.filter(predicate)),
        })),
      },
      categories: {
        get: vi.fn(async (id: string) =>
          mockCategories.find((c) => c.id === id),
        ),
        toArray: vi.fn(async () => [...mockCategories]),
        filter: vi.fn((predicate: (c: LocalCategory) => boolean) => ({
          toArray: vi.fn(async () => mockCategories.filter(predicate)),
        })),
      },
      assets: {
        toArray: vi.fn(async () => [...mockAssets]),
      },
    },
  };
});

describe("Guest Analytics & Drilldown with Split Transactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isGuestMode = true;
    mockAssets = [
      {
        id: "asset-1",
        name: "KBank",
        type: AssetType.BANK,
        balance: 5000,
        displayOrder: 0,
        isArchived: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    mockCategories = [
      {
        id: "cat-food",
        name: "Food",
        type: CategoryType.EXPENSE,
        color: "#FF5733",
        icon: "utensils",
        displayOrder: 0,
        isSystem: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "cat-home",
        name: "Household",
        type: CategoryType.EXPENSE,
        color: "#3B82F6",
        icon: "home",
        displayOrder: 1,
        isSystem: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null,
      },
    ];
    mockTransactions = [
      {
        id: "tx-split-dec",
        amount: 850,
        date: "2026-12-07T10:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: null,
        note: "Tops Market",
        splits: [
          {
            id: "s1",
            categoryId: "cat-food",
            amount: 300,
            note: "Bento",
            displayOrder: 0,
          },
          {
            id: "s2",
            categoryId: "cat-food",
            amount: 200,
            note: "Coffee",
            displayOrder: 1,
          },
          {
            id: "s3",
            categoryId: "cat-home",
            amount: 350,
            note: "Tissue",
            displayOrder: 2,
          },
        ],
        createdAt: "2026-12-07T10:00:00.000Z",
        updatedAt: "2026-12-07T10:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-single-dec",
        amount: 150,
        date: "2026-12-06T09:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: "cat-food",
        note: "Noodles",
        createdAt: "2026-12-06T09:00:00.000Z",
        updatedAt: "2026-12-06T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-split-nov",
        amount: 1000,
        date: "2026-11-10T09:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: null,
        note: "Prev Tops",
        splits: [
          {
            id: "s-prev-1",
            categoryId: "cat-food",
            amount: 500,
            note: "Dinner",
            displayOrder: 0,
          },
          {
            id: "s-prev-2",
            categoryId: "cat-home",
            amount: 500,
            note: "Soap",
            displayOrder: 1,
          },
        ],
        createdAt: "2026-11-10T09:00:00.000Z",
        updatedAt: "2026-11-10T09:00:00.000Z",
        deletedAt: null,
      },
    ];
  });

  it("computes guest Category Breakdown with distinct transactionCount and matching totals", async () => {
    const result = await getCategoryBreakdownApi(12, 2026, "EXPENSE");

    expect(result.summary.expense).toBe(1000);
    expect(result.breakdown).toEqual([
      {
        categoryId: "cat-food",
        categoryName: "Food",
        categoryColor: "#FF5733",
        categoryIcon: "utensils",
        totalAmount: 650,
        percentage: 65,
        transactionCount: 2,
      },
      {
        categoryId: "cat-home",
        categoryName: "Household",
        categoryColor: "#3B82F6",
        categoryIcon: "home",
        totalAmount: 350,
        percentage: 35,
        transactionCount: 1,
      },
    ]);
  });

  it("computes guest Drilldown merging duplicate-category splits per receipt with split metadata", async () => {
    const result = await getDrilldownApi("cat-food", 12, 2026);

    expect(result.summary).toEqual({
      currentMonth: 650,
      previousMonth: 500,
      percentageChange: 30,
      percentageOfTotal: 65,
    });
    expect(result.transactions).toEqual([
      {
        id: "tx-split-dec",
        type: "EXPENSE",
        amount: 500,
        note: "Bento, Coffee",
        date: "2026-12-07T10:00:00.000Z",
        asset: { id: "asset-1", name: "KBank", type: "BANK" },
        toAsset: null,
        isSplit: true,
        totalAmount: 850,
      },
      {
        id: "tx-single-dec",
        type: "EXPENSE",
        amount: 150,
        note: "Noodles",
        date: "2026-12-06T09:00:00.000Z",
        asset: { id: "asset-1", name: "KBank", type: "BANK" },
        toAsset: null,
      },
    ]);
  });

  it("excludes fully-categorized split receipts from uncategorized guest drilldown and extracts orphan splits", async () => {
    const uncatBefore = await getDrilldownApi("uncategorized", 12, 2026);
    expect(uncatBefore.transactions).toEqual([]);

    mockTransactions.push({
      id: "tx-partial-uncat",
      amount: 500,
      date: "2026-12-08T10:00:00.000Z",
      type: TransactionType.EXPENSE,
      assetId: "asset-1",
      categoryId: null,
      note: "Mixed",
      splits: [
        {
          id: "s-a",
          categoryId: "cat-food",
          amount: 300,
          note: "Food",
          displayOrder: 0,
        },
        {
          id: "s-b",
          categoryId: null,
          amount: 200,
          note: "Deleted cat item",
          displayOrder: 1,
        },
      ],
      createdAt: "2026-12-08T10:00:00.000Z",
      updatedAt: "2026-12-08T10:00:00.000Z",
      deletedAt: null,
    });

    const uncatAfter = await getDrilldownApi("uncategorized", 12, 2026);
    expect(uncatAfter.summary.currentMonth).toBe(200);
    expect(uncatAfter.transactions).toEqual([
      expect.objectContaining({
        id: "tx-partial-uncat",
        amount: 200,
        note: "Deleted cat item",
        isSplit: true,
        totalAmount: 500,
      }),
    ]);
  });

  it("covers all guest breakdown types, uncategorized buckets, nullable category styles, and zero-total percentage", async () => {
    mockCategories.push({
      id: "cat-no-style",
      name: "Plain",
      type: CategoryType.INCOME,
      color: null,
      icon: null,
      displayOrder: 2,
      isSystem: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      deletedAt: null,
    });
    mockTransactions.push(
      {
        id: "tx-income-dec",
        amount: 2000,
        date: "2026-12-01T09:00:00.000Z",
        type: TransactionType.INCOME,
        assetId: "asset-1",
        categoryId: "cat-no-style",
        note: "Salary",
        createdAt: "2026-12-01T09:00:00.000Z",
        updatedAt: "2026-12-01T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-transfer-dec",
        amount: 300,
        date: "2026-12-02T09:00:00.000Z",
        type: TransactionType.TRANSFER,
        assetId: "asset-1",
        toAssetId: "asset-2",
        categoryId: null,
        note: "Move funds",
        createdAt: "2026-12-02T09:00:00.000Z",
        updatedAt: "2026-12-02T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-adjust-dec",
        amount: 50,
        date: "2026-12-03T09:00:00.000Z",
        type: TransactionType.ADJUSTMENT,
        assetId: "asset-1",
        categoryId: null,
        note: "Reconcile",
        createdAt: "2026-12-03T09:00:00.000Z",
        updatedAt: "2026-12-03T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-uncat-exp",
        amount: 100,
        date: "2026-12-04T09:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: null,
        note: "Unassigned",
        createdAt: "2026-12-04T09:00:00.000Z",
        updatedAt: "2026-12-04T09:00:00.000Z",
        deletedAt: null,
      },
    );

    // Default type = "EXPENSE" with uncategorized bucket
    const expenseRes = await getCategoryBreakdownApi(12, 2026);
    expect(expenseRes.summary).toEqual({
      income: 2000,
      expense: 1100,
      transfer: 300,
      adjust: 50,
      net: 900,
    });
    expect(
      expenseRes.breakdown.find((b) => b.categoryId === "uncategorized"),
    ).toMatchObject({
      categoryName: "Uncategorized",
      categoryColor: "#9CA3AF",
      totalAmount: 100,
    });

    // INCOME with null color/icon
    const incomeRes = await getCategoryBreakdownApi(12, 2026, "INCOME");
    expect(incomeRes.breakdown[0]).toMatchObject({
      categoryId: "cat-no-style",
      categoryColor: null,
      categoryIcon: null,
      totalAmount: 2000,
    });

    // TRANSFER includes both uncategorized_transfer and uncategorized_adjustment
    const transferRes = await getCategoryBreakdownApi(12, 2026, "TRANSFER");
    expect(transferRes.breakdown).toEqual([
      expect.objectContaining({
        categoryId: "uncategorized_transfer",
        categoryName: "Transfer",
        categoryColor: "#3B82F6",
        totalAmount: 300,
      }),
      expect.objectContaining({
        categoryId: "uncategorized_adjustment",
        categoryName: "Adjustment",
        categoryColor: "#6B7280",
        totalAmount: 50,
      }),
    ]);

    // Zero-total adjustment branch (totalTypeAmount === 0)
    mockTransactions = [
      {
        id: "tx-zero-adj",
        amount: 0,
        date: "2026-12-05T09:00:00.000Z",
        type: TransactionType.ADJUSTMENT,
        assetId: "asset-1",
        categoryId: null,
        note: null,
        createdAt: "2026-12-05T09:00:00.000Z",
        updatedAt: "2026-12-05T09:00:00.000Z",
        deletedAt: null,
      },
    ];
    const zeroRes = await getCategoryBreakdownApi(12, 2026, "ADJUSTMENT");
    expect(zeroRes.breakdown[0].percentage).toBe(0);
  });

  it("covers guest drilldown edge cases (January rollover, transfer/adjustment, unknown category & asset)", async () => {
    mockAssets.push({
      id: "asset-2",
      name: "Cash",
      type: AssetType.CASH,
      balance: 200,
      displayOrder: 1,
      isArchived: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    mockTransactions = [
      {
        id: "tx-jan-transfer",
        amount: 250,
        date: "2026-01-10T09:00:00.000Z",
        type: TransactionType.TRANSFER,
        assetId: "missing-asset",
        toAssetId: "asset-2",
        categoryId: null,
        note: "To cash",
        createdAt: "2026-01-10T09:00:00.000Z",
        updatedAt: "2026-01-10T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-jan-adjust",
        amount: 20,
        date: "2026-01-11T09:00:00.000Z",
        type: TransactionType.ADJUSTMENT,
        assetId: "asset-1",
        categoryId: null,
        note: "Fix",
        createdAt: "2026-01-11T09:00:00.000Z",
        updatedAt: "2026-01-11T09:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "tx-dec-prev-unrelated",
        amount: 100,
        date: "2025-12-10T09:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: "cat-food",
        note: "Old food",
        createdAt: "2025-12-10T09:00:00.000Z",
        updatedAt: "2025-12-10T09:00:00.000Z",
        deletedAt: null,
      },
    ];

    const transferDrill = await getDrilldownApi(
      "uncategorized_transfer",
      1,
      2026,
    );
    expect(transferDrill.category.name).toBe("Transfer");
    expect(transferDrill.transactions[0]).toMatchObject({
      asset: { id: "missing-asset", name: "Unknown", type: "OTHER" },
      toAsset: { id: "asset-2", name: "Cash", type: "CASH" },
    });

    const adjustDrill = await getDrilldownApi(
      "uncategorized_adjustment",
      1,
      2026,
    );
    expect(adjustDrill.category.name).toBe("Adjustment");
    expect(adjustDrill.summary.currentMonth).toBe(20);

    const unknownCatDrill = await getDrilldownApi("missing-cat-id", 1, 2026);
    expect(unknownCatDrill.category).toEqual({
      id: "missing-cat-id",
      name: "Uncategorized",
      color: null,
      icon: null,
    });
    expect(unknownCatDrill.summary.percentageOfTotal).toBe(0);
  });

  it("fetches breakdown and drilldown via HTTP when not in guest mode", async () => {
    isGuestMode = false;
    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        summary: { income: 0, expense: 100, transfer: 0, adjust: 0, net: -100 },
        breakdown: [],
      },
    });
    const cloudBreakdown = await getCategoryBreakdownApi(12, 2026, "EXPENSE");
    expect(http.get).toHaveBeenCalledWith("/analytics/categories", {
      params: { month: 12, year: 2026, type: "EXPENSE" },
    });
    expect(cloudBreakdown.summary.expense).toBe(100);

    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        category: {
          id: "cat-food",
          name: "Food",
          color: "#FF5733",
          icon: null,
        },
        summary: {
          currentMonth: 500,
          previousMonth: 0,
          percentageChange: 100,
          percentageOfTotal: 100,
        },
        transactions: [],
      },
    });
    const cloudDrilldown = await getDrilldownApi("cat-food", 12, 2026);
    expect(http.get).toHaveBeenCalledWith(
      "/analytics/categories/cat-food/transactions",
      { params: { month: 12, year: 2026 } },
    );
    expect(cloudDrilldown.summary.currentMonth).toBe(500);
  });

  it("computes guest yearly breakdown across months including Dec 31 ms boundary and soft-deleted categories", async () => {
    mockCategories.push({
      id: "cat-archived-hobby",
      name: "Old Hobby",
      type: CategoryType.EXPENSE,
      color: "#10B981",
      icon: "gamepad",
      displayOrder: 2,
      isSystem: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-06-01T00:00:00.000Z",
      deletedAt: "2026-06-01T00:00:00.000Z",
    });
    mockTransactions.push(
      {
        id: "tx-dec31-ms",
        amount: 200,
        date: "2026-12-31T23:59:59.999Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: "cat-archived-hobby",
        note: "NYE hobby",
        createdAt: "2026-12-31T23:59:59.999Z",
        updatedAt: "2026-12-31T23:59:59.999Z",
        deletedAt: null,
      },
      {
        id: "tx-2025-excluded",
        amount: 999,
        date: "2025-12-31T23:59:59.999Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: "cat-food",
        note: "Last year",
        createdAt: "2025-12-31T23:59:59.999Z",
        updatedAt: "2025-12-31T23:59:59.999Z",
        deletedAt: null,
      },
      {
        id: "tx-2027-excluded",
        amount: 888,
        date: "2027-01-01T00:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "asset-1",
        categoryId: "cat-food",
        note: "Next year",
        createdAt: "2027-01-01T00:00:00.000Z",
        updatedAt: "2027-01-01T00:00:00.000Z",
        deletedAt: null,
      },
    );

    // 2026 has tx-split-dec (850), tx-single-dec (150), tx-split-nov (1000), tx-dec31-ms (200) = 2200
    const yearly = await getCategoryBreakdownApi(1, 2026, "EXPENSE", "year");

    expect(yearly.summary.expense).toBe(2200);
    expect(yearly.breakdown).toEqual([
      expect.objectContaining({
        categoryId: "cat-food",
        totalAmount: 1150,
        transactionCount: 3,
      }),
      expect.objectContaining({
        categoryId: "cat-home",
        totalAmount: 850,
        transactionCount: 2,
      }),
      expect.objectContaining({
        categoryId: "cat-archived-hobby",
        categoryName: "Old Hobby",
        categoryColor: "#10B981",
        totalAmount: 200,
        transactionCount: 1,
      }),
    ]);
  });

  it("computes guest yearly YoY drilldown and 100% change when previous year is zero", async () => {
    mockTransactions.push({
      id: "tx-2025-food",
      amount: 1000,
      date: "2025-05-15T10:00:00.000Z",
      type: TransactionType.EXPENSE,
      assetId: "asset-1",
      categoryId: "cat-food",
      note: "Last year food",
      createdAt: "2025-05-15T10:00:00.000Z",
      updatedAt: "2025-05-15T10:00:00.000Z",
      deletedAt: null,
    });

    // 2026 cat-food = 500 (dec split) + 150 (dec single) + 500 (nov split) = 1150; 2025 = 1000 (+15%)
    const foodYoY = await getDrilldownApi("cat-food", 1, 2026, "year");
    expect(foodYoY.summary).toEqual({
      currentMonth: 1150,
      previousMonth: 1000,
      percentageChange: 15,
      percentageOfTotal: (1150 / 2000) * 100,
    });
    expect(foodYoY.transactions).toHaveLength(3);

    // 2026 cat-home = 850; 2025 cat-home = 0 -> percentageChange === 100 (matches backend)
    const homeYoY = await getDrilldownApi("cat-home", 1, 2026, "year");
    expect(homeYoY.summary.previousMonth).toBe(0);
    expect(homeYoY.summary.percentageChange).toBe(100);
  });

  it("fetches cloud yearly breakdown and yearly drilldown with period=year params", async () => {
    isGuestMode = false;
    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        summary: {
          income: 0,
          expense: 2000,
          transfer: 0,
          adjust: 0,
          net: -2000,
        },
        breakdown: [],
      },
    });
    const yearlyBreakdown = await getCategoryBreakdownApi(
      12,
      2026,
      "EXPENSE",
      "year",
    );
    expect(http.get).toHaveBeenCalledWith("/analytics/categories", {
      params: { period: "year", year: 2026, type: "EXPENSE" },
    });
    expect(yearlyBreakdown.summary.expense).toBe(2000);

    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        category: {
          id: "cat-food",
          name: "Food",
          color: "#FF5733",
          icon: null,
        },
        summary: {
          currentMonth: 1200,
          previousMonth: 1000,
          percentageChange: 20,
          percentageOfTotal: 60,
        },
        transactions: [],
      },
    });
    const yearlyDrilldown = await getDrilldownApi("cat-food", 12, 2026, "year");
    expect(http.get).toHaveBeenCalledWith(
      "/analytics/categories/cat-food/transactions",
      { params: { period: "year", year: 2026 } },
    );
    expect(yearlyDrilldown.summary.currentMonth).toBe(1200);
  });
});
