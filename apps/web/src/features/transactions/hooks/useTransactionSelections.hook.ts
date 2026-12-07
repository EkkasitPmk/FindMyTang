import type { UseFormSetValue } from "react-hook-form";
import { useMemo } from "react";
import { useCategories } from "@/shared/lib/hooks/useCategories.hook";
import { useAssets } from "@/shared/lib/hooks/useAssets.hook";
import type { TransactionType } from "@/shared/lib/types/transaction.type";
import type { CreateTransactionFormValues } from "../schemas/transaction.form.schema";
import type { Asset } from "@/shared/lib/types/asset.type";
import type { Category } from "@/shared/lib/types/category.type";
import {
  checkIsLoading,
  getActiveItemId,
  getRecentAssetIds,
  getRecentCategoryIds,
  resolveRecentCategoryType,
  sortAssetsByRecent,
  sortByRecent,
} from "../helpers/transaction.helper";
import { useTransactionFormSync } from "./transaction-form.hook";

interface UseTransactionSelectionsParams {
  transactionType: TransactionType;
  watchCategoryId: string | undefined;
  watchAssetId: string | undefined;
  watchToAssetId: string | undefined;
  setValue: UseFormSetValue<CreateTransactionFormValues>;
  initialAssets?: Asset[];
  initialCategories?: Category[];
  isSplitMode?: boolean;
  activeSplitCategoryIds?: string[];
}

export function useTransactionSelections({
  transactionType,
  watchCategoryId,
  watchAssetId,
  watchToAssetId,
  setValue,
  initialAssets,
  initialCategories,
  isSplitMode = false,
  activeSplitCategoryIds,
}: UseTransactionSelectionsParams) {
  const {
    data: categories,
    isPending: isCategoryPending,
    isFetching: isCategoryFetching,
  } = useCategories({ initialData: initialCategories });
  const {
    data: assets,
    isPending: isAssetPending,
    isFetching: isAssetFetching,
  } = useAssets({ initialData: initialAssets });

  const targetCategoryType =
    transactionType === "TRANSFER" ? "EXPENSE" : (transactionType as string);
  const recentCategoryType = resolveRecentCategoryType(transactionType);
  const activeSplitCategoryIdSet = useMemo(
    () => new Set(activeSplitCategoryIds ?? []),
    [activeSplitCategoryIds],
  );
  const filteredCategories = useMemo(() => {
    const raw =
      categories?.filter(
        (category) =>
          category.type === targetCategoryType &&
          (!category.deletedAt ||
            category.id === watchCategoryId ||
            activeSplitCategoryIdSet.has(category.id)),
      ) || [];
    return recentCategoryType
      ? sortByRecent(raw, getRecentCategoryIds(recentCategoryType))
      : raw;
  }, [
    categories,
    targetCategoryType,
    recentCategoryType,
    watchCategoryId,
    activeSplitCategoryIdSet,
  ]);
  const safeAssets = useMemo(() => {
    const raw =
      assets?.filter(
        (asset) =>
          (!asset.isArchived && !asset.deletedAt) ||
          asset.id === watchAssetId ||
          asset.id === watchToAssetId,
      ) ?? [];
    return sortAssetsByRecent(raw, getRecentAssetIds());
  }, [assets, watchAssetId, watchToAssetId]);

  const activeCategoryId = useMemo(() => {
    if (transactionType === "TRANSFER") {
      return filteredCategories.some((c) => c.id === watchCategoryId)
        ? (watchCategoryId as string)
        : null;
    }
    return getActiveItemId(watchCategoryId, filteredCategories);
  }, [transactionType, watchCategoryId, filteredCategories]);
  const activeAssetId = getActiveItemId(watchAssetId, safeAssets);
  const availableToAssets = useMemo(
    () => safeAssets.filter((asset) => asset.id !== activeAssetId),
    [safeAssets, activeAssetId],
  );
  const activeAssetToId = useMemo(() => {
    if (watchToAssetId === "EXTERNAL") return "EXTERNAL";
    if (
      watchToAssetId &&
      availableToAssets.some((a) => a.id === watchToAssetId)
    ) {
      return watchToAssetId;
    }
    if (availableToAssets.length > 0) {
      return availableToAssets[0].id;
    }
    return "EXTERNAL";
  }, [watchToAssetId, availableToAssets]);

  useTransactionFormSync({
    transactionType,
    activeCategoryId,
    watchCategoryId,
    activeAssetId,
    watchAssetId,
    activeAssetToId,
    watchToAssetId,
    isSplitMode,
    setValue,
  });

  return {
    filteredCategories,
    safeAssets,
    activeCategoryId,
    activeAssetId,
    activeAssetToId,
    isLoadingCategoryList: checkIsLoading(
      isCategoryPending,
      isCategoryFetching,
    ),
    isLoadingAssetList: checkIsLoading(isAssetPending, isAssetFetching),
  };
}
