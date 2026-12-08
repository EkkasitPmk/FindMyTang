"use client";
import type { ComponentProps, ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Split } from "lucide-react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import type { Asset } from "@/shared/lib/types/asset.type";
import type { Category } from "@/shared/lib/types/category.type";
import type { TransactionType } from "@/shared/lib/types/transaction.type";
import TransactionAssetList from "./TransactionAssetList";
import TransactionCategoryList from "./TransactionCategoryList";
import TransactionSplitEditor from "./TransactionSplitEditor";

interface TransactionSelectionFieldsProps {
  showCategoryList: boolean;
  categoryLabel?: string;
  categories: Category[];
  activeCategoryId: string | null;
  onSelectCategory: (id: string) => void;
  onEditCategory: () => void;
  isLoadingCategoryList: boolean;
  assets: Asset[];
  activeAssetId: string | null;
  onSelectAsset: (id: string) => void;
  activeAssetToId: string | null;
  onSelectAssetTo: (id: string) => void;
  transactionType: TransactionType;
  isLoadingAssetList: boolean;
  isSplitMode?: boolean;
  canEnterSplitMode?: boolean;
  onEnterSplitMode?: () => void;
  splitEditor?: Omit<
    ComponentProps<typeof TransactionSplitEditor>,
    "categories" | "isLoadingCategoryList" | "onEditCategory"
  >;
}

export default function TransactionSelectionFields({
  showCategoryList,
  categoryLabel,
  categories,
  activeCategoryId,
  onSelectCategory,
  onEditCategory,
  isLoadingCategoryList,
  assets,
  activeAssetId,
  onSelectAsset,
  activeAssetToId,
  onSelectAssetTo,
  transactionType,
  isLoadingAssetList,
  isSplitMode = false,
  canEnterSplitMode = false,
  onEnterSplitMode,
  splitEditor,
}: Readonly<TransactionSelectionFieldsProps>) {
  const { t } = useTranslation();
  const showSplitEditor =
    transactionType === "EXPENSE" && isSplitMode && Boolean(splitEditor);

  let splitToggleAction: ReactNode;
  if (isLoadingCategoryList && transactionType === "EXPENSE") {
    splitToggleAction = <Skeleton className="h-6 w-30 rounded-lg" />;
  } else if (canEnterSplitMode && onEnterSplitMode) {
    splitToggleAction = (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={onEnterSplitMode}
        className="rounded-lg bg-primary-light px-2 text-primary hover:bg-primary/15 hover:text-primary"
      >
        <Split className="size-3.5" />
        {t("splitByCategory")}
      </Button>
    );
  }

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {showSplitEditor && splitEditor ? (
          <motion.div
            key="split-editor"
            initial={{ opacity: 0, y: 8 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              y: 6,
              transition: { duration: 0.14, ease: "easeIn" },
            }}
          >
            <TransactionSplitEditor
              {...splitEditor}
              categories={categories}
              isLoadingCategoryList={isLoadingCategoryList}
              onEditCategory={onEditCategory}
            />
          </motion.div>
        ) : (
          showCategoryList && (
            <motion.div
              key="single-category"
              initial={{ opacity: 0, y: -8 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
              }}
              exit={{
                opacity: 0,
                y: -6,
                transition: { duration: 0.14, ease: "easeIn" },
              }}
            >
              <TransactionCategoryList
                label={categoryLabel}
                headerAction={splitToggleAction}
                categories={categories}
                activeCategoryId={activeCategoryId}
                onSelectCategory={onSelectCategory}
                onEditClick={onEditCategory}
                isLoadingCategoryList={isLoadingCategoryList}
              />
            </motion.div>
          )
        )}
      </AnimatePresence>
      <TransactionAssetList
        assets={assets}
        activeAssetId={activeAssetId}
        onSelectAsset={onSelectAsset}
        activeAssetToId={activeAssetToId}
        onSelectAssetTo={onSelectAssetTo}
        transactionType={transactionType}
        isLoadingAssetList={isLoadingAssetList}
      />
    </>
  );
}
