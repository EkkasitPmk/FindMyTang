import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getDrilldownApi } from "../services/drilldown.service";
import { useGuestStore } from "@/shared/lib/storages/guest.storage";
import type { DrilldownResponse } from "../schemas/analytics.response.schema";
import type { AnalyticsPeriod } from "../types/analytics.type";

export const useDrilldown = (
  categoryId: string,
  month: number,
  year: number,
  options?: {
    initialData?: DrilldownResponse;
    period?: AnalyticsPeriod;
  },
) => {
  const isGuest = useGuestStore((state) => state.isGuest);
  const period = options?.period ?? "month";

  return useQuery({
    // Keep isGuest as the trailing key element for sync.helper guest query detection.
    queryKey: [
      "analytics",
      "drilldown",
      categoryId,
      period,
      period === "year" ? null : month,
      year,
      isGuest,
    ],
    queryFn: () => getDrilldownApi(categoryId, month, year, period),
    placeholderData: keepPreviousData,
    initialData: isGuest ? undefined : options?.initialData,
    staleTime: !isGuest && options?.initialData ? 30_000 : 0,
  });
};
