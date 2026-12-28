import { DrilldownSummary as IDrilldownSummary } from "../schemas/analytics.response.schema";
import { formatCurrency } from "@/shared/lib/utils/currency.util";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { th, enUS } from "date-fns/locale";
import { getCurrentPeriod } from "@/shared/lib/helpers/date.helper";
import { resolveSummaryLabels } from "../helpers/drilldown.helper";
import { formatPercentage } from "../helpers/analytics.helper";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface DrilldownSummaryProps {
  summary: IDrilldownSummary;
  color: string;
  month?: number;
  year?: number;
  period?: AnalyticsPeriod;
}

export const DrilldownSummary = ({
  summary,
  color,
  month,
  year,
  period = "month",
}: DrilldownSummaryProps) => {
  const { t, currentLanguage } = useTranslation();
  const dateLocale = currentLanguage === "th" ? th : enUS;
  const isUp = summary.percentageChange > 0;
  const currentPeriod = getCurrentPeriod();

  const { currentLabel, currentBarLabel, prevBarLabel, compareLabel } =
    resolveSummaryLabels(period, month, year, currentPeriod, t, dateLocale);

  const maxAmount = Math.max(summary.currentMonth, summary.previousMonth, 1);
  const currentBarWidth = Math.max(
    10,
    Math.min(100, (summary.currentMonth / maxAmount) * 100),
  );
  const prevBarWidth = Math.max(
    10,
    Math.min(100, (summary.previousMonth / maxAmount) * 100),
  );

  return (
    <div className="bg-surface rounded-xl border border-border px-4 py-3">
      <div className="text-sm text-secondary-text font-medium capitalize">
        {currentLabel}
      </div>
      <div className="text-3xl font-bold tabular-nums" style={{ color }}>
        {formatCurrency(summary.currentMonth)}
      </div>
      <div className="text-sm text-secondary-text tabular-nums">
        {formatPercentage(summary.percentageOfTotal)}% {t("ofTotal")}
      </div>

      <div
        className={`inline-flex my-2 items-center px-2 py-1 rounded-md text-xs font-medium tabular-nums ${isUp ? "bg-expense-light text-expense" : "bg-income-light text-income"}`}
      >
        {isUp ? "↑" : "↓"}{" "}
        {formatPercentage(Math.abs(summary.percentageChange))}% {compareLabel}
      </div>

      <div className="flex h-6 w-full gap-1">
        <div
          className="h-full rounded-md transition-all"
          style={{
            backgroundColor: color,
            width: `${currentBarWidth}%`,
          }}
          title={`${currentBarLabel}: ${formatCurrency(summary.currentMonth)}`}
        />
        <div
          className="h-full bg-surface-secondary rounded-md transition-all"
          style={{
            width: `${prevBarWidth}%`,
          }}
          title={`${prevBarLabel}: ${formatCurrency(summary.previousMonth)}`}
        />
      </div>
      <div className="flex justify-between text-[0.6875rem] text-secondary-text px-1 mt-1 tabular-nums">
        <span>{currentBarLabel}</span>
        <span>
          {prevBarLabel}: {formatCurrency(summary.previousMonth)}
        </span>
      </div>
    </div>
  );
};
