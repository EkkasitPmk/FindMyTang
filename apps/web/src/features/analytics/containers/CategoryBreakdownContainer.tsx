"use client";
import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useCategoryBreakdown } from "../hooks/analytics.hook";
import { useAvailableDatesQuery } from "@/features/transactions/hooks/transaction.hook";
import { PeriodSelector } from "@/shared/components/customs/PeriodSelector";
import { TransactionSummary } from "@/shared/components/customs/TransactionSummary";
import { CategoryBreakdownChart } from "../components/CategoryBreakdownChart";
import { CategoryList } from "../components/CategoryList";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContents,
  TabsContent,
} from "@/shared/components/animate-ui/components/animate/tabs";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { getCurrentPeriod } from "@/shared/lib/helpers/date.helper";
import {
  buildReportHref,
  findAdjacentMonthPeriod,
  findAdjacentYear,
  parseAvailablePeriods,
  resolveMonthForYear,
} from "../helpers/analytics.helper";
import type { CategoryBreakdownResponse } from "../schemas/analytics.response.schema";
import type {
  AnalyticsPeriod,
  ReportBreakdownType,
} from "../types/analytics.type";

export const CategoryBreakdownContainer = ({
  initialData,
  initialPeriod,
  initialMonth,
  initialYear,
  initialType,
}: Readonly<{
  initialData?: CategoryBreakdownResponse;
  initialPeriod?: AnalyticsPeriod;
  initialMonth?: number;
  initialYear?: number;
  initialType?: ReportBreakdownType;
}>) => {
  const { t } = useTranslation();
  const pathname = usePathname();
  const currentPeriod = getCurrentPeriod();
  const resolvedInitialPeriod = initialPeriod ?? "month";
  const resolvedInitialMonth = initialMonth ?? currentPeriod.month;
  const resolvedInitialYear = initialYear ?? currentPeriod.year;
  const resolvedInitialType = initialType ?? "EXPENSE";

  const [period, setPeriod] = useState<AnalyticsPeriod>(resolvedInitialPeriod);
  const [month, setMonth] = useState(resolvedInitialMonth);
  const [year, setYear] = useState(resolvedInitialYear);
  const [type, setType] = useState<ReportBreakdownType>(resolvedInitialType);

  const matchesInitial =
    period === resolvedInitialPeriod &&
    type === resolvedInitialType &&
    year === resolvedInitialYear &&
    (period === "year" || month === resolvedInitialMonth);

  const { data, isLoading } = useCategoryBreakdown(month, year, type, {
    period,
    initialData: matchesInitial ? initialData : undefined,
  });
  const { data: availableDates } = useAvailableDatesQuery(undefined, false, {
    enabled: true,
  });
  const availablePeriods = useMemo(
    () => parseAvailablePeriods(availableDates),
    [availableDates],
  );

  const prevYearTarget = findAdjacentYear(availablePeriods.years, year, "prev");
  const nextYearTarget = findAdjacentYear(availablePeriods.years, year, "next");
  const prevMonthTarget = findAdjacentMonthPeriod(
    availablePeriods.monthPeriods,
    { year, month },
    "prev",
  );
  const nextMonthTarget = findAdjacentMonthPeriod(
    availablePeriods.monthPeriods,
    { year, month },
    "next",
  );

  const syncUrl = (
    nextPeriod: AnalyticsPeriod,
    nextMonth: number,
    nextYear: number,
    nextType: ReportBreakdownType,
  ) => {
    if (typeof window === "undefined") return;
    const nextHref = buildReportHref(
      pathname,
      nextPeriod,
      nextMonth,
      nextYear,
      nextType,
      currentPeriod,
    );
    window.history.replaceState(window.history.state, "", nextHref);
  };

  const handlePeriodChange = (nextPeriod: AnalyticsPeriod) => {
    if (nextPeriod === period) return;
    const resolvedMonth =
      nextPeriod === "month"
        ? resolveMonthForYear(year, month, availablePeriods.monthsByYear)
        : month;
    const nextMonth =
      nextPeriod === "month" &&
      year === currentPeriod.year &&
      resolvedMonth > currentPeriod.month
        ? currentPeriod.month
        : resolvedMonth;
    setPeriod(nextPeriod);
    if (nextMonth !== month) setMonth(nextMonth);
    syncUrl(nextPeriod, nextMonth, year, type);
  };

  const handlePrev = () => {
    if (period === "year") {
      if (prevYearTarget === null) return;
      setYear(prevYearTarget);
      syncUrl(period, month, prevYearTarget, type);
      return;
    }

    if (!prevMonthTarget) return;
    setMonth(prevMonthTarget.month);
    setYear(prevMonthTarget.year);
    syncUrl(period, prevMonthTarget.month, prevMonthTarget.year, type);
  };

  const handleNext = () => {
    if (period === "year") {
      if (nextYearTarget === null) return;
      setYear(nextYearTarget);
      syncUrl(period, month, nextYearTarget, type);
      return;
    }

    if (!nextMonthTarget) return;
    setMonth(nextMonthTarget.month);
    setYear(nextMonthTarget.year);
    syncUrl(period, nextMonthTarget.month, nextMonthTarget.year, type);
  };

  const handleTypeChange = (val: string) => {
    const nextType = val as ReportBreakdownType;
    setType(nextType);
    syncUrl(period, month, year, nextType);
  };

  const handleSelectPeriod = (nextMonth: number, nextYear: number) => {
    const validMonths = availablePeriods.monthsByYear[nextYear] ?? [];
    if (!validMonths.includes(nextMonth)) return;
    setMonth(nextMonth);
    setYear(nextYear);
    syncUrl(period, nextMonth, nextYear, type);
  };

  const handleSelectYear = (nextYear: number) => {
    if (!availablePeriods.years.includes(nextYear)) return;
    const nextMonth =
      period === "month"
        ? resolveMonthForYear(nextYear, month, availablePeriods.monthsByYear)
        : month;
    setYear(nextYear);
    if (nextMonth !== month) setMonth(nextMonth);
    syncUrl(period, nextMonth, nextYear, type);
  };

  const disablePrev =
    period === "year" ? prevYearTarget === null : prevMonthTarget === null;
  const disableNext =
    period === "year" ? nextYearTarget === null : nextMonthTarget === null;

  let totalAmount = 0;
  if (data) {
    if (type === "EXPENSE") totalAmount = data.summary.expense || 0;
    else if (type === "INCOME") totalAmount = data.summary.income || 0;
    else
      totalAmount = (data.summary.transfer || 0) + (data.summary.adjust || 0);
  }

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full rounded-none" />
          <div className="px-4">
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <Skeleton className="h-52 w-full rounded-none" />
          <div className="space-y-1 px-4">
            <Skeleton className="h-4 w-30 rounded-xl" />
            <Skeleton className="h-15 w-full rounded-xl" />
            <Skeleton className="h-15 w-full rounded-xl" />
            <Skeleton className="h-15 w-full rounded-xl" />
          </div>
        </div>
      );
    }

    if (!data) return null;

    return (
      <>
        <div className="mb-3">
          <TransactionSummary
            className="border-b-0 shadow-none"
            income={data.summary.income || 0}
            expense={data.summary.expense || 0}
            transfer={data.summary.transfer || 0}
            adjustment={data.summary.adjust || 0}
            net={data.summary.net || 0}
          />
        </div>

        <Tabs value={type} onValueChange={handleTypeChange} className="gap-1">
          <div className="m-0 px-4 relative z-10">
            <TabsList className="w-full">
              <TabsTrigger value="EXPENSE">{t("expense")}</TabsTrigger>
              <TabsTrigger value="INCOME">{t("income")}</TabsTrigger>
              <TabsTrigger value="TRANSFER">{t("transfer")}</TabsTrigger>
            </TabsList>
          </div>

          <TabsContents className="mt-3">
            {(["EXPENSE", "INCOME", "TRANSFER"] as const).map((tVal) => (
              <TabsContent key={tVal} value={tVal} className="space-y-2">
                <CategoryBreakdownChart
                  data={data.breakdown}
                  totalAmount={totalAmount}
                  period={period}
                />

                <CategoryList
                  data={data.breakdown}
                  month={month}
                  year={year}
                  type={tVal}
                  period={period}
                />
              </TabsContent>
            ))}
          </TabsContents>
        </Tabs>
      </>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto hide-scrollbar space-y-3">
      <div className="px-4 relative z-10 flex items-center gap-2">
        <Tabs
          value={period}
          onValueChange={(val) => handlePeriodChange(val as AnalyticsPeriod)}
          className="shrink-0 gap-0"
        >
          <TabsList aria-label={t("period")}>
            <TabsTrigger value="month" className="px-2.5">
              {t("monthLabel")}
            </TabsTrigger>
            <TabsTrigger value="year" className="px-2.5">
              {t("yearLabel")}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <PeriodSelector
          className="flex-1 min-w-0 px-2 sm:px-3 h-10"
          mode={period}
          month={month}
          year={year}
          onPrev={handlePrev}
          onNext={handleNext}
          onSelectPeriod={handleSelectPeriod}
          onSelectYear={handleSelectYear}
          years={availablePeriods.years}
          monthsByYear={availablePeriods.monthsByYear}
          disablePrev={disablePrev}
          disableNext={disableNext}
        />
      </div>

      {renderContent()}
    </div>
  );
};
