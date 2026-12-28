import { describe, expect, it } from "vitest";
import { enUS } from "date-fns/locale";
import {
  getAssetBadgeStyle,
  getTxAmountDisplay,
  getTxTime,
  groupTransactionsByDate,
  groupTransactionsByMonth,
  resolveSummaryLabels,
} from "./drilldown.helper";
import { DrilldownTransaction } from "../schemas/analytics.response.schema";
import {
  translations,
  type TranslationKey,
} from "@/shared/lib/configs/translations.config";

describe("drilldown.helper", () => {
  describe("getTxTime", () => {
    it("returns null for midnight or T00:00:00", () => {
      expect(getTxTime("2026-09-30T00:00:00.000Z")).toBeNull();
      const localMidnight = new Date(2026, 8, 30, 0, 0, 0);
      expect(getTxTime(localMidnight.toString())).toBeNull();
    });

    it("returns HH:mm when time is present", () => {
      // Create local date with specific time
      const date = new Date(2026, 8, 30, 14, 25);
      expect(getTxTime(date.toISOString())).toBe("14:25");
      const midnightMinutes = new Date(2026, 8, 30, 0, 15, 0);
      expect(getTxTime(midnightMinutes.toString())).toBe("00:15");
      const midnightSeconds = new Date(2026, 8, 30, 0, 0, 30);
      expect(getTxTime(midnightSeconds.toString())).toBe("00:00");
    });
  });

  describe("getTxAmountDisplay", () => {
    it("returns neutral prefix and primary text color for TRANSFER", () => {
      expect(getTxAmountDisplay("TRANSFER", 100)).toEqual({
        signPrefix: "",
        colorClass: "text-primary-text",
      });
    });

    it("returns + and text-income for INCOME", () => {
      expect(getTxAmountDisplay("INCOME", 500)).toEqual({
        signPrefix: "+",
        colorClass: "text-income",
      });
    });

    it("returns - and text-expense for EXPENSE", () => {
      expect(getTxAmountDisplay("EXPENSE", 250)).toEqual({
        signPrefix: "-",
        colorClass: "text-expense",
      });
    });

    it("handles positive and negative adjustments correctly", () => {
      expect(getTxAmountDisplay("ADJUSTMENT", 50)).toEqual({
        signPrefix: "+",
        colorClass: "text-income",
      });
      expect(getTxAmountDisplay("ADJUSTMENT", -79)).toEqual({
        signPrefix: "-",
        colorClass: "text-expense",
      });
    });
  });

  describe("getAssetBadgeStyle", () => {
    it("formats hex colors with alpha", () => {
      const style = getAssetBadgeStyle("#16a34a");
      expect(style.color).toBe("#16a34a");
      expect(style.backgroundColor).toBe("#16a34a1A");
    });

    it("fallbacks to CSS variables when color is missing or non-hex", () => {
      const style = getAssetBadgeStyle();
      expect(style.color).toBe("var(--chart-2)");
      expect(style.backgroundColor).toBe("var(--surface-secondary)");

      const nonHex = getAssetBadgeStyle("blue");
      expect(nonHex.color).toBe("blue");
      expect(nonHex.backgroundColor).toBe("var(--surface-secondary)");
    });
  });

  describe("groupTransactionsByDate", () => {
    it("groups transactions by date correctly", () => {
      const tx1: DrilldownTransaction = {
        id: "1",
        amount: 100,
        date: new Date(2026, 8, 30, 10, 0).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };
      const tx2: DrilldownTransaction = {
        id: "2",
        amount: 50,
        date: new Date(2026, 8, 30, 11, 0).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };

      const grouped = groupTransactionsByDate([tx1, tx2]);
      const dateKeys = Object.keys(grouped);
      expect(dateKeys).toHaveLength(1);
      expect(grouped[dateKeys[0]].txs).toHaveLength(2);
    });
  });

  describe("groupTransactionsByMonth", () => {
    it("returns an empty array when given no transactions", () => {
      expect(groupTransactionsByMonth([])).toEqual([]);
    });

    it("groups transactions newest month first with satang-exact totals and date groups inside", () => {
      const febTx: DrilldownTransaction = {
        id: "feb-1",
        amount: 100,
        date: new Date(2026, 1, 14, 10, 0).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };
      const decEarlyTx: DrilldownTransaction = {
        id: "dec-1",
        amount: 19.99,
        date: new Date(2026, 11, 5, 9, 0).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };
      const decLateTx: DrilldownTransaction = {
        id: "dec-2",
        amount: 0.01,
        date: new Date(2026, 11, 20, 18, 30).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };
      const decSameDayTx: DrilldownTransaction = {
        id: "dec-3",
        amount: 10.1,
        date: new Date(2026, 11, 20, 12, 0).toISOString(),
        type: "EXPENSE",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };

      const months = groupTransactionsByMonth([
        febTx,
        decEarlyTx,
        decSameDayTx,
        decLateTx,
      ]);

      expect(months.map((m) => m.monthKey)).toEqual(["2026-12", "2026-02"]);
      expect(months[0]).toMatchObject({
        monthKey: "2026-12",
        year: 2026,
        month: 12,
        totalAmount: 30.1,
        transactionCount: 3,
      });
      // Inside December, date groups should be ordered newest date first
      expect(Object.keys(months[0].dateGroups)).toEqual([
        "2026-12-20",
        "2026-12-05",
      ]);
      expect(months[0].dateGroups["2026-12-20"].txs.map((t) => t.id)).toEqual([
        "dec-2",
        "dec-3",
      ]);
      expect(months[1]).toMatchObject({
        monthKey: "2026-02",
        year: 2026,
        month: 2,
        totalAmount: 100,
        transactionCount: 1,
      });
    });

    it("preserves signed totals for adjustment transactions", () => {
      const plusAdj: DrilldownTransaction = {
        id: "adj-1",
        amount: 50,
        date: new Date(2026, 5, 10, 10, 0).toISOString(),
        type: "ADJUSTMENT",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };
      const minusAdj: DrilldownTransaction = {
        id: "adj-2",
        amount: -79,
        date: new Date(2026, 5, 11, 10, 0).toISOString(),
        type: "ADJUSTMENT",
        asset: { id: "a1", name: "Cash", type: "CASH" },
      };

      const months = groupTransactionsByMonth([plusAdj, minusAdj]);
      expect(months[0].totalAmount).toBe(-29);
    });
  });

  describe("resolveSummaryLabels", () => {
    const t = (key: TranslationKey) => translations.en[key];
    const currentPeriod = { month: 3, year: 2026 };

    it("resolves current and past year labels", () => {
      expect(
        resolveSummaryLabels("year", undefined, 2026, currentPeriod, t, enUS),
      ).toEqual({
        currentLabel: "Total This Year",
        currentBarLabel: "This Year",
        prevBarLabel: "Last Year",
        compareLabel: "from last year",
      });

      expect(
        resolveSummaryLabels("year", undefined, undefined, currentPeriod, t, enUS),
      ).toEqual({
        currentLabel: "Total This Year",
        currentBarLabel: "This Year",
        prevBarLabel: "Last Year",
        compareLabel: "from last year",
      });

      expect(
        resolveSummaryLabels("year", undefined, 2025, currentPeriod, t, enUS),
      ).toEqual({
        currentLabel: "Year 2025",
        currentBarLabel: "2025",
        prevBarLabel: "2024",
        compareLabel: "from last year",
      });
    });

    it("resolves current and past month labels including January rollover", () => {
      expect(
        resolveSummaryLabels(
          "month",
          undefined,
          undefined,
          currentPeriod,
          t,
          enUS,
        ),
      ).toEqual({
        currentLabel: "Total This Month",
        currentBarLabel: "This month",
        prevBarLabel: "Last Month",
        compareLabel: "from last month",
      });

      expect(
        resolveSummaryLabels("month", 3, 2026, currentPeriod, t, enUS),
      ).toEqual({
        currentLabel: "Total This Month",
        currentBarLabel: "This month",
        prevBarLabel: "Last Month",
        compareLabel: "from last month",
      });

      expect(
        resolveSummaryLabels("month", 1, 2026, currentPeriod, t, enUS),
      ).toEqual({
        currentLabel: "January 2026",
        currentBarLabel: "Jan",
        prevBarLabel: "Dec",
        compareLabel: "from last month",
      });
    });
  });
});
