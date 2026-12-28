import { CategoryBreakdownItem } from "../schemas/analytics.response.schema";
import { formatCurrency } from "@/shared/lib/utils/currency.util";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { TransactionIcon } from "@/shared/components/customs/TransactionIcon";
import {
  TransactionResponse,
  TransactionType,
} from "@/shared/lib/types/transaction.type";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { formatPercentage } from "../helpers/analytics.helper";
import type { AnalyticsPeriod } from "../types/analytics.type";

interface CategoryListProps {
  data: CategoryBreakdownItem[];
  month: number;
  year: number;
  type?: "EXPENSE" | "INCOME" | "TRANSFER" | "ADJUSTMENT";
  period?: AnalyticsPeriod;
}

export const CategoryList = ({
  data,
  month,
  year,
  type = "EXPENSE",
  period = "month",
}: CategoryListProps) => {
  const { t } = useTranslation();

  if (data.length === 0) return null;

  return (
    <div className="space-y-1 px-4 pb-20">
      <p className="text-primary-text text-base">{t("categoryList")}</p>
      {data.map((item, index) => {
        const color = item.categoryColor || `var(--chart-${(index % 5) + 1})`;

        let itemType: TransactionType = type;
        if (item.categoryId === "uncategorized_transfer") itemType = "TRANSFER";
        else if (item.categoryId === "uncategorized_adjustment")
          itemType = "ADJUSTMENT";

        const href =
          period === "year"
            ? `/analytics/category/${item.categoryId}?period=year&year=${year}`
            : `/analytics/category/${item.categoryId}?month=${month}&year=${year}`;

        return (
          <Link
            key={item.categoryId}
            href={href}
            className="flex items-center justify-between px-3 py-2 bg-surface rounded-xl border border-border transition-colors"
          >
            <div className="flex items-center gap-3">
              <TransactionIcon
                transaction={
                  {
                    type: itemType,
                    category: {
                      id: item.categoryId,
                      name: item.categoryName,
                      icon: item.categoryIcon,
                      color: color,
                    },
                  } as TransactionResponse
                }
              />
              <div>
                <p className="text-[0.9375rem] font-medium text-primary-text">
                  {item.categoryName}
                </p>
                <p className="text-[0.75rem] text-secondary-text tabular-nums">
                  {formatPercentage(item.percentage)}% • {item.transactionCount}{" "}
                  {t("items")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[0.9375rem] text-primary-text">
                {formatCurrency(item.totalAmount)}
              </span>
              <ChevronRight className="w-4 h-4 text-disabled-text" />
            </div>
          </Link>
        );
      })}
    </div>
  );
};
