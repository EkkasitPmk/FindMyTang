import { useCallback, useMemo, useRef, useState } from "react";
import type { UseFormSetValue } from "react-hook-form";
import { v4 as uuidv4 } from "uuid";
import {
  convertAmountToDigits,
  convertDigitsToAmount,
  parseAmountDigits,
} from "@/shared/lib/utils/currency.util";
import type { Category } from "@/shared/lib/types/category.type";
import type {
  TransactionResponse,
  TransactionType,
} from "@/shared/lib/types/transaction.type";
import type { CreateTransactionFormValues } from "../schemas/transaction.form.schema";
import type {
  SplitDraftItem,
  SplitDraftSnapshot,
} from "../types/transactions.type";
import {
  buildInitialSplitRows,
  calculateSplitBalance,
  createEmptySplitRow,
  MAX_SPLIT_ITEMS,
  MIN_SPLIT_ITEMS,
  toSplitAmountDigits,
  toSplitSatang,
} from "../helpers/transaction-split.helper";

interface UseTransactionSplitsParams {
  setValue: UseFormSetValue<CreateTransactionFormValues>;
  setAmountDigits: (digits: string) => void;
  currentAmount: number;
  currentParentNote: string;
}

const SILENT_SET_OPTIONS = {
  shouldValidate: false,
  shouldTouch: false,
} as const;

function toAmountDigitsOrEmpty(amount: number): string {
  return amount > 0 ? convertAmountToDigits(amount) : "";
}

function resolveEnteredSplitState(
  draft: SplitDraftSnapshot | null,
  initialAmount: number,
  currentCategoryId: string | undefined,
  categories: Category[],
): {
  rows: SplitDraftItem[];
  isManualTotal: boolean;
  autoSumAmount: number | null;
} {
  if (draft && draft.rows.length >= MIN_SPLIT_ITEMS) {
    const draftBalance = calculateSplitBalance(draft.rows, 0);
    const hasChangedTopAmount =
      initialAmount > 0 &&
      toSplitSatang(initialAmount) !== draftBalance.totalSplitSatang;
    const nextIsManualTotal = draft.isManualTotal || hasChangedTopAmount;
    return {
      rows: draft.rows,
      isManualTotal: nextIsManualTotal,
      autoSumAmount: nextIsManualTotal ? null : draftBalance.totalSplitAmount,
    };
  }

  const secondCategory = categories.find((cat) => cat.id !== currentCategoryId);
  const rows = buildInitialSplitRows({
    fallbackCategoryId: currentCategoryId ?? categories[0]?.id ?? "",
    secondCategoryId: secondCategory?.id ?? "",
    createId: uuidv4,
  });

  return {
    rows,
    isManualTotal: initialAmount > 0,
    autoSumAmount: null,
  };
}

function resolveExitSplitDraft(
  previousRows: SplitDraftItem[],
  remainingRow: SplitDraftItem | undefined,
  isManualTotal: boolean,
): SplitDraftSnapshot | null {
  if (remainingRow || previousRows.length < MIN_SPLIT_ITEMS) {
    return null;
  }
  return { rows: previousRows, isManualTotal };
}

function applyExitSplitInheritance(
  previousRows: SplitDraftItem[],
  remainingRow: SplitDraftItem | undefined,
  currentParentNote: string,
  setValue: UseFormSetValue<CreateTransactionFormValues>,
  syncTopAmount: (nextAmount: number) => void,
) {
  if (!remainingRow) {
    const fallbackCategoryId = previousRows.find(
      (row) => row.categoryId,
    )?.categoryId;
    if (fallbackCategoryId) {
      setValue("categoryId", fallbackCategoryId, SILENT_SET_OPTIONS);
    }
    return;
  }

  if (remainingRow.categoryId) {
    setValue("categoryId", remainingRow.categoryId, SILENT_SET_OPTIONS);
  }
  const rowAmount = convertDigitsToAmount(
    parseAmountDigits(remainingRow.amountDigits),
  );
  if (rowAmount > 0) syncTopAmount(rowAmount);
  if (!currentParentNote.trim() && remainingRow.note.trim()) {
    setValue("note", remainingRow.note.trim(), SILENT_SET_OPTIONS);
  }
}

function applySplitRowPatch(
  rows: SplitDraftItem[],
  rowId: string,
  patch: Partial<Omit<SplitDraftItem, "id">>,
): SplitDraftItem[] {
  return rows.map((row) => {
    if (row.id !== rowId) return row;
    const nextAmountDigits =
      patch.amountDigits === undefined
        ? row.amountDigits
        : parseAmountDigits(patch.amountDigits);
    return { ...row, ...patch, amountDigits: nextAmountDigits };
  });
}

