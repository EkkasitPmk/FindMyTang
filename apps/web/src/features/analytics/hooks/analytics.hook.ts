import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getCategoryBreakdownApi } from "../services/analytics.service";
import { useGuestStore } from "@/shared/lib/storages/guest.storage";
import type { CategoryBreakdownResponse } from "../schemas/analytics.response.schema";
import type { AnalyticsPeriod } from "../types/analytics.type";

export const useCategoryBreakdown = (
  month: number,
  year: number,
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "ADJUSTMENT" = "EXPENSE",
  options?: {
    initialData?: CategoryBreakdownResponse;
    period?: AnalyticsPeriod;
  },
) => {
  const isGuest = useGuestStore((state) => state.isGuest);
  const period = options?.period ?? "month";

  return useQuery({
    // Keep isGuest as the trailing key element for sync.helper guest query detection.
    queryKey: [
      "analytics",
      "category-breakdown",
      period,
      period === "year" ? null : month,
      year,
      type,
      isGuest,
    ],
    queryFn: () => getCategoryBreakdownApi(month, year, type, period),
    placeholderData: keepPreviousData,
    initialData: isGuest ? undefined : options?.initialData,
    staleTime: !isGuest && options?.initialData ? 30_000 : 0,
  });
};
