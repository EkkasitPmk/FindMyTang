"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Undo2 } from "lucide-react";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import type { Category } from "@/shared/lib/types/category.type";
import type {
  SplitBalanceSummary,
  SplitDraftItem,
} from "../types/transactions.type";
import TransactionSplitRowCard from "./TransactionSplitRowCard";
import TransactionSplitStatusBar from "./TransactionSplitStatusBar";

interface TransactionSplitEditorProps {
  rows: SplitDraftItem[];
  categories: Category[];
  isLoadingCategoryList?: boolean;
  isManualTotal: boolean;
  balance: SplitBalanceSummary;
  canAddMore: boolean;
  onUpdateRow: (
    rowId: string,
    patch: Partial<Omit<SplitDraftItem, "id">>,
  ) => void;
  onAddRow: (defaultCategoryId?: string) => void;
  onRemoveRow: (rowId: string) => void;
  onFillRemaining: (rowId: string) => void;
  onSyncTotalToSplitSum: () => void;
  onExitSplitMode: () => void;
  onEditCategory?: () => void;
}

export default function TransactionSplitEditor({
  rows,
  categories,
  isLoadingCategoryList = false,
  isManualTotal,
  balance,
  canAddMore,
  onUpdateRow,
  onAddRow,
  onRemoveRow,
  onFillRemaining,
  onSyncTotalToSplitSum,
  onExitSplitMode,
  onEditCategory,
}: Readonly<TransactionSplitEditorProps>) {
  const { t } = useTranslation();
  const [openPickerRowId, setOpenPickerRowId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shouldScrollToBottomRef = useRef(false);

  const categoryById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );

  useEffect(() => {
    if (shouldScrollToBottomRef.current) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    }
  }, [rows.length]);

  const handleAddRow = () => {
    shouldScrollToBottomRef.current = true;
    onAddRow();
  };

  const syncScrollToBottom = (isLastRow: boolean, finish = false) => {
    if (!isLastRow || !shouldScrollToBottomRef.current) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    if (finish) shouldScrollToBottomRef.current = false;
  };

  const showFillRemaining = isManualTotal && balance.remainingAmount > 0;

  return (
    <section className="flex flex-col gap-2.5 px-4 lg:px-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-secondary-text">
          {t("splitBreakdown")}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={onExitSplitMode}
          className="px-1.5 text-secondary-text hover:text-primary-text"
        >
          <Undo2 className="size-3.5" />
          {t("exitSplitMode")}
        </Button>
      </div>

      <TransactionSplitStatusBar
        rowCount={rows.length}
        isManualTotal={isManualTotal}
        balance={balance}
        onSyncTotalToSplitSum={onSyncTotalToSplitSum}
      />

      <div
        ref={listRef}
        className="max-h-[38dvh] lg:max-h-[42dvh] overflow-y-auto overscroll-contain pr-0.5"
      >
        <div className="-mb-2">
          <AnimatePresence initial={false}>
            {rows.map((row, index) => {
              const isLastRow = index === rows.length - 1;
              return (
                <motion.div
                  key={row.id}
                  initial={{ gridTemplateRows: "0fr" }}
                  animate={{
                    gridTemplateRows: "1fr",
                    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={{
                    gridTemplateRows: "0fr",
                    transition: {
                      duration: 0.2,
                      delay: 0.16,
                      ease: [0.4, 0, 0.2, 1],
                    },
                  }}
                  onUpdate={() => syncScrollToBottom(isLastRow)}
                  onAnimationComplete={() =>
                    syncScrollToBottom(isLastRow, true)
                  }
                  className="grid"
                >
                  <div className="min-h-0 overflow-hidden">
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -4 }}
                      animate={{
                        opacity: 1,
                        scale: 1,
                        y: 0,
                        transition: { duration: 0.2, ease: "easeOut" },
                      }}
                      exit={{
                        opacity: 0,
                        scale: 0.92,
                        y: -8,
                        transition: { duration: 0.18, ease: "easeInOut" },
                      }}
                      className="origin-top pb-2"
                    >
                      <TransactionSplitRowCard
                        row={row}
                        category={categoryById.get(row.categoryId)}
                        categories={categories}
                        isLoadingCategoryList={isLoadingCategoryList}
                        isPickerOpen={openPickerRowId === row.id}
                        showFillRemaining={showFillRemaining}
                        onTogglePicker={setOpenPickerRowId}
                        onUpdateRow={onUpdateRow}
                        onRemoveRow={onRemoveRow}
                        onFillRemaining={onFillRemaining}
                        onEditCategory={onEditCategory}
                      />
                    </motion.div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      {canAddMore && (
        <Button
          type="button"
          variant="outline"
          hoverScale={1}
          onClick={handleAddRow}
          className="h-9 w-full rounded-xl border-dashed border-border bg-transparent text-xs font-semibold text-primary hover:border-primary hover:bg-primary-light/40 hover:text-primary"
        >
          <Plus className="size-3.5" />
          {t("splitAddItem")}
        </Button>
      )}
    </section>
  );
}
