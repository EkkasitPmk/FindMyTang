import { UseMutationResult } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { CreateTransactionFormValues } from "../schemas/transaction.form.schema";
import {
  TransactionResponse,
  TransactionType,
  UpdateTransactionRequest,
  CreateTransactionPayload,
} from "@/shared/lib/types/transaction.type";
import { ApiErrorResponse } from "@/shared/lib/types/api.type";
import { CategoryType } from "@/shared/lib/types/category.type";
import { TranslationKey } from "@/shared/lib/configs/translations.config";
import { ModalState } from "@/shared/lib/hooks/useModalState.hook";
import type { SplitDraftItem } from "../types/transactions.type";
import {
  MAX_SPLIT_ITEMS,
  toCreateTransactionSplitInputs,
  validateSplitRows,
} from "./transaction-split.helper";

const TRANSACTION_TYPE_LABEL_KEYS: Record<string, string> = {
  expense: "expense",
  income: "income",
  transfer: "transfer",
  adjustment: "adjustment",
};

export function getTypeLabel(
  type: string,
  t: (key: TranslationKey) => string,
): string {
  const lower = type.toLowerCase();
  const key = TRANSACTION_TYPE_LABEL_KEYS[lower];
  return key ? t(key as TranslationKey) : lower;
}

export function parseErrorMessage(
  err: AxiosError<ApiErrorResponse>,
  fallback: string,
): string {
  const msg = err.response?.data?.message;
  if (Array.isArray(msg)) return msg[0];
  return msg || fallback;
}

export function checkIsLoading(
  isPending: boolean,
  isFetching: boolean,
): boolean {
  return isPending || isFetching;
}

export function checkIsTxLoading(
  editId: string | null,
  isPending: boolean,
): boolean {
  return Boolean(editId) && isPending;
}

export function checkIsSubmitting(
  createPending: boolean,
  updatePending: boolean,
  deletePending: boolean,
): boolean {
  return createPending || updatePending || deletePending;
}

export function isCategoryType(type: TransactionType): boolean {
  return type === "EXPENSE" || type === "INCOME";
}

export function getLoadingModalProps(
  modalState: ModalState,
  isSubmitting: boolean,
) {
  return {
    isOpen: modalState.isOpen || isSubmitting,
    status: modalState.isOpen ? modalState.status : "loading",
    message: modalState.isOpen ? modalState.message : undefined,
  };
}

export function translateFormError(
  message: string | undefined,
  t: (key: TranslationKey) => string,
): string | undefined {
  return message ? t(message as TranslationKey) : undefined;
}

export function getTransactionFormViewState({
  editId,
  isTxLoading,
  isSplitMode,
  transactionType,
  watchToAssetId,
  transactionTypeOptions,
  removedAttachment,
  existingAttachmentUrl,
  t,
}: {
  editId: string | null;
  isTxLoading: boolean;
  isSplitMode: boolean;
  transactionType: TransactionType;
  watchToAssetId: string | undefined;
  transactionTypeOptions: Array<{ label: string; value: string }>;
  removedAttachment: boolean;
  existingAttachmentUrl: string | null | undefined;
  t: (key: TranslationKey) => string;
}) {
  const isExternalTransfer =
    transactionType === "TRANSFER" &&
    (watchToAssetId === "EXTERNAL" || !watchToAssetId);
  const tabsState = isTxLoading
    ? { value: "LOADING", options: [{ label: "", value: "LOADING" }] }
    : { value: transactionType, options: transactionTypeOptions };
  const externalLabels = isExternalTransfer
    ? {
        categoryLabel: t("optionalCategory"),
        notePlaceholder: t("recipientOrNotePlaceholder"),
      }
    : { categoryLabel: undefined, notePlaceholder: undefined };

  return {
    showCategoryList:
      isTxLoading || isCategoryType(transactionType) || isExternalTransfer,
    showPresetBar: !editId && !isTxLoading && !isSplitMode,
    canEnterSplitMode:
      !isTxLoading && transactionType === "EXPENSE" && !isSplitMode,
    tabsValue: tabsState.value,
    tabsContentOptions: tabsState.options,
    attachmentUrl: removedAttachment ? null : existingAttachmentUrl,
    headerTitle: editId ? t("editTransaction") : t("addTransaction"),
    ...externalLabels,
  };
}

interface SubmitTransactionParams {
  transactionType: TransactionType;
  data: CreateTransactionFormValues;
  file?: File | null;
  createTransaction: UseMutationResult<
    TransactionResponse,
    AxiosError<ApiErrorResponse>,
    {
      type: TransactionType;
      data: CreateTransactionPayload;
    }
  >;
  updateTransaction: UseMutationResult<
    TransactionResponse,
    AxiosError<ApiErrorResponse>,
    { id: string; data: UpdateTransactionRequest }
  >;
  editId?: string | null;
  removedAttachment?: boolean;
  isSplitMode?: boolean;
  splitRows?: SplitDraftItem[];
  hadExistingSplits?: boolean;
  toast: { error: (msg: string) => void };
  t: (key: TranslationKey) => string;
}

