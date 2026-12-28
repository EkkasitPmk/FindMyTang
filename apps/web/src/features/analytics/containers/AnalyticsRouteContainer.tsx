import { cookies } from "next/headers";
import { getCurrentPeriod } from "@/shared/lib/helpers/date.helper";
import AnalyticsContainer from "./AnalyticsContainer";
import { getCategoryBreakdownServer } from "../services/analytics.server";
import type {
  AnalyticsPeriod,
  ReportBreakdownType,
} from "../types/analytics.type";

export default async function AnalyticsRouteContainer({
  initialPeriod,
  initialMonth,
  initialYear,
  initialType,
}: Readonly<{
  initialPeriod?: AnalyticsPeriod;
  initialMonth?: number;
  initialYear?: number;
  initialType?: ReportBreakdownType;
}>) {
  const currentPeriod = getCurrentPeriod();
  const period = initialPeriod ?? "month";
  const month = initialMonth ?? currentPeriod.month;
  const year = initialYear ?? currentPeriod.year;
  const type = initialType ?? "EXPENSE";

  const cookieStore = await cookies();
  const isCandidateAuth =
    cookieStore.has("access_token") || cookieStore.has("refresh_token");

  if (!isCandidateAuth) {
    return (
      <AnalyticsContainer
        initialPeriod={period}
        initialMonth={month}
        initialYear={year}
        initialType={type}
      />
    );
  }

  const initialCategoryBreakdown = await getCategoryBreakdownServer(
    month,
    year,
    type,
    period,
  );

  return (
    <AnalyticsContainer
      initialCategoryBreakdown={initialCategoryBreakdown ?? undefined}
      initialPeriod={period}
      initialMonth={month}
      initialYear={year}
      initialType={type}
    />
  );
}
