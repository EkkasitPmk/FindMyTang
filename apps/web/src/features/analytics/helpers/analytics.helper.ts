import { MONTHS } from "@/shared/lib/configs/date.config";
import type {
  AnalyticsPeriod,
  ReportBreakdownType,
} from "../types/analytics.type";

export interface AvailablePeriods {
  years: number[];
  monthsByYear: Record<number, number[]>;
  monthPeriods: Array<{ year: number; month: number }>;
}

export function buildReportHref(
  pathname: string,
  period: AnalyticsPeriod,
  month: number,
  year: number,
  type: ReportBreakdownType,
  currentPeriod: { month: number; year: number },
): string {
  const params = new URLSearchParams();
  if (period === "year") {
    params.set("period", "year");
    params.set("year", String(year));
  } else if (month !== currentPeriod.month || year !== currentPeriod.year) {
    params.set("month", String(month));
    params.set("year", String(year));
  }
  if (type !== "EXPENSE") params.set("type", type);

  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function parseAvailablePeriods(
  availableDates?: Record<string, string[]>,
): AvailablePeriods {
  if (!availableDates) return { years: [], monthsByYear: {}, monthPeriods: [] };

  const monthsByYear: Record<number, number[]> = {};
  const years: number[] = [];

  for (const [yearStr, monthNames] of Object.entries(availableDates)) {
    const yearNum = Number.parseInt(yearStr, 10);
    if (!Number.isInteger(yearNum) || !Array.isArray(monthNames)) continue;

    const monthNums = Array.from(
      new Set(
        monthNames
          .map((name) => MONTHS.indexOf(name as (typeof MONTHS)[number]) + 1)
          .filter((m) => m >= 1 && m <= 12),
      ),
    ).sort((a, b) => a - b);

    if (monthNums.length === 0) continue;
    years.push(yearNum);
    monthsByYear[yearNum] = monthNums;
  }

  const sortedYearsAsc = [...years].sort((a, b) => a - b);
  const monthPeriods: Array<{ year: number; month: number }> = [];
  for (const y of sortedYearsAsc) {
    for (const m of monthsByYear[y]) {
      monthPeriods.push({ year: y, month: m });
    }
  }

  return {
    years: [...sortedYearsAsc].reverse(),
    monthsByYear,
    monthPeriods,
  };
}

export function findAdjacentMonthPeriod(
  monthPeriods: Array<{ year: number; month: number }>,
  current: { year: number; month: number },
  direction: "prev" | "next",
): { year: number; month: number } | null {
  const currentKey = current.year * 12 + current.month;
  if (direction === "prev") {
    for (let i = monthPeriods.length - 1; i >= 0; i--) {
      const candidate = monthPeriods[i];
      if (candidate.year * 12 + candidate.month < currentKey) return candidate;
    }
    return null;
  }

  for (const candidate of monthPeriods) {
    if (candidate.year * 12 + candidate.month > currentKey) return candidate;
  }
  return null;
}

export function findAdjacentYear(
  years: number[],
  currentYear: number,
  direction: "prev" | "next",
): number | null {
  const sortedAsc = Array.from(new Set(years)).sort((a, b) => a - b);
  if (direction === "prev") {
    for (let i = sortedAsc.length - 1; i >= 0; i--) {
      if (sortedAsc[i] < currentYear) return sortedAsc[i];
    }
    return null;
  }

  for (const candidate of sortedAsc) {
    if (candidate > currentYear) return candidate;
  }
  return null;
}

export function resolveMonthForYear(
  targetYear: number,
  preferredMonth: number,
  monthsByYear: Record<number, number[]>,
): number {
  const available = monthsByYear[targetYear];
  if (!available || available.length === 0) return preferredMonth;
  if (available.includes(preferredMonth)) return preferredMonth;
  return available[available.length - 1];
}

export function formatPercentage(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0.00";
  const abs = Math.abs(value);
  if (abs < 0.0005) return value < 0 ? ">-0.001" : "<0.001";

  const decimals = abs < 0.01 ? 3 : 2;
  return value.toFixed(decimals);
}