function resolveSubmitCategoryId(
  type: TransactionType,
  isExternal: boolean,
  categoryId?: string,
  isSplitExpense = false,
): string | undefined {
  if (isSplitExpense || type === "ADJUSTMENT") return undefined;
  if (type !== "TRANSFER") return categoryId;

  return isExternal ? categoryId || undefined : undefined;
}

function validateSubmission(
  type: TransactionType,
  isExternal: boolean,
  data: CreateTransactionFormValues,
  toast: { error: (msg: string) => void },
  t: (key: TranslationKey) => string,
  isSplitExpense = false,
  splitRows: SplitDraftItem[] = [],
): boolean {
  if (type === "TRANSFER" && !isExternal && !data.toAssetId) {
    toast.error(t("errSelectTargetAsset"));
    return false;
  }
  if (isSplitExpense) {
    const splitError = validateSplitRows(splitRows, data.amount);
    if (splitError) {
      toast.error(t(splitError).replace("{max}", String(MAX_SPLIT_ITEMS)));
      return false;
    }
    return true;
  }
  if (isCategoryType(type) && !data.categoryId) {
    toast.error(t("errSelectCategory"));
    return false;
  }
  return true;
}

function resolveSubmitSplits(
  isSplitExpense: boolean,
  splitRows: SplitDraftItem[],
  editId?: string | null,
  hadExistingSplits = false,
) {
  if (isSplitExpense) return toCreateTransactionSplitInputs(splitRows);
  if (editId && hadExistingSplits) return [];
  return undefined;
}

function saveRecentCategoriesForSubmit(
  transactionType: TransactionType,
  categoryId: string | undefined,
  splits: UpdateTransactionRequest["splits"],
) {
  const recentCategoryType = resolveRecentCategoryType(transactionType);
  if (!recentCategoryType) return;

  if (splits && splits.length > 0) {
    const uniqueIds = [...new Set(splits.map((s) => s.categoryId))].reverse();
    for (const id of uniqueIds) {
      saveRecentCategoryId(id, recentCategoryType);
    }
    return;
  }

  if (categoryId) saveRecentCategoryId(categoryId, recentCategoryType);
}

function buildUpdatePayload(
  type: TransactionType,
  finalData: CreateTransactionFormValues,
  isExternalTransfer: boolean,
  removedAttachment?: boolean,
  splits?: UpdateTransactionRequest["splits"],
): UpdateTransactionRequest {
  return {
    type,
    assetId: finalData.assetId,
    amount: finalData.amount,
    note: finalData.note,
    transactionDate: finalData.transactionDate,
    toAssetId: isExternalTransfer ? null : finalData.toAssetId,
    categoryId: finalData.categoryId || null,
    attachmentUrl: removedAttachment ? null : undefined,
    file: finalData.file || null,
    ...(splits !== undefined ? { splits } : {}),
  };
}

export const submitTransaction = ({
  transactionType,
  data,
  file,
  createTransaction,
  updateTransaction,
  editId,
  removedAttachment,
  isSplitMode = false,
  splitRows = [],
  hadExistingSplits = false,
  toast,
  t,
}: SubmitTransactionParams) => {
  const isSplitExpense = transactionType === "EXPENSE" && isSplitMode;
  const isExternalTransfer =
    transactionType === "TRANSFER" && data.toAssetId === "EXTERNAL";

  const categoryId = resolveSubmitCategoryId(
    transactionType,
    isExternalTransfer,
    data.categoryId,
    isSplitExpense,
  );

  const finalData: CreateTransactionFormValues = {
    ...data,
    toAssetId: isExternalTransfer ? undefined : data.toAssetId,
    categoryId,
    file: file || undefined,
  };

  if (
    !validateSubmission(
      transactionType,
      isExternalTransfer,
      finalData,
      toast,
      t,
      isSplitExpense,
      splitRows,
    )
  ) {
    return;
  }

  const splits = resolveSubmitSplits(
    isSplitExpense,
    splitRows,
    editId,
    hadExistingSplits,
  );

  if (finalData.assetId) saveRecentAssetId(finalData.assetId);

  if (transactionType === "TRANSFER" && finalData.toAssetId) {
    saveRecentAssetId(finalData.toAssetId);
  }

  if (editId) {
    updateTransaction.mutate({
      id: editId,
      data: buildUpdatePayload(
        transactionType,
        finalData,
        isExternalTransfer,
        removedAttachment,
        splits,
      ),
    });
    return;
  }

  saveRecentCategoriesForSubmit(transactionType, finalData.categoryId, splits);

  const createPayload: CreateTransactionPayload = {
    ...(finalData as unknown as CreateTransactionPayload),
    ...(splits ? { splits } : {}),
  };

  createTransaction.mutate({
    type: transactionType,
    data: createPayload,
  });
};

