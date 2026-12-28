import { PieChart, Pie, ResponsiveContainer } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/shared/components/ui/chart";
import { CategoryBreakdownItem } from "../schemas/analytics.response.schema";
import { formatCurrency } from "@/shared/lib/utils/currency.util";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { formatPercentage } from "../helpers/analytics.helper";
import { CategoryBreakdownChartLabel } from "./CategoryBreakdownChartLabel";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface CategoryBreakdownChartProps {
  data: CategoryBreakdownItem[];
  totalAmount: number;
  period?: AnalyticsPeriod;
}

export const CategoryBreakdownChart = ({
  data,
  totalAmount,
  period = "month",
}: CategoryBreakdownChartProps) => {
  const { t } = useTranslation();

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-80 text-secondary-text">
        {period === "year"
          ? t("noTransactionsThisYear")
          : t("noTransactionsThisMonth")}
      </div>
    );
  }

  // shadcn chart config is required but we use custom colors from data
  const chartConfig = {
    amount: {
      label: "Amount",
    },
  };

  const chartData = data.map((entry, index) => ({
    ...entry,
    fill: entry.categoryColor || `var(--chart-${(index % 5) + 1})`,
  }));

  return (
    <div className="h-50 relative">
      <ChartContainer config={chartConfig} className="h-full w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={80}
              paddingAngle={2}
              minAngle={10}
              dataKey="totalAmount"
              nameKey="categoryName"
              stroke="none"
              labelLine={false}
              label={<CategoryBreakdownChartLabel />}
              animationDuration={300}
              animationEasing="ease-out"
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  hideLabel
                  nameKey="categoryName"
                  formatter={(value, name, item) => {
                    const payload = item.payload as
                      (CategoryBreakdownItem & { fill?: string }) | undefined;
                    const dotColor = payload?.fill || item.color;
                    return (
                      <div className="flex w-full items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-xs"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate font-medium text-primary-text">
                            {payload?.categoryName || String(name)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          <span className="font-semibold text-primary-text">
                            {formatCurrency(value as number)}
                          </span>
                          {typeof payload?.percentage === "number" && (
                            <span className="text-secondary-text">
                              ({formatPercentage(payload.percentage)}%)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
              }
            />
          </PieChart>
        </ResponsiveContainer>
      </ChartContainer>

      {/* Center Total Amount */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-xs text-secondary-text">{t("totalLabel")}</span>
        <span className="text-lg font-bold text-primary-text">
          {formatCurrency(totalAmount)}
        </span>
      </div>
    </div>
  );
};
