import { describe, expect, it, vi } from "vitest";
import type { TranslationKey } from "@/shared/lib/configs/translations.config";
import {
  calculateMonthlyEquivalent,
  calculateRecurringMetrics,
  getNextBillingDate,
  getDueStatus,
  sortRecurringExpenses,
  advanceCycle,
  getPendingBillsInfo,
  filterSelectableAssets,
} from "./recurring.helper";
import {
  RecurringCycle,
  RecurringStatus,
} from "@/shared/lib/storages/dexie.storage";
import type { RecurringExpense } from "@/shared/lib/types/recurring.type";

describe("recurring.helper", () => {
  describe("calculateMonthlyEquivalent", () => {
    it("converts monthly amount directly", () => {
      expect(calculateMonthlyEquivalent(419, RecurringCycle.MONTHLY)).toBe(419);
    });

    it("converts yearly amount by dividing by 12", () => {
      expect(calculateMonthlyEquivalent(1200, RecurringCycle.YEARLY)).toBe(100);
    });

    it("converts quarterly amount by dividing by 3", () => {
      expect(calculateMonthlyEquivalent(900, RecurringCycle.QUARTERLY)).toBe(
        300,
      );
    });

    it("converts weekly amount to monthly equivalent", () => {
      // 100 * 52 / 12 = 433.33...
      const result = calculateMonthlyEquivalent(100, RecurringCycle.WEEKLY);
      expect(Math.round(result * 100) / 100).toBe(433.33);
    });

    it("handles zero or negative amount gracefully", () => {
      expect(calculateMonthlyEquivalent(0, RecurringCycle.MONTHLY)).toBe(0);
      expect(calculateMonthlyEquivalent(-50, RecurringCycle.MONTHLY)).toBe(0);
    });

    it("returns raw amount for unknown cycle fallback", () => {
      expect(
        calculateMonthlyEquivalent(500, "UNKNOWN" as unknown as RecurringCycle),
      ).toBe(500);
    });
  });

  describe("calculateRecurringMetrics", () => {
    const fixedToday = new Date("2026-10-19T10:00:00.000Z");

    const sampleItems: RecurringExpense[] = [
      {
        id: "1",
        name: "Netflix",
        amount: 419,
        billingCycle: RecurringCycle.MONTHLY,
        nextBillingDate: "2026-10-22T00:00:00.000Z", // in 3 days
        status: RecurringStatus.ACTIVE,
        createdAt: "2026-09-22T00:00:00.000Z",
        updatedAt: "2026-09-22T00:00:00.000Z",
      },
      {
        id: "2",
        name: "Spotify",
        amount: 209,
        billingCycle: RecurringCycle.MONTHLY,
        nextBillingDate: "2026-10-31T00:00:00.000Z", // in 12 days
        status: RecurringStatus.ACTIVE,
        createdAt: "2026-09-30T00:00:00.000Z",
        updatedAt: "2026-09-30T00:00:00.000Z",
      },
      {
        id: "3",
        name: "iCloud 2TB",
        amount: 1190,
        billingCycle: RecurringCycle.YEARLY, // 1190 / 12 = 99.166...
        nextBillingDate: "2026-10-24T00:00:00.000Z", // in 5 days
        status: RecurringStatus.ACTIVE,
        createdAt: "2025-10-24T00:00:00.000Z",
        updatedAt: "2025-10-24T00:00:00.000Z",
      },
      {
        id: "4",
        name: "YouTube Premium (Paused)",
        amount: 159,
        billingCycle: RecurringCycle.MONTHLY,
        nextBillingDate: "2026-10-20T00:00:00.000Z",
        status: RecurringStatus.PAUSED, // Should be EXCLUDED!
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    it("excludes PAUSED items from monthly and yearly calculations", () => {
      const metrics = calculateRecurringMetrics(sampleItems, fixedToday);
      // Active: Netflix (419) + Spotify (209) + iCloud (1190/12 = 99.17) = 727.17
      expect(metrics.totalMonthly).toBe(727.17);
      expect(metrics.totalYearly).toBe(8726);
      expect(metrics.activeCount).toBe(3);
    });

    it("identifies the closest upcoming due item within 7 days", () => {
      const metrics = calculateRecurringMetrics(sampleItems, fixedToday);
      // Netflix is in 3 days, iCloud in 5 days -> Netflix is closest
      expect(metrics.upcomingDueItem?.name).toBe("Netflix");
    });

    it("returns null for upcomingDueItem when no items are due within 7 days", () => {
      const farAwayItems: RecurringExpense[] = [
        {
          id: "1",
          name: "Far Away",
          amount: 100,
          billingCycle: RecurringCycle.MONTHLY,
          nextBillingDate: "2026-11-30T00:00:00.000Z",
          status: RecurringStatus.ACTIVE,
          createdAt: "",
          updatedAt: "",
        },
      ];
      const metrics = calculateRecurringMetrics(farAwayItems, fixedToday);
      expect(metrics.upcomingDueItem).toBeNull();
    });
  });

  describe("getNextBillingDate (Anchor Day Calculation)", () => {
    it("advances monthly cycle preserving the anchor day", () => {
      // Billed on the 15th, paid on the 18th (3 days late)
      const currentBilling = "2026-10-15T00:00:00.000Z";
      const paymentDate = "2026-10-18T00:00:00.000Z";
      const nextDate = getNextBillingDate(
        currentBilling,
        RecurringCycle.MONTHLY,
        paymentDate,
      );

      // Must be 2026-11-15 (NOT Nov 18!)
      expect(nextDate.startsWith("2026-11-15")).toBe(true);
    });

    it("advances yearly cycle preserving month and day", () => {
      const currentBilling = "2026-10-15T00:00:00.000Z";
      const nextDate = getNextBillingDate(
        currentBilling,
        RecurringCycle.YEARLY,
        "2026-10-15T00:00:00.000Z",
      );
      expect(nextDate.startsWith("2027-10-15")).toBe(true);
    });

    it("advances multiple cycles if payment is multiple months late", () => {
      // Due in August 15, but today is October 19 (missed Aug, Sep, Oct)
      const missedBilling = "2026-08-15T00:00:00.000Z";
      const today = "2026-10-19T00:00:00.000Z";
      const nextDate = getNextBillingDate(
        missedBilling,
        RecurringCycle.MONTHLY,
        today,
      );

      // Must roll forward past today to Nov 15!
      expect(nextDate.startsWith("2026-11-15")).toBe(true);
    });

    it("accepts Date instances for currentNextBillingDate and fromDate", () => {
      const currentBilling = new Date("2026-10-15T00:00:00.000Z");
      const fromDate = new Date("2026-10-18T00:00:00.000Z");
      const nextDate = getNextBillingDate(
        currentBilling,
        RecurringCycle.MONTHLY,
        fromDate,
      );
      expect(nextDate.startsWith("2026-11-15")).toBe(true);
    });
  });

  describe("getDueStatus", () => {
    const today = new Date("2026-10-19T10:00:00.000Z");

    it.each([
      {
        scenario: "overdue",
        billingDate: "2026-10-15T00:00:00.000Z",
        expectedOverdue: true,
        expectedLabel: "เลยกำหนด 4 วัน",
      },
      {
        scenario: "due today",
        billingDate: "2026-10-19T00:00:00.000Z",
        expectedOverdue: false,
        expectedLabel: "ตัดรอบวันนี้",
      },
      {
        scenario: "due tomorrow",
        billingDate: "2026-10-20T00:00:00.000Z",
        expectedOverdue: false,
        expectedLabel: "ตัดรอบพรุ่งนี้",
      },
      {
        scenario: "upcoming in N days",
        billingDate: "2026-10-22T00:00:00.000Z",
        expectedOverdue: false,
        expectedLabel: "ตัดรอบในอีก 3 วัน",
      },
      {
        scenario: "future beyond 7 days without translation",
        billingDate: "2026-11-20T00:00:00.000Z",
        expectedOverdue: false,
        expectedLabel: "ตัดรอบ 20 Nov 2026",
      },
    ])(
      "detects $scenario correctly",
      ({ billingDate, expectedOverdue, expectedLabel }) => {
        const status = getDueStatus(billingDate, today);
        expect(status.isOverdue).toBe(expectedOverdue);
        expect(status.label).toBe(expectedLabel);
      },
    );

    it("uses translation function for all status cases", () => {
      const mockT = vi.fn((key: TranslationKey) => `trans_${key}`);

      // Overdue
      const overdueStatus = getDueStatus(
        "2026-10-15T00:00:00.000Z",
        today,
        mockT,
      );
      expect(overdueStatus.label).toBe("trans_recurringDueOverdue");

      // Due today
      const todayStatus = getDueStatus(
        "2026-10-19T00:00:00.000Z",
        today,
        mockT,
      );
      expect(todayStatus.label).toBe("trans_recurringDueToday");

      // Due tomorrow
      const tomorrowStatus = getDueStatus(
        "2026-10-20T00:00:00.000Z",
        today,
        mockT,
      );
      expect(tomorrowStatus.label).toBe("trans_recurringDueTomorrow");

      // Due within 7 days
      const inDaysStatus = getDueStatus(
        "2026-10-23T00:00:00.000Z",
        today,
        mockT,
      );
      expect(inDaysStatus.label).toBe("trans_recurringDueInDays");

      // Due beyond 7 days
      const futureStatus = getDueStatus(
        "2026-11-20T00:00:00.000Z",
        today,
        mockT,
      );
      expect(futureStatus.label).toBe("20 Nov 2026");
    });
  });

  describe("sortRecurringExpenses", () => {
    it("sorts by nextBillingDate ascending (soonest first)", () => {
      const items: RecurringExpense[] = [
        {
          id: "1",
          name: "Later",
          amount: 100,
          billingCycle: RecurringCycle.MONTHLY,
          nextBillingDate: "2026-11-20T00:00:00.000Z",
          status: RecurringStatus.ACTIVE,
          createdAt: "",
          updatedAt: "",
        },
        {
          id: "2",
          name: "Soonest",
          amount: 200,
          billingCycle: RecurringCycle.MONTHLY,
          nextBillingDate: "2026-10-22T00:00:00.000Z",
          status: RecurringStatus.ACTIVE,
          createdAt: "",
          updatedAt: "",
        },
      ];

      const sorted = sortRecurringExpenses(items);
      expect(sorted[0].name).toBe("Soonest");
      expect(sorted[1].name).toBe("Later");
    });
  });

  describe("advanceCycle", () => {
    it("advances weekly by 1 week", () => {
      const next = advanceCycle(
        "2026-10-01T00:00:00.000Z",
        RecurringCycle.WEEKLY,
      );
      expect(next.toISOString().startsWith("2026-10-08")).toBe(true);
    });

    it("advances monthly by 1 month", () => {
      const next = advanceCycle(
        "2026-10-23T00:00:00.000Z",
        RecurringCycle.MONTHLY,
      );
      expect(next.toISOString().startsWith("2026-11-23")).toBe(true);
    });

    it("advances quarterly by 3 months", () => {
      const next = advanceCycle(
        "2026-01-15T00:00:00.000Z",
        RecurringCycle.QUARTERLY,
      );
      expect(next.toISOString().startsWith("2026-04-15")).toBe(true);
    });

    it("advances yearly by 1 year", () => {
      const next = advanceCycle(
        "2026-10-18T00:00:00.000Z",
        RecurringCycle.YEARLY,
      );
      expect(next.toISOString().startsWith("2027-10-18")).toBe(true);
    });

    it("defaults to advancing 1 month for unknown cycle", () => {
      const next = advanceCycle(
        "2026-10-01T00:00:00.000Z",
        "UNKNOWN" as unknown as RecurringCycle,
      );
      expect(next.toISOString().startsWith("2026-11-01")).toBe(true);
    });
  });

  describe("getPendingBillsInfo", () => {
    it("returns no old bills when next billing date is in the future", () => {
      const ref = new Date("2026-10-24T00:00:00.000Z");
      const info = getPendingBillsInfo(
        {
          nextBillingDate: "2026-11-18T00:00:00.000Z",
          billingCycle: RecurringCycle.MONTHLY,
        },
        ref,
      );

      expect(info.hasMultipleCycles).toBe(false);
      expect(info.oldUnpaidCycles).toHaveLength(0);
      expect(info.currentCycleDate).toBe("2026-11-18T00:00:00.000Z");
      expect(info.totalOverdueCount).toBe(0);
    });

    it("returns single current cycle when only 1 billing date has arrived", () => {
      const ref = new Date("2026-10-24T00:00:00.000Z");
      const info = getPendingBillsInfo(
        {
          nextBillingDate: "2026-10-23T00:00:00.000Z",
          billingCycle: RecurringCycle.MONTHLY,
        },
        ref,
      );

      expect(info.hasMultipleCycles).toBe(false);
      expect(info.oldUnpaidCycles).toHaveLength(0);
      expect(info.currentCycleDate.startsWith("2026-10-23")).toBe(true);
      expect(info.totalOverdueCount).toBe(1);
    });

    it("detects old unlogged bills when multiple cycles have passed", () => {
      const ref = new Date("2026-10-24T00:00:00.000Z");
      const info = getPendingBillsInfo(
        {
          nextBillingDate: "2026-08-23T00:00:00.000Z",
          billingCycle: RecurringCycle.MONTHLY,
        },
        ref,
      );

      expect(info.hasMultipleCycles).toBe(true);
      // Arrived cycles: Aug 23, Sep 23, Oct 23 -> 2 old bills (Aug, Sep) and current cycle (Oct)
      expect(info.totalOverdueCount).toBe(3);
      expect(info.oldUnpaidCycles).toHaveLength(2);
      expect(info.oldUnpaidCycles[0].billingDate.startsWith("2026-08-23")).toBe(
        true,
      );
      expect(info.oldUnpaidCycles[1].billingDate.startsWith("2026-09-23")).toBe(
        true,
      );
      expect(info.currentCycleDate.startsWith("2026-10-23")).toBe(true);
    });
  });

  describe("filterSelectableAssets", () => {
    const mockAssets = [
      { id: "active-1", isArchived: false, deletedAt: null },
      { id: "archived-1", isArchived: true, deletedAt: null },
      {
        id: "deleted-1",
        isArchived: false,
        deletedAt: "2026-10-01T00:00:00.000Z",
      },
      { id: "active-2", isArchived: false, deletedAt: null },
    ];

    it("excludes archived and deleted assets when creating a new recurring item", () => {
      const result = filterSelectableAssets(mockAssets);
      expect(result.map((a) => a.id)).toEqual(["active-1", "active-2"]);
    });

    it("keeps an archived or deleted asset when it is already assigned to the item", () => {
      const withArchived = filterSelectableAssets(mockAssets, "archived-1");
      expect(withArchived.map((a) => a.id)).toEqual([
        "active-1",
        "archived-1",
        "active-2",
      ]);

      const withDeleted = filterSelectableAssets(mockAssets, "deleted-1");
      expect(withDeleted.map((a) => a.id)).toEqual([
        "active-1",
        "deleted-1",
        "active-2",
      ]);
    });
  });
});
