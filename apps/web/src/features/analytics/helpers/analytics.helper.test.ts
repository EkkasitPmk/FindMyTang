import { describe, expect, it } from "vitest";
import {
  buildReportHref,
  findAdjacentMonthPeriod,
  findAdjacentYear,
  formatPercentage,
  parseAvailablePeriods,
  resolveMonthForYear,
} from "./analytics.helper";

describe("analytics.helper", () => {
  describe("buildReportHref", () => {
    const currentPeriod = { month: 3, year: 2026 };

    it("omits default query params for current month EXPENSE", () => {
      expect(
        buildReportHref(
          "/analytics",
          "month",
          3,
          2026,
          "EXPENSE",
          currentPeriod,
        ),
      ).toBe("/analytics");
    });

    it("includes month and year for non-current monthly periods", () => {
      expect(
        buildReportHref(
          "/analytics",
          "month",
          12,
          2025,
          "EXPENSE",
          currentPeriod,
        ),
      ).toBe("/analytics?month=12&year=2025");
    });

    it("builds clean yearly query params without month", () => {
      expect(
        buildReportHref(
          "/analytics",
          "year",
          12,
          2025,
          "EXPENSE",
          currentPeriod,
        ),
      ).toBe("/analytics?period=year&year=2025");
    });

    it("appends non-default transaction type", () => {
      expect(
        buildReportHref(
          "/analytics",
          "month",
          3,
          2026,
          "INCOME",
          currentPeriod,
        ),
      ).toBe("/analytics?type=INCOME");
      expect(
        buildReportHref(
          "/analytics",
          "year",
          3,
          2026,
          "TRANSFER",
          currentPeriod,
        ),
      ).toBe("/analytics?period=year&year=2026&type=TRANSFER");
    });
  });

  describe("available period navigation helpers", () => {
    const parsed = parseAvailablePeriods({
      "2026": ["December", "January", "March"],
      "2024": ["December", "October"],
      "2023": [],
      invalid: ["January"],
    });

    it("parses years descending, months ascending per year, and ignores empty years", () => {
      expect(parsed.years).toEqual([2026, 2024]);
      expect(parsed.monthsByYear).toEqual({
        2026: [1, 3, 12],
        2024: [10, 12],
      });
      expect(parsed.monthPeriods).toEqual([
        { year: 2024, month: 10 },
        { year: 2024, month: 12 },
        { year: 2026, month: 1 },
        { year: 2026, month: 3 },
        { year: 2026, month: 12 },
      ]);
      expect(parseAvailablePeriods(undefined)).toEqual({
        years: [],
        monthsByYear: {},
        monthPeriods: [],
      });
    });

    it("steps prev/next only across months with data and returns null at boundaries", () => {
      expect(
        findAdjacentMonthPeriod(
          parsed.monthPeriods,
          { year: 2026, month: 3 },
          "prev",
        ),
      ).toEqual({ year: 2026, month: 1 });
      expect(
        findAdjacentMonthPeriod(
          parsed.monthPeriods,
          { year: 2026, month: 1 },
          "prev",
        ),
      ).toEqual({ year: 2024, month: 12 });
      expect(
        findAdjacentMonthPeriod(
          parsed.monthPeriods,
          { year: 2024, month: 12 },
          "next",
        ),
      ).toEqual({ year: 2026, month: 1 });
      expect(
        findAdjacentMonthPeriod(
          parsed.monthPeriods,
          { year: 2024, month: 10 },
          "prev",
        ),
      ).toBeNull();
      expect(
        findAdjacentMonthPeriod(
          parsed.monthPeriods,
          { year: 2026, month: 12 },
          "next",
        ),
      ).toBeNull();
    });

    it("steps prev/next only across years with data and returns null at boundaries", () => {
      expect(findAdjacentYear(parsed.years, 2026, "prev")).toBe(2024);
      expect(findAdjacentYear(parsed.years, 2024, "next")).toBe(2026);
      expect(findAdjacentYear(parsed.years, 2024, "prev")).toBeNull();
      expect(findAdjacentYear(parsed.years, 2026, "next")).toBeNull();
      expect(findAdjacentYear([], 2026, "prev")).toBeNull();
    });

    it("resolves preferred month if available in target year, otherwise latest available month", () => {
      expect(resolveMonthForYear(2024, 10, parsed.monthsByYear)).toBe(10);
      expect(resolveMonthForYear(2024, 3, parsed.monthsByYear)).toBe(12);
      expect(resolveMonthForYear(2025, 3, parsed.monthsByYear)).toBe(3);
    });
  });

  describe("formatPercentage", () => {
    it("formats standard percentages with 2 decimal places", () => {
      expect(formatPercentage(0)).toBe("0.00");
      expect(formatPercentage(38.4)).toBe("38.40");
      expect(formatPercentage(12.345)).toBe("12.35");
      expect(formatPercentage(100)).toBe("100.00");
      expect(formatPercentage(0.01)).toBe("0.01");
      expect(formatPercentage(Number.NaN)).toBe("0.00");
    });

    it("expands to 3 decimal places for very small percentages (< 0.01%) and guards sub-0.001%", () => {
      expect(formatPercentage(0.009)).toBe("0.009");
      expect(formatPercentage(0.005)).toBe("0.005");
      expect(formatPercentage(0.001)).toBe("0.001");
      expect(formatPercentage(0.0006)).toBe("0.001");
      expect(formatPercentage(0.0002)).toBe("<0.001");
      expect(formatPercentage(-0.0002)).toBe(">-0.001");
    });
  });
});
