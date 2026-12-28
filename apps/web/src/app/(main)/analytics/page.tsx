import { Suspense } from "react";
import AnalyticsPageSkeleton from "@/features/analytics/components/AnalyticsPageSkeleton";
import AnalyticsRouteContainer from "@/features/analytics/containers/AnalyticsRouteContainer";
import type {
  AnalyticsPeriod,
  ReportBreakdownType,
} from "@/features/analytics/types/analytics.type";
import { getCurrentPeriod } from "@/shared/lib/helpers/date.helper";

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseIntInRange(
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return parsed >= min && parsed <= max ? parsed : fallback;
}

export default async function AnalyticsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}>) {
  const resolvedSearchParams = await searchParams;
  const currentPeriod = getCurrentPeriod();

  const period: AnalyticsPeriod =
    firstParam(resolvedSearchParams?.period) === "year" ? "year" : "month";
  const year = parseIntInRange(
    firstParam(resolvedSearchParams?.year),
    1900,
    currentPeriod.year,
    currentPeriod.year,
  );
  const rawMonth = parseIntInRange(
    firstParam(resolvedSearchParams?.month),
    1,
    12,
    currentPeriod.month,
  );
  const month =
    period === "month" &&
    year === currentPeriod.year &&
    rawMonth > currentPeriod.month
      ? currentPeriod.month
      : rawMonth;
  const rawType = firstParam(resolvedSearchParams?.type);
  const type: ReportBreakdownType =
    rawType === "INCOME" || rawType === "TRANSFER" ? rawType : "EXPENSE";

  return (
    <Suspense fallback={<AnalyticsPageSkeleton />}>
      <AnalyticsRouteContainer
        initialPeriod={period}
        initialMonth={month}
        initialYear={year}
        initialType={type}
      />
    </Suspense>
  );
}
