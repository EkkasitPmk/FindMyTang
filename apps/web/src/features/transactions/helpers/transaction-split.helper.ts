import type {
  CreateTransactionSplitInput,
  TransactionSplitResponse,
} from "@/shared/lib/types/transaction.type";
import {
  convertAmountToDigits,
  convertDigitsToAmount,
  parseAmountDigits,
} from "@/shared/lib/utils/currency.util";
import type {
  SplitBalanceSummary,
  SplitDraftItem,
  SplitValidationErrorKey,
} from "../types/transactions.type";

export const MIN_SPLIT_ITEMS = 2;
export const MAX_SPLIT_ITEMS = 50;

export const toSplitSatang = (amount: number): number =>
  Math.round(Number(amount) * 100);

export const toSplitAmountDigits = (amount: number): string => {
  if (!Number.isFinite(amount) || amount <= 0) return "";
  return parseAmountDigits(convertAmountToDigits(amount));
};

export const calculateSplitBalance = (
  rows: SplitDraftItem[],
  targetTotal: number,
): SplitBalanceSummary => {
  const totalSplitSatang = rows.reduce(
    (sum, row) =>
      sum +
      toSplitSatang(convertDigitsToAmount(parseAmountDigits(row.amountDigits))),
    0,
  );
  const safeTarget =
    Number.isFinite(targetTotal) && targetTotal > 0 ? targetTotal : 0;
  const targetTotalSatang = toSplitSatang(safeTarget);
  const diffSatang = targetTotalSatang - totalSplitSatang;

  return {
    totalSplitSatang,
    targetTotalSatang,
    diffSatang,
    totalSplitAmount: totalSplitSatang / 100,
    targetTotalAmount: targetTotalSatang / 100,
    remainingAmount: diffSatang > 0 ? diffSatang / 100 : 0,
    excessAmount: diffSatang < 0 ? Math.abs(diffSatang) / 100 : 0,
    isBalanced: targetTotalSatang > 0 && diffSatang === 0,
  };
};

export const createEmptySplitRow = (
  id: string,
  categoryId = "",
): SplitDraftItem => ({
  id,
  categoryId,
  amountDigits: "",
  note: "",
});

export const buildInitialSplitRows = (params: {
  existingSplits?: TransactionSplitResponse[];
  fallbackCategoryId?: string;
  secondCategoryId?: string;
  createId: () => string;
}): SplitDraftItem[] => {
  const { existingSplits, fallbackCategoryId, secondCategoryId, createId } =
    params;

  if (existingSplits && existingSplits.length >= MIN_SPLIT_ITEMS) {
    return [...existingSplits]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((split) => ({
        id: split.id || createId(),
        categoryId: split.categoryId ?? "",
        amountDigits: toSplitAmountDigits(split.amount),
        note: split.note ?? "",
      }));
  }

  return [
    createEmptySplitRow(createId(), fallbackCategoryId ?? ""),
    createEmptySplitRow(createId(), secondCategoryId ?? ""),
  ];
};

export const toCreateTransactionSplitInputs = (
  rows: SplitDraftItem[],
): CreateTransactionSplitInput[] =>
  rows.map((row, index) => {
    const trimmedNote = row.note.trim();
    return {
      categoryId: row.categoryId,
      amount: convertDigitsToAmount(parseAmountDigits(row.amountDigits)),
      ...(trimmedNote ? { note: trimmedNote } : {}),
      displayOrder: index,
    };
  });

export const validateSplitRows = (
  rows: SplitDraftItem[],
  totalAmount: number,
): SplitValidationErrorKey | null => {
  if (rows.length < MIN_SPLIT_ITEMS) return "errSplitMinItems";
  if (rows.length > MAX_SPLIT_ITEMS) return "errSplitMaxItems";

  for (const row of rows) {
    if (!row.categoryId) return "errSplitSelectCategory";
    if (convertDigitsToAmount(parseAmountDigits(row.amountDigits)) <= 0) {
      return "errSplitInvalidAmount";
    }
  }

  const balance = calculateSplitBalance(rows, totalAmount);
  if (!balance.isBalanced) return "errSplitTotalMismatch";

  return null;
};
