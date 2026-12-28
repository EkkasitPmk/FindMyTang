import { Suspense } from "react";
import DrilldownPageSkeleton from "@/features/analytics/components/DrilldownPageSkeleton";
import DrilldownRouteContainer from "@/features/analytics/containers/DrilldownRouteContainer";
import type { AnalyticsPeriod } from "@/features/analytics/types/analytics.type";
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

export default async function CategoryDrilldownPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}>) {
  const { id } = await params;
  const resolvedSearchParams = await searchParams;
  const currentPeriod = getCurrentPeriod();

  const period: AnalyticsPeriod =
    firstParam(resolvedSearchParams?.period) === "year" ? "year" : "month";
  const month = parseIntInRange(
    firstParam(resolvedSearchParams?.month),
    1,
    12,
    currentPeriod.month,
  );
  const year = parseIntInRange(
    firstParam(resolvedSearchParams?.year),
    1900,
    2100,
    currentPeriod.year,
  );

  return (
    <Suspense fallback={<DrilldownPageSkeleton period={period} />}>
      <DrilldownRouteContainer
        categoryId={id}
        month={month}
        year={year}
        period={period}
      />
    </Suspense>
  );
}