function appendSplitRow(
  rows: SplitDraftItem[],
  defaultCategoryId: string,
): SplitDraftItem[] {
  if (rows.length >= MAX_SPLIT_ITEMS) return rows;
  return [...rows, createEmptySplitRow(uuidv4(), defaultCategoryId)];
}

function applyFillRemainingToRow(
  rows: SplitDraftItem[],
  rowId: string,
  isManualTotal: boolean,
  diffSatang: number,
): SplitDraftItem[] {
  if (!isManualTotal || diffSatang <= 0) return rows;
  return rows.map((row) => {
    if (row.id !== rowId) return row;
    const nextSatang =
      toSplitSatang(
        convertDigitsToAmount(parseAmountDigits(row.amountDigits)),
      ) + diffSatang;
    return {
      ...row,
      amountDigits: toSplitAmountDigits(nextSatang / 100),
    };
  });
}

function syncAutoSumIfNeeded(
  rows: SplitDraftItem[],
  isManualTotal: boolean,
  shouldSync: boolean,
  syncTopAmount: (nextAmount: number) => void,
) {
  if (!isManualTotal && shouldSync) {
    syncTopAmount(calculateSplitBalance(rows, 0).totalSplitAmount);
  }
}

function resolveHydratedSplitState(
  existingTx: TransactionResponse | undefined,
): {
  rows: SplitDraftItem[];
  isManualTotal: boolean;
  isSplitMode: boolean;
} {
  if (
    existingTx?.type === "EXPENSE" &&
    existingTx.splits &&
    existingTx.splits.length >= MIN_SPLIT_ITEMS
  ) {
    return {
      rows: buildInitialSplitRows({
        existingSplits: existingTx.splits,
        createId: uuidv4,
      }),
      isManualTotal: true,
      isSplitMode: true,
    };
  }
  return { rows: [], isManualTotal: false, isSplitMode: false };
}

function resolveTabChangeTransition(
  nextType: TransactionType,
  isEditing: boolean,
  isSplitMode: boolean,
  currentRows: SplitDraftItem[],
  isManualTotal: boolean,
  draft: SplitDraftSnapshot | null,
):
  | { kind: "none" }
  | { kind: "hide"; nextDraft: SplitDraftSnapshot | null }
  | { kind: "restore"; draft: SplitDraftSnapshot } {
  if (nextType !== "EXPENSE" && isSplitMode) {
    const nextDraft = isEditing ? draft : { rows: currentRows, isManualTotal };
    return { kind: "hide", nextDraft };
  }
  if (nextType === "EXPENSE" && !isEditing && draft) {
    return { kind: "restore", draft };
  }
  return { kind: "none" };
}

