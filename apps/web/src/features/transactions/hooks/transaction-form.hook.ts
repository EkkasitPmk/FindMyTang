import { useEffect } from "react";
import { UseFormSetValue } from "react-hook-form";
import { CreateTransactionFormValues } from "../schemas/transaction.form.schema";
import {
  TransactionResponse,
  TransactionType,
} from "@/shared/lib/types/transaction.type";

interface UseTransactionFormSyncParams {
  transactionType: TransactionType;
  activeCategoryId: string | null;
  watchCategoryId: string | undefined;
  activeAssetId: string | null;
  watchAssetId: string | undefined;
  activeAssetToId: string | null;
  watchToAssetId: string | undefined;
  isSplitMode?: boolean;
  setValue: UseFormSetValue<CreateTransactionFormValues>;
}

export const useTransactionFormSync = ({
  transactionType,
  activeCategoryId,
  watchCategoryId,
  activeAssetId,
  watchAssetId,
  activeAssetToId,
  watchToAssetId,
  isSplitMode = false,
  setValue,
}: UseTransactionFormSyncParams) => {
  useEffect(() => {
    const isCategoryType =
      transactionType === "EXPENSE" || transactionType === "INCOME";
    if (
      !isSplitMode &&
      activeCategoryId &&
      activeCategoryId !== watchCategoryId &&
      isCategoryType
    ) {
      setValue("categoryId", activeCategoryId, {
        shouldValidate: false,
        shouldTouch: false,
      });
    }
  }, [
    activeCategoryId,
    watchCategoryId,
    setValue,
    transactionType,
    isSplitMode,
  ]);

  useEffect(() => {
    if (activeAssetId && activeAssetId !== watchAssetId) {
      setValue("assetId", activeAssetId, {
        shouldValidate: false,
        shouldTouch: false,
      });
    }
  }, [activeAssetId, watchAssetId, setValue]);

  useEffect(() => {
    if (
      activeAssetToId &&
      activeAssetToId !== watchToAssetId &&
      transactionType === "TRANSFER"
    ) {
      setValue("toAssetId", activeAssetToId, {
        shouldValidate: false,
        shouldTouch: false,
      });
    }
  }, [activeAssetToId, watchToAssetId, setValue, transactionType]);
};

interface UseTransactionInitializationParams {
  existingTx: TransactionResponse | undefined;
  prevTxId: string | null;
  setPrevTxId: (id: string | null) => void;
  setTransactionType: (type: TransactionType) => void;
  setAmountDigits: (digits: string) => void;
  setDisplayMonth: (date: Date) => void;
  setRemovedAttachment: (removed: boolean) => void;
  setFile: (file: File | null) => void;
  setIsMoreDetailsOpen: (open: boolean) => void;
  typeParam: string | null;
  prevTypeParam: string | null;
  setPrevTypeParam: (param: string | null) => void;
  resolveDefaultTransactionType: (
    existingTx: TransactionResponse | undefined,
    typeParam: string | null,
  ) => TransactionType;
  convertAmountToDigits: (amount: number) => string;
  onHydrateSplits?: (existingTx: TransactionResponse | undefined) => void;
}

export const useTransactionInitialization = ({
  existingTx,
  prevTxId,
  setPrevTxId,
  setTransactionType,
  setAmountDigits,
  setDisplayMonth,
  setRemovedAttachment,
  typeParam,
  prevTypeParam,
  setPrevTypeParam,
  resolveDefaultTransactionType,
  convertAmountToDigits,
  setFile,
  onHydrateSplits,
}: UseTransactionInitializationParams) => {
  useEffect(() => {
    if (existingTx && existingTx.id !== prevTxId) {
      setPrevTxId(existingTx.id);
      setTransactionType(existingTx.type);
      setAmountDigits(convertAmountToDigits(existingTx.amount));
      setDisplayMonth(new Date(existingTx.transactionDate));
      setRemovedAttachment(false);
      onHydrateSplits?.(existingTx);
    } else if (!existingTx && prevTxId !== null) {
      setPrevTxId(null);
      setAmountDigits("");
      setRemovedAttachment(false);
      setFile(null);
      setTransactionType(resolveDefaultTransactionType(undefined, typeParam));
      setPrevTypeParam(typeParam);
      onHydrateSplits?.(undefined);
    } else if (!existingTx && typeParam !== prevTypeParam) {
      setPrevTypeParam(typeParam);
      setTransactionType(resolveDefaultTransactionType(undefined, typeParam));
    }
  }, [
    existingTx,
    prevTxId,
    setPrevTxId,
    setTransactionType,
    setAmountDigits,
    setDisplayMonth,
    setRemovedAttachment,
    setFile,
    typeParam,
    prevTypeParam,
    setPrevTypeParam,
    resolveDefaultTransactionType,
    convertAmountToDigits,
    onHydrateSplits,
  ]);
};