export const resolveDefaultTransactionType = (
  existingTx?: TransactionResponse,
  typeParam?: string | null,
): TransactionType => {
  if (existingTx) return existingTx.type;

  const validTypes = ["INCOME", "EXPENSE", "TRANSFER", "ADJUSTMENT"];
  if (typeParam && validTypes.includes(typeParam)) {
    return typeParam as TransactionType;
  }

  return "EXPENSE";
};

export const createDefaultFormValues = (
  existingTx?: TransactionResponse,
  defaultAssetId?: string | null,
) => ({
  amount: existingTx?.amount || 0,
  note: existingTx?.note || "",
  transactionDate: existingTx?.transactionDate
    ? new Date(existingTx.transactionDate).toISOString()
    : new Date().toISOString(),
  assetId: existingTx?.assetId || defaultAssetId || "",
  categoryId: existingTx?.categoryId || "",
  toAssetId:
    existingTx?.type === "TRANSFER" && !existingTx?.toAssetId
      ? "EXTERNAL"
      : existingTx?.toAssetId || "",
});

export const getActiveItemId = (
  watchId: string | undefined | null,
  items: Array<{ id: string }>,
  fallbackId: string | null = null,
): string | null => {
  if (watchId && items.some((item) => item.id === watchId)) {
    return watchId;
  }
  return items.length > 0 ? items[0].id : fallbackId;
};

export const getTransactionTypeOptions = (
  editId: string | null | undefined,
  existingType: TransactionType | undefined,
  t: (key: TranslationKey) => string = (k) => k,
  isSplitMode = false,
) => {
  if (editId) {
    if (existingType === "TRANSFER") {
      return [{ label: t("transfer"), value: "TRANSFER" }];
    }
    if (existingType === "ADJUSTMENT") {
      return [{ label: t("adjustment"), value: "ADJUSTMENT" }];
    }
    if (existingType === "EXPENSE" || existingType === "INCOME") {
      if (isSplitMode) return [{ label: t("expense"), value: "EXPENSE" }];
      return [
        { label: t("expense"), value: "EXPENSE" },
        { label: t("income"), value: "INCOME" },
      ];
    }
  }
  return [
    { label: t("expense"), value: "EXPENSE" },
    { label: t("income"), value: "INCOME" },
    { label: t("transfer"), value: "TRANSFER" },
    { label: t("adjustment"), value: "ADJUSTMENT" },
  ];
};

export const RECENT_ASSET_IDS_KEY = "findmytang_recent_asset_ids";
export const MAX_RECENT_ASSETS = 3;
export const RECENT_CATEGORY_IDS_KEY_PREFIX = "findmytang_recent_category_ids";
export const MAX_RECENT_CATEGORIES = 4;

export const resolveRecentCategoryType = (
  transactionType: TransactionType,
): CategoryType | null => {
  if (transactionType === "INCOME") return "INCOME";
  if (transactionType === "EXPENSE" || transactionType === "TRANSFER") {
    return "EXPENSE";
  }
  return null;
};

const getRecentCategoryStorageKey = (type: CategoryType): string =>
  `${RECENT_CATEGORY_IDS_KEY_PREFIX}_${type}`;

const readRecentIds = (key: string): string[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
};

const writeRecentId = (key: string, id: string, maxItems: number): string[] => {
  if (!id || typeof window === "undefined") {
    return readRecentIds(key);
  }
  try {
    const current = readRecentIds(key);
    const updated = [id, ...current.filter((item) => item !== id)].slice(
      0,
      maxItems,
    );
    window.localStorage.setItem(key, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
};

export const getRecentAssetIds = (): string[] =>
  readRecentIds(RECENT_ASSET_IDS_KEY);

export const saveRecentAssetId = (id: string): string[] => {
  if (id === "EXTERNAL") return getRecentAssetIds();
  return writeRecentId(RECENT_ASSET_IDS_KEY, id, MAX_RECENT_ASSETS);
};

export const getRecentCategoryIds = (
  type: CategoryType = "EXPENSE",
): string[] => readRecentIds(getRecentCategoryStorageKey(type));

export const saveRecentCategoryId = (
  id: string,
  type: CategoryType = "EXPENSE",
): string[] =>
  writeRecentId(getRecentCategoryStorageKey(type), id, MAX_RECENT_CATEGORIES);

/** Sorts items so recently used IDs appear first in recency order, followed by remaining items in original order. */
export const sortByRecent = <T extends { id: string }>(
  items: T[],
  recentIds: string[],
): T[] => {
  if (!items.length || !recentIds.length) return items;

  const itemById = new Map(items.map((item) => [item.id, item]));
  const recentItems: T[] = [];
  const seen = new Set<string>();

  for (const id of recentIds) {
    const found = itemById.get(id);
    if (found && !seen.has(id)) {
      seen.add(id);
      recentItems.push(found);
    }
  }

  const remainingItems = items.filter((item) => !seen.has(item.id));
  return [...recentItems, ...remainingItems];
};

export const sortAssetsByRecent = sortByRecent;