export function useTransactionSplits({
  setValue,
  setAmountDigits,
  currentAmount,
  currentParentNote,
}: UseTransactionSplitsParams) {
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [isManualTotal, setIsManualTotal] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitDraftItem[]>([]);
  const splitRowsRef = useRef<SplitDraftItem[]>([]);
  const draftSplitsRef = useRef<SplitDraftSnapshot | null>(null);

  const commitSplitRows = useCallback((nextRows: SplitDraftItem[]) => {
    splitRowsRef.current = nextRows;
    setSplitRows(nextRows);
  }, []);

  const syncTopAmount = useCallback(
    (nextAmount: number) => {
      const normalized = Math.max(0, nextAmount);
      setAmountDigits(toAmountDigitsOrEmpty(normalized));
      setValue("amount", normalized, SILENT_SET_OPTIONS);
    },
    [setAmountDigits, setValue],
  );

  const balance = useMemo(
    () => calculateSplitBalance(splitRows, currentAmount),
    [splitRows, currentAmount],
  );

  const activeSplitCategoryIds = useMemo(
    () => splitRows.map((row) => row.categoryId).filter(Boolean),
    [splitRows],
  );

  const enterSplitMode = useCallback(
    (
      initialAmount: number,
      currentCategoryId: string | undefined,
      categories: Category[],
    ) => {
      const entered = resolveEnteredSplitState(
        draftSplitsRef.current,
        initialAmount,
        currentCategoryId,
        categories,
      );
      draftSplitsRef.current = null;
      commitSplitRows(entered.rows);
      setIsManualTotal(entered.isManualTotal);
      setIsSplitMode(true);
      if (entered.autoSumAmount !== null) {
        syncTopAmount(entered.autoSumAmount);
      }
    },
    [commitSplitRows, syncTopAmount],
  );

  const exitSplitMode = useCallback(
    (remainingRow?: SplitDraftItem) => {
      const previousRows = splitRowsRef.current;
      setIsSplitMode(false);
      setIsManualTotal(false);
      commitSplitRows([]);
      draftSplitsRef.current = resolveExitSplitDraft(
        previousRows,
        remainingRow,
        isManualTotal,
      );
      setValue("splits", undefined, SILENT_SET_OPTIONS);

      applyExitSplitInheritance(
        previousRows,
        remainingRow,
        currentParentNote,
        setValue,
        syncTopAmount,
      );
    },
    [
      commitSplitRows,
      currentParentNote,
      isManualTotal,
      setValue,
      syncTopAmount,
    ],
  );

  const handleTopAmountManualEdit = useCallback(() => {
    if (isSplitMode) setIsManualTotal(true);
  }, [isSplitMode]);

  const updateSplitRow = useCallback(
    (rowId: string, patch: Partial<Omit<SplitDraftItem, "id">>) => {
      const nextRows = applySplitRowPatch(splitRowsRef.current, rowId, patch);
      commitSplitRows(nextRows);
      syncAutoSumIfNeeded(
        nextRows,
        isManualTotal,
        patch.amountDigits !== undefined,
        syncTopAmount,
      );
    },
    [commitSplitRows, isManualTotal, syncTopAmount],
  );

  const addSplitRow = useCallback(
    (defaultCategoryId = "") => {
      commitSplitRows(appendSplitRow(splitRowsRef.current, defaultCategoryId));
    },
    [commitSplitRows],
  );

  const removeSplitRow = useCallback(
    (rowId: string) => {
      const nextRows = splitRowsRef.current.filter((row) => row.id !== rowId);
      if (nextRows.length < MIN_SPLIT_ITEMS) {
        exitSplitMode(nextRows[0]);
        return;
      }

      commitSplitRows(nextRows);
      syncAutoSumIfNeeded(nextRows, isManualTotal, true, syncTopAmount);
    },
    [commitSplitRows, exitSplitMode, isManualTotal, syncTopAmount],
  );

  const fillRemainingIntoRow = useCallback(
    (rowId: string) => {
      const nextRows = applyFillRemainingToRow(
        splitRowsRef.current,
        rowId,
        isManualTotal,
        balance.diffSatang,
      );
      commitSplitRows(nextRows);
    },
    [balance.diffSatang, commitSplitRows, isManualTotal],
  );

  const syncTotalToSplitSum = useCallback(() => {
    setIsManualTotal(false);
    syncTopAmount(balance.totalSplitAmount);
  }, [balance.totalSplitAmount, syncTopAmount]);

  const handleTypeTabChange = useCallback(
    (nextType: TransactionType, isEditing: boolean) => {
      const transition = resolveTabChangeTransition(
        nextType,
        isEditing,
        isSplitMode,
        splitRowsRef.current,
        isManualTotal,
        draftSplitsRef.current,
      );

      if (transition.kind === "hide") {
        draftSplitsRef.current = transition.nextDraft;
        setIsSplitMode(false);
      } else if (transition.kind === "restore") {
        draftSplitsRef.current = null;
        commitSplitRows(transition.draft.rows);
        setIsManualTotal(transition.draft.isManualTotal);
        setIsSplitMode(true);
        syncAutoSumIfNeeded(
          transition.draft.rows,
          transition.draft.isManualTotal,
          true,
          syncTopAmount,
        );
      }
    },
    [commitSplitRows, isManualTotal, isSplitMode, syncTopAmount],
  );

  const hydrateFromExistingTransaction = useCallback(
    (existingTx: TransactionResponse | undefined) => {
      draftSplitsRef.current = null;
      const hydrated = resolveHydratedSplitState(existingTx);
      commitSplitRows(hydrated.rows);
      setIsManualTotal(hydrated.isManualTotal);
      setIsSplitMode(hydrated.isSplitMode);
    },
    [commitSplitRows],
  );

  const resetSplits = useCallback(() => {
    draftSplitsRef.current = null;
    commitSplitRows([]);
    setIsManualTotal(false);
    setIsSplitMode(false);
  }, [commitSplitRows]);

  return {
    isSplitMode,
    isManualTotal,
    splitRows,
    balance,
    activeSplitCategoryIds,
    canAddMore: splitRows.length < MAX_SPLIT_ITEMS,
    enterSplitMode,
    exitSplitMode,
    handleTopAmountManualEdit,
    updateSplitRow,
    addSplitRow,
    removeSplitRow,
    fillRemainingIntoRow,
    syncTotalToSplitSum,
    handleTypeTabChange,
    hydrateFromExistingTransaction,
    resetSplits,
  };
}
