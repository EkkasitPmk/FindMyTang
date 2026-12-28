import { describe, expect, it } from "vitest";
import {
  buildAssetTransactionsQuery,
  calculateAssetMonthlySummary,
  getAvailableMonths,
  getEffectiveMonth,
  getEffectiveYear,
  getFilterTransactionCount,
  getNetFlowMeta,
  getTransactionDateRange,
  shouldFetchTransactions,
  shouldShowAssetLoading,
  shouldShowTransactionsLoading,
} from "./asset-detail.helper";
import { TransactionResponse } from "@/shared/lib/types/transaction.type";
import { AssetMonthlySummary } from "../types/assets.type";

describe("asset-detail.helper", () => {
  describe("getEffectiveYear", () => {
    it("returns selected year if available", () => {
      expect(getEffectiveYear("2026", ["2026", "2025"], "2026")).toBe("2026");
    });

    it("returns first available year if selected is not available", () => {
      expect(getEffectiveYear("2024", ["2026", "2025"], "2026")).toBe("2026");
    });

    it("returns current year when availableYears is empty", () => {
      expect(getEffectiveYear("Select", [], "2026")).toBe("2026");
    });

    it("returns currentYearStr if first available year is empty string", () => {
      expect(getEffectiveYear("2024", [""], "2026")).toBe("2026");
    });
  });

  describe("getAvailableMonths", () => {
    it("returns empty array when year is Select or All time", () => {
      expect(
        getAvailableMonths("Select", { "2026": ["January"] }, 1, "March"),
      ).toEqual([]);
      expect(
        getAvailableMonths("All time", { "2026": ["January"] }, 1, "March"),
      ).toEqual([]);
    });

    it("returns sorted months for year", () => {
      expect(
        getAvailableMonths(
          "2026",
          { "2026": ["January", "March", "February"] },
          1,
          "March",
        ),
      ).toEqual(["March", "February", "January"]);
    });

    it("returns fallback current month if no months and no years exist", () => {
      expect(getAvailableMonths("2026", {}, 0, "March")).toEqual(["March"]);
    });
  });

  describe("getEffectiveMonth", () => {
    it("returns fallback current month when availableMonths is empty", () => {
      expect(getEffectiveMonth("Select", [], "March")).toBe("March");
    });

    it("returns selectedMonth if present in availableMonths", () => {
      expect(
        getEffectiveMonth("January", ["February", "January"], "March"),
      ).toBe("January");
    });

    it("returns first available month if selectedMonth is not present", () => {
      expect(
        getEffectiveMonth("Select", ["February", "January"], "March"),
      ).toBe("February");
    });

    it("returns currentMonthStr if first available month is empty string", () => {
      expect(getEffectiveMonth("Select", [""], "March")).toBe("March");
    });
  });

  describe("shouldShowTransactionsLoading", () => {
    it("returns true when available dates pending in normal mode", () => {
      expect(
        shouldShowTransactionsLoading(false, true, false, false, false),
      ).toBe(true);
    });

    it("returns false in search mode even if available dates are pending", () => {
      expect(
        shouldShowTransactionsLoading(true, true, false, false, false),
      ).toBe(false);
    });

    it("returns true when transactions are fetching and pending", () => {
      expect(
        shouldShowTransactionsLoading(false, false, true, false, true),
      ).toBe(true);
    });

    it("returns true when search mode is active and fetching even if not pending", () => {
      expect(
        shouldShowTransactionsLoading(true, false, true, false, false),
      ).toBe(true);
    });

    it("returns false when normal mode is fetching but not pending", () => {
      expect(
        shouldShowTransactionsLoading(false, false, true, false, false),
      ).toBe(false);
    });

    it("returns false when fetching next page", () => {
      expect(
        shouldShowTransactionsLoading(false, false, true, true, false),
      ).toBe(false);
    });
  });

  describe("calculateAssetMonthlySummary", () => {
    it("correctly calculates sums and counts for all types", () => {
      const mockItems = [
        { id: "1", type: "INCOME", amount: 100 },
        { id: "2", type: "INCOME", amount: 50 },
        { id: "3", type: "EXPENSE", amount: 40 },
        { id: "4", type: "TRANSFER", amount: 30 },
        { id: "5", type: "ADJUSTMENT", amount: 10 },
      ] as TransactionResponse[];

      const summary = calculateAssetMonthlySummary(mockItems);

      expect(summary).toEqual({
        income: 150,
        expense: 40,
        transfer: 30,
        adjustment: 10,
        net: 110,
        incomeCount: 2,
        expenseCount: 1,
        transferCount: 1,
        adjustmentCount: 1,
      });
    });

    it("returns zeroes when items array is empty", () => {
      const summary = calculateAssetMonthlySummary([]);
      expect(summary).toEqual({
        income: 0,
        expense: 0,
        transfer: 0,
        adjustment: 0,
        net: 0,
        incomeCount: 0,
        expenseCount: 0,
        transferCount: 0,
        adjustmentCount: 0,
      });
    });
  });

  describe("getTransactionDateRange", () => {
    it("returns undefined from/to in search mode regardless of year and month", () => {
      expect(getTransactionDateRange(true, "2026", "January")).toEqual({
        from: undefined,
        to: undefined,
      });
      expect(getTransactionDateRange(true, "All time", "Select")).toEqual({
        from: undefined,
        to: undefined,
      });
    });

    it("returns undefined from/to when effectiveYear is Select", () => {
      expect(getTransactionDateRange(false, "Select", "January")).toEqual({
        from: undefined,
        to: undefined,
      });
    });

    it("returns full year range when effectiveMonth is Select", () => {
      const range = getTransactionDateRange(false, "2026", "Select");
      expect(new Date(range.from!).getTime()).toBe(
        new Date(2026, 0, 1).getTime(),
      );
      expect(new Date(range.to!).getTime()).toBe(
        new Date(2026, 11, 31, 23, 59, 59).getTime(),
      );
    });

    it("returns single month range for specific month", () => {
      const range = getTransactionDateRange(false, "2026", "January");
      expect(new Date(range.from!).getTime()).toBe(
        new Date(2026, 0, 1).getTime(),
      );
      expect(new Date(range.to!).getTime()).toBe(
        new Date(2026, 0, 31, 23, 59, 59).getTime(),
      );
    });
  });

  describe("shouldShowAssetLoading", () => {
    it("returns false if assets query is not pending", () => {
      expect(shouldShowAssetLoading(false, true, false, false, false)).toBe(
        false,
      );
    });

    it("returns true if assets pending and is guest", () => {
      expect(shouldShowAssetLoading(true, true, true, false, false)).toBe(true);
    });

    it("returns true if assets pending and no initial assets", () => {
      expect(shouldShowAssetLoading(true, false, false, false, false)).toBe(
        true,
      );
    });

    it("returns false if assets pending but has initial assets matching includeDeleted", () => {
      expect(shouldShowAssetLoading(true, false, true, false, false)).toBe(
        false,
      );
    });
  });

  describe("shouldFetchTransactions", () => {
    it("returns true in normal mode if hasAvailableDates is true", () => {
      expect(shouldFetchTransactions(false, "", true)).toBe(true);
    });

    it("returns false in search mode if keyword is empty", () => {
      expect(shouldFetchTransactions(true, "", true)).toBe(false);
    });

    it("returns true in search mode if keyword is provided and hasAvailableDates is true", () => {
      expect(shouldFetchTransactions(true, "coffee", true)).toBe(true);
    });

    it("returns false if hasAvailableDates is false", () => {
      expect(shouldFetchTransactions(false, "", false)).toBe(false);
    });
  });

  describe("getFilterTransactionCount", () => {
    const summary: AssetMonthlySummary = {
      income: 100,
      expense: 50,
      transfer: 20,
      adjustment: 10,
      net: 50,
      incomeCount: 5,
      expenseCount: 3,
      transferCount: 2,
      adjustmentCount: 1,
    };

    it("returns specific count for INCOME, EXPENSE, TRANSFER, ADJUSTMENT", () => {
      expect(getFilterTransactionCount("INCOME", summary)).toBe(5);
      expect(getFilterTransactionCount("EXPENSE", summary)).toBe(3);
      expect(getFilterTransactionCount("TRANSFER", summary)).toBe(2);
      expect(getFilterTransactionCount("ADJUSTMENT", summary)).toBe(1);
    });

    it("returns total sum for ALL filter", () => {
      expect(getFilterTransactionCount("ALL", summary)).toBe(11);
    });

    it("returns 0 when summary is undefined", () => {
      expect(getFilterTransactionCount("ALL", undefined)).toBe(0);
    });
  });

  describe("getNetFlowMeta", () => {
    it("returns positive formatting with TrendingUp for net > 0", () => {
      const meta = getNetFlowMeta(500, "en-US");
      expect(meta.colorClass).toBe("text-income");
      expect(meta.formatted).toBe("+฿ 500.00");
    });

    it("returns negative formatting with TrendingDown for net < 0", () => {
      const meta = getNetFlowMeta(-250, "en-US");
      expect(meta.colorClass).toBe("text-expense");
      expect(meta.formatted).toBe("-฿ 250.00");
    });

    it("returns neutral formatting with Minus for net === 0", () => {
      const meta = getNetFlowMeta(0, "en-US");
      expect(meta.colorClass).toBe("text-secondary-text");
      expect(meta.formatted).toBe("฿ 0.00");
    });
  });

  describe("buildAssetTransactionsQuery", () => {
    it("returns undefined when assetId is missing", () => {
      expect(
        buildAssetTransactionsQuery({
          assetId: undefined,
          isDeleted: false,
          sortType: "DATE_NEWEST",
          filterType: "ALL",
          isSearchMode: false,
          debouncedSearchKeyword: "",
          from: "2026-04-01T00:00:00.000Z",
          to: "2026-04-30T23:59:59.000Z",
        }),
      ).toBeUndefined();
    });

    it('uses pagination="all" and omits type/limit in monthly mode for both active and deleted views', () => {
      const activeQuery = buildAssetTransactionsQuery({
        assetId: "asset-1",
        isDeleted: false,
        sortType: "AMOUNT_HIGHEST",
        filterType: "EXPENSE",
        isSearchMode: false,
        debouncedSearchKeyword: "ignored",
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.000Z",
      });

      expect(activeQuery).toEqual({
        assetId: "asset-1",
        isDeleted: false,
        sortType: "AMOUNT_HIGHEST",
        type: undefined,
        searchKeyword: undefined,
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.000Z",
        pagination: "all",
      });

      const deletedQuery = buildAssetTransactionsQuery({
        assetId: "asset-1",
        isDeleted: true,
        sortType: "DATE_NEWEST",
        filterType: "ALL",
        isSearchMode: false,
        debouncedSearchKeyword: "",
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.000Z",
      });

      expect(deletedQuery).toEqual({
        assetId: "asset-1",
        isDeleted: true,
        sortType: "DATE_NEWEST",
        type: undefined,
        searchKeyword: undefined,
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.000Z",
        pagination: "all",
      });
    });

    it("keeps limit=100 and server-side type filter in search mode", () => {
      expect(
        buildAssetTransactionsQuery({
          assetId: "asset-1",
          isDeleted: false,
          sortType: "DATE_NEWEST",
          filterType: "EXPENSE",
          isSearchMode: true,
          debouncedSearchKeyword: "coffee",
          from: undefined,
          to: undefined,
        }),
      ).toEqual({
        assetId: "asset-1",
        isDeleted: false,
        sortType: "DATE_NEWEST",
        type: "EXPENSE",
        searchKeyword: "coffee",
        from: undefined,
        to: undefined,
        limit: 100,
      });

      expect(
        buildAssetTransactionsQuery({
          assetId: "asset-1",
          isDeleted: false,
          sortType: "DATE_OLDEST",
          filterType: "ALL",
          isSearchMode: true,
          debouncedSearchKeyword: "",
          from: undefined,
          to: undefined,
        }),
      ).toEqual({
        assetId: "asset-1",
        isDeleted: false,
        sortType: "DATE_OLDEST",
        type: undefined,
        searchKeyword: undefined,
        from: undefined,
        to: undefined,
        limit: 100,
      });
    });

    it("falls back to limit=100 when date range is missing outside search mode", () => {
      expect(
        buildAssetTransactionsQuery({
          assetId: "asset-1",
          isDeleted: false,
          sortType: "DATE_NEWEST",
          filterType: "INCOME",
          isSearchMode: false,
          debouncedSearchKeyword: "",
          from: undefined,
          to: undefined,
        }),
      ).toEqual({
        assetId: "asset-1",
        isDeleted: false,
        sortType: "DATE_NEWEST",
        type: "INCOME",
        searchKeyword: undefined,
        from: undefined,
        to: undefined,
        limit: 100,
      });
    });
  });
});
