import { TranslationKey } from "@/shared/lib/configs/translations.config";

export function getDiffDays(date: Date | undefined): number | null {
  if (!date) return null;
  const today = new Date();
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const startOfSelected = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );

  const diffTime = startOfSelected.getTime() - startOfToday.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

const getExactDayText = (
  diffDays: number,
  t?: (key: TranslationKey) => string,
): string | null => {
  const matches: Record<string, { key: TranslationKey; fallback: string }> = {
    "0": { key: "today", fallback: "Today" },
    "-1": { key: "yesterday", fallback: "Yesterday" },
    "1": { key: "tomorrow", fallback: "Tomorrow" },
  };
  const match = matches[diffDays.toString()];
  if (!match) return null;
  return t ? t(match.key) : match.fallback;
};

const getWeekPrefix = (
  diffDays: number,
  t?: (key: TranslationKey) => string,
): string => {
  const weeks = Math.abs(diffDays) / 7;
  const suffix = weeks > 1 ? "s" : "";
  if (t) {
    return diffDays > 0
      ? t("inWeeks").replace("{weeks}", String(weeks))
      : t("weeksAgo").replace("{weeks}", String(weeks));
  }
  return diffDays > 0
    ? `In ${weeks} week${suffix}`
    : `${weeks} week${suffix} ago`;
};

const getDayPrefix = (
  diffDays: number,
  t?: (key: TranslationKey) => string,
): string => {
  const days = Math.abs(diffDays);
  if (t) {
    return diffDays > 0
      ? t("inDays").replace("{days}", String(days))
      : t("daysAgo").replace("{days}", String(days));
  }
  return diffDays > 0 ? `In ${days} days` : `${days} days ago`;
};

const getPrefix = (
  diffDays: number,
  t?: (key: TranslationKey) => string,
): string => {
  const exactText = getExactDayText(diffDays, t);
  if (exactText) return exactText;

  if (diffDays % 7 === 0) return getWeekPrefix(diffDays, t);

  return getDayPrefix(diffDays, t);
};

export function formatDisplayDate(
  date: Date | undefined,
  includeTime: boolean = false,
  locale: string = "en-US",
  t?: (key: TranslationKey) => string,
): string {
  const diffDays = getDiffDays(date);
  if (diffDays === null || !date) return "";

  const prefix = getPrefix(diffDays, t);

  const dateStr = `${String(date.getDate()).padStart(2, "0")} ${date.toLocaleString(locale, { month: "short" })} ${locale === "th-TH" ? String(date.getFullYear() + 543).slice(-2) : String(date.getFullYear()).slice(-2)}`;
  const displayStr = prefix ? `${prefix}, ${dateStr}` : dateStr;

  if (includeTime) {
    const timeStr = date.toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${displayStr} ${timeStr}`;
  }

  return displayStr;
}

export function updatePresetDate(daysToAdd: number, baseDate?: Date): Date {
  const newDate = new Date();
  newDate.setDate(newDate.getDate() + daysToAdd);
  if (baseDate) {
    newDate.setHours(baseDate.getHours(), baseDate.getMinutes(), 0, 0);
  }
  return newDate;
}

export function getCurrentPeriod(
  date: Date = new Date(),
  timeZone: string = "Asia/Bangkok",
): {
  month: number;
  year: number;
} {
  const month = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "numeric",
    }).format(date),
  );
  const year = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
    }).format(date),
  );
  return { month, year };
}

export function resolveSelectableYears(
  selectedYear: number,
  providedYears?: number[],
  maxYear?: number,
): number[] {
  const cap = maxYear ?? Math.max(new Date().getFullYear(), selectedYear);
  const base =
    providedYears && providedYears.length > 0
      ? providedYears
      : Array.from({ length: 6 }, (_, i) => cap - i);
  const yearSet = new Set<number>([...base, cap, selectedYear]);
  return Array.from(yearSet)
    .filter((y) => (maxYear === undefined ? true : y <= maxYear))
    .sort((a, b) => b - a);
}

export function isMonthSelectable(
  monthNumber: number,
  targetYear: number,
  monthsByYear?: Record<number, number[]>,
  maxPeriod?: { month: number; year: number },
): boolean {
  if (monthsByYear !== undefined) {
    return (monthsByYear[targetYear] ?? []).includes(monthNumber);
  }
  if (maxPeriod !== undefined) {
    return (
      targetYear < maxPeriod.year ||
      (targetYear === maxPeriod.year && monthNumber <= maxPeriod.month)
    );
  }
  return true;
}
