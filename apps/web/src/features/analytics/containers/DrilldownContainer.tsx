"use client";
import { useDrilldown } from "../hooks/drilldown.hook";
import { DrilldownSummary } from "../components/DrilldownSummary";
import { DrilldownTransactionList } from "../components/DrilldownTransactionList";
import DrilldownPageSkeleton from "../components/DrilldownPageSkeleton";
import { useAssets } from "@/shared/lib/hooks/useAssets.hook";
import type { Asset } from "@/shared/lib/types/asset.type";
import type { DrilldownResponse } from "../schemas/analytics.response.schema";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface DrilldownContainerProps {
  categoryId: string;
  month: number;
  year: number;
  period?: AnalyticsPeriod;
  initialDrilldown?: DrilldownResponse;
  initialAssets?: Asset[];
}

export const DrilldownContainer = ({
  categoryId,
  month,
  year,
  period = "month",
  initialDrilldown,
  initialAssets,
}: DrilldownContainerProps) => {
  const { data, isLoading } = useDrilldown(categoryId, month, year, {
    initialData: initialDrilldown,
    period,
  });
  const { data: assets } = useAssets({ initialData: initialAssets });

  if (isLoading) {
    return <DrilldownPageSkeleton period={period} />;
  }

  if (!data) return null;

  return (
    <div className="flex flex-col animate-in fade-in duration-300">
      <div className="px-4 space-y-4 pb-20 py-2 md:py-0">
        <DrilldownSummary
          summary={data.summary}
          color={data.category?.color || "var(--chart-1)"}
          month={month}
          year={year}
          period={period}
        />
        <DrilldownTransactionList
          transactions={data.transactions}
          category={data.category}
          assets={assets}
          period={period}
        />
      </div>
    </div>
  );
};
