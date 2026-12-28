export type AnalyticsPeriod = "month" | "year";
export type ReportBreakdownType = "EXPENSE" | "INCOME" | "TRANSFER";

export interface LocalCategoryAllocation {
  categoryId: string | null;
  amount: number;
  note: string | null;
}

export interface LocalMatchedCategorySummary {
  amount: number;
  note: string | null;
  isSplit: boolean;
  totalAmount?: number;
}
