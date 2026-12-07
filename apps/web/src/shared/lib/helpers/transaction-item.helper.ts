import { formatDisplayDate } from "@/shared/lib/helpers/date.helper";
import {
  TransactionResponse,
  TransactionSplitResponse,
} from "@/shared/lib/types/transaction.type";
import { TranslationKey } from "@/shared/lib/configs/translations.config";

export function getOrderedSplits(
  transaction: TransactionResponse,
): TransactionSplitResponse[] {
  if (!transaction.splits || transaction.splits.length < 2) {
    return [];
  }
  return [...transaction.splits].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  );
}

export function getPrimarySplitCategory(transaction: TransactionResponse) {
  const orderedSplits = getOrderedSplits(transaction);
  return orderedSplits.find((split) => split.category)?.category ?? null;
}

function collectSplitCategoryInfo(orderedSplits: TransactionSplitResponse[]) {
  const uniqueCategoryNames: string[] = [];
  let hasUncategorized = false;

  for (const split of orderedSplits) {
    const name = split.category?.name;
    if (!name) {
      hasUncategorized = true;
    } else if (!uniqueCategoryNames.includes(name)) {
      uniqueCategoryNames.push(name);
    }
  }

  return { uniqueCategoryNames, hasUncategorized };
}

function formatSplitDisplayTitle(
  orderedSplits: TransactionSplitResponse[],
  t?: (key: TranslationKey) => string,
): string {
  const { uniqueCategoryNames, hasUncategorized } =
    collectSplitCategoryInfo(orderedSplits);

  if (uniqueCategoryNames.length === 0) {
    const template = t
      ? t("splitUncategorizedItems")
      : "Uncategorized ({count} items)";
    return template.replace("{count}", String(orderedSplits.length));
  }

  const distinctBucketCount =
    uniqueCategoryNames.length + (hasUncategorized ? 1 : 0);

  if (distinctBucketCount === 1) {
    const template = t
      ? t("splitSameCategoryItems")
      : "{category} ({count} items)";
    return template
      .replace("{category}", uniqueCategoryNames[0])
      .replace("{count}", String(orderedSplits.length));
  }

  const template = t ? t("splitCategoryPlusMore") : "{category} +{count} more";
  return template
    .replace("{category}", uniqueCategoryNames[0])
    .replace("{count}", String(distinctBucketCount - 1));
}

export function getTransferDetails(
  transaction: TransactionResponse,
  currentAssetId?: string,
) {
  let isTransferIn = false;
  let isTransferOut = false;

  if (transaction.type === "TRANSFER") {
    if (!transaction.toAssetId) {
      // External transfer: always an outflow from user's assets
      isTransferOut = true;
    } else if (currentAssetId) {
      if (transaction.toAssetId === currentAssetId) {
        isTransferIn = true;
      } else if (transaction.assetId === currentAssetId) {
        isTransferOut = true;
      }
    }
  }
  return { isTransferIn, isTransferOut };
}

export function getAmountDisplayConfig(
  type: string,
  isTransferIn: boolean,
  isTransferOut: boolean,
  amount: number = 0,
) {
  const isIncome = type === "INCOME";
  const isExpense = type === "EXPENSE";
  const isAdjustment = type === "ADJUSTMENT";

  let amountColorClass = "text-primary-text";
  let amountPrefix = "";

  if (isIncome || isTransferIn || (isAdjustment && amount >= 0)) {
    amountColorClass = "text-income";
    amountPrefix = "+";
  } else if (isExpense || isTransferOut || (isAdjustment && amount < 0)) {
    amountColorClass = "text-expense";
    amountPrefix = "-";
  }

  return { amountColorClass, amountPrefix, isIncome, isExpense };
}

export function getDisplayTitle(
  transaction: TransactionResponse,
  t?: (key: TranslationKey) => string,
) {
  if (transaction.type === "TRANSFER" && !transaction.toAssetId) {
    return t ? t("transferOut") : "transfer out";
  }
  if (transaction.type === "ADJUSTMENT" || transaction.type === "TRANSFER") {
    return t
      ? t(transaction.type.toLowerCase() as TranslationKey)
      : transaction.type.toLowerCase();
  }
  const orderedSplits = getOrderedSplits(transaction);
  if (orderedSplits.length >= 2) {
    return formatSplitDisplayTitle(orderedSplits, t);
  }
  return transaction.category?.name || transaction.note || transaction.type;
}

function formatSplitSubtitle(
  orderedSplits: TransactionSplitResponse[],
  t?: (key: TranslationKey) => string,
): string | null {
  const { uniqueCategoryNames, hasUncategorized } =
    collectSplitCategoryInfo(orderedSplits);
  const uncategorizedLabel = t ? t("uncategorized") : "Uncategorized";

  if (uniqueCategoryNames.length >= 2) {
    const names = hasUncategorized
      ? [...uniqueCategoryNames, uncategorizedLabel]
      : uniqueCategoryNames;
    return names.join(", ");
  }

  const splitNotes = orderedSplits
    .map((split) => split.note?.trim())
    .filter((note): note is string => Boolean(note));

  if (splitNotes.length > 0) return splitNotes.join(", ");

  if (uniqueCategoryNames.length === 1 && hasUncategorized) {
    return `${uniqueCategoryNames[0]}, ${uncategorizedLabel}`;
  }

  return null;
}

export function getDisplaySubtitle(
  transaction: TransactionResponse,
  t?: (key: TranslationKey) => string,
): string | null {
  if (transaction.note?.trim()) return transaction.note;

  if (transaction.type === "TRANSFER" && !transaction.toAssetId) {
    return t ? t("externalAccount") : "External Account";
  }

  const orderedSplits = getOrderedSplits(transaction);
  if (orderedSplits.length < 2) return null;

  return formatSplitSubtitle(orderedSplits, t);
}

export function getTimeDisplay(
  transactionDate: string,
  locale?: string,
  t?: (key: TranslationKey) => string,
) {
  const txDate = new Date(transactionDate);
  const dateString = String(transactionDate);
  const isNoTime =
    dateString.includes("T00:00:00") ||
    (txDate.getHours() === 0 &&
      txDate.getMinutes() === 0 &&
      txDate.getSeconds() === 0);

  return formatDisplayDate(txDate, !isNoTime, locale, t);
}

export function getTimeOnly(transactionDate: string) {
  const txDate = new Date(transactionDate);
  const dateString = String(transactionDate);
  const isNoTime =
    dateString.includes("T00:00:00") ||
    (txDate.getHours() === 0 &&
      txDate.getMinutes() === 0 &&
      txDate.getSeconds() === 0);

  if (isNoTime) return null;

  return txDate.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
