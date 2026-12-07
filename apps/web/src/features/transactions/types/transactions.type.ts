export interface SplitDraftItem {
  id: string;
  categoryId: string;
  amountDigits: string;
  note: string;
}

export interface SplitBalanceSummary {
  totalSplitSatang: number;
  targetTotalSatang: number;
  diffSatang: number;
  totalSplitAmount: number;
  targetTotalAmount: number;
  remainingAmount: number;
  excessAmount: number;
  isBalanced: boolean;
}

export interface SplitDraftSnapshot {
  rows: SplitDraftItem[];
  isManualTotal: boolean;
}

export type SplitValidationErrorKey =
  | "errSplitMinItems"
  | "errSplitMaxItems"
  | "errSplitSelectCategory"
  | "errSplitInvalidAmount"
  | "errSplitTotalMismatch";
