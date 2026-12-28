import { cookies } from "next/headers";
import type { Asset } from "@/shared/lib/types/asset.type";
import { getAssetsServer } from "@/features/assets/services/assets.server";
import { DrilldownContainer } from "./DrilldownContainer";
import { getDrilldownServer } from "../services/analytics.server";
import type { AnalyticsPeriod } from "../types/analytics.type";

export default async function DrilldownRouteContainer({
  categoryId,
  month,
  year,
  period = "month",
}: Readonly<{
  categoryId: string;
  month: number;
  year: number;
  period?: AnalyticsPeriod;
}>) {
  const cookieStore = await cookies();

  if (!cookieStore.has("access_token") && !cookieStore.has("refresh_token")) {
    return (
      <DrilldownContainer
        categoryId={categoryId}
        month={month}
        year={year}
        period={period}
      />
    );
  }

  const [initialDrilldown, initialAssets] = await Promise.all([
    getDrilldownServer(categoryId, month, year, period),
    getAssetsServer(),
  ]);

  return (
    <DrilldownContainer
      categoryId={categoryId}
      month={month}
      year={year}
      period={period}
      initialDrilldown={initialDrilldown ?? undefined}
      initialAssets={(initialAssets as Asset[]) ?? undefined}
    />
  );
}
