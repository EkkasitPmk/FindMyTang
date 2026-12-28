"use client";
import { useMemo, useState } from "react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/animate-ui/components/radix/dropdown-menu";
import { DropdownMenuContent as DropdownMenuContentPrimitive } from "@/shared/components/animate-ui/primitives/radix/dropdown-menu";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { th, enUS } from "date-fns/locale";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import {
  isMonthSelectable,
  resolveSelectableYears,
} from "@/shared/lib/helpers/date.helper";
import { cn } from "@/shared/lib/utils/core.util";

interface PeriodSelectorProps {
  mode: "month" | "year";
  month?: number; // 1-12
  year: number;
  onPrev: () => void;
  onNext: () => void;
  onSelectPeriod?: (month: number, year: number) => void;
  onSelectMonth?: (month: number) => void;
  onSelectYear?: (year: number) => void;
  years?: number[];
  monthsByYear?: Record<number, number[]>;
  maxPeriod?: { month: number; year: number };
  disablePrev?: boolean;
  disableNext?: boolean;
  className?: string;
}

export const PeriodSelector = ({
  mode,
  month = 1,
  year,
  onPrev,
  onNext,
  onSelectPeriod,
  onSelectMonth,
  onSelectYear,
  years,
  monthsByYear,
  maxPeriod,
  disablePrev = false,
  disableNext = false,
  className,
}: PeriodSelectorProps) => {
  const { t, currentLanguage } = useTranslation();
  const dateLocale = currentLanguage === "th" ? th : enUS;
  const date = new Date(year, month - 1, 1);

  const [isOpen, setIsOpen] = useState(false);
  const [browseYear, setBrowseYear] = useState(year);

  const shortMonths = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        monthNumber: i + 1,
        label: format(new Date(2000, i, 1), "MMM", { locale: dateLocale }),
      })),
    [dateLocale],
  );

  const selectableYears = useMemo(() => {
    if (years !== undefined) {
      return Array.from(new Set(years))
        .filter((y) => (maxPeriod ? y <= maxPeriod.year : true))
        .sort((a, b) => b - a);
    }
    return resolveSelectableYears(year, undefined, maxPeriod?.year);
  }, [year, years, maxPeriod]);

  const handleOpenChange = (open: boolean) => {
    if (open) {
      const initialYear =
        selectableYears.includes(year) || selectableYears.length === 0
          ? year
          : selectableYears[0];
      setBrowseYear(initialYear);
    }
    setIsOpen(open);
  };

  const canSelectMonth = Boolean(onSelectPeriod || onSelectMonth);
  const canSelectYear = Boolean(onSelectYear);
  const canOpenPicker =
    mode === "month"
      ? canSelectMonth && selectableYears.length > 0
      : canSelectYear && selectableYears.length > 0;

  const shortMonthLabel = format(date, "MMM yyyy", { locale: dateLocale });
  const fullMonthLabel = format(date, "MMMM yyyy", { locale: dateLocale });
  const yearOnlyLabel = `${t("yearLabel")} ${year}`;

  const renderLabelText = () => {
    if (mode === "year") {
      return <span className="truncate">{yearOnlyLabel}</span>;
    }
    return (
      <>
        <span className="sm:hidden truncate">{shortMonthLabel}</span>
        <span className="hidden sm:inline truncate">{fullMonthLabel}</span>
      </>
    );
  };

  const handleMonthPick = (monthNumber: number) => {
    if (onSelectPeriod) {
      onSelectPeriod(monthNumber, browseYear);
    } else {
      if (browseYear !== year) onSelectYear?.(browseYear);
      onSelectMonth?.(monthNumber);
    }
    setIsOpen(false);
  };

  const renderCenterControl = () => {
    if (!canOpenPicker) {
      return (
        <span className="font-semibold text-sm sm:text-[0.9375rem] truncate px-1 text-primary-text">
          {renderLabelText()}
        </span>
      );
    }

    return (
      <DropdownMenu open={isOpen} onOpenChange={handleOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="unstyled"
            hoverScale={1}
            tapScale={0.98}
            className={cn(
              "inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-sm sm:text-[0.9375rem] font-semibold transition-colors cursor-pointer outline-none min-w-0",
              isOpen
                ? "text-primary bg-primary-light"
                : "text-primary-text hover:bg-surface-secondary",
            )}
          >
            {renderLabelText()}
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-secondary-text transition-transform duration-200",
                isOpen && "-rotate-180 text-primary",
              )}
            />
          </Button>
        </DropdownMenuTrigger>

        {mode === "year" ? (
          <DropdownMenuContent
            align="center"
            sideOffset={8}
            transition={{ duration: 0.12, ease: "easeOut" }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="min-w-28 max-h-64 overflow-y-auto p-1 rounded-xl shadow-lg border border-border bg-surface z-50"
          >
            <DropdownMenuGroup>
              {selectableYears.map((y) => {
                const isSelected = y === year;
                return (
                  <DropdownMenuItem
                    key={y}
                    onSelect={() => {
                      onSelectYear?.(y);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "w-full justify-center px-3 py-1.5 text-sm cursor-pointer rounded-lg my-0.5 tabular-nums",
                      isSelected
                        ? "text-primary font-semibold bg-primary-light/60"
                        : "text-primary-text",
                    )}
                  >
                    {t("yearLabel")} {y}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        ) : (
          <DropdownMenuContentPrimitive
            align="center"
            sideOffset={8}
            transition={{ duration: 0.12, ease: "easeOut" }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="bg-surface text-primary-text z-50 w-60 rounded-xl border border-border p-2.5 shadow-lg outline-none"
          >
            <div className="flex items-center gap-1 overflow-x-auto hide-scrollbar pb-2 mb-2 border-b border-border">
              {selectableYears.map((y) => {
                const isActiveYear = y === browseYear;
                return (
                  <Button
                    key={y}
                    variant="unstyled"
                    type="button"
                    hoverScale={1}
                    tapScale={0.97}
                    onClick={() => setBrowseYear(y)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums shrink-0 transition-colors cursor-pointer",
                      isActiveYear
                        ? "bg-primary text-white font-semibold"
                        : "bg-surface-secondary text-secondary-text hover:text-primary-text",
                    )}
                  >
                    {y}
                  </Button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {shortMonths.map(({ monthNumber, label }) => {
                const isSelected = browseYear === year && monthNumber === month;
                const selectable = isMonthSelectable(
                  monthNumber,
                  browseYear,
                  monthsByYear,
                  maxPeriod,
                );

                return (
                  <Button
                    key={monthNumber}
                    variant="unstyled"
                    type="button"
                    disabled={!selectable}
                    hoverScale={1}
                    tapScale={0.97}
                    onClick={() => handleMonthPick(monthNumber)}
                    className={cn(
                      "h-8 rounded-lg text-xs font-medium transition-colors flex items-center justify-center",
                      !selectable &&
                        "text-disabled-text opacity-40 cursor-not-allowed",
                      selectable &&
                        !isSelected &&
                        "text-primary-text hover:bg-surface-secondary cursor-pointer",
                      isSelected &&
                        "bg-primary-light text-primary font-semibold border border-primary/30 cursor-pointer",
                    )}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </DropdownMenuContentPrimitive>
        )}
      </DropdownMenu>
    );
  };

  return (
    <div
      className={cn(
        "flex items-center justify-between px-3 py-1 bg-surface rounded-xl border border-border",
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        onClick={onPrev}
        className="h-8 w-8 shrink-0 rounded-full"
        disabled={disablePrev}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <div className="flex items-center justify-center min-w-0 flex-1 px-1">
        {renderCenterControl()}
      </div>

      <Button
        variant="ghost"
        size="icon"
        onClick={onNext}
        className="h-8 w-8 shrink-0 rounded-full"
        disabled={disableNext}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
};
