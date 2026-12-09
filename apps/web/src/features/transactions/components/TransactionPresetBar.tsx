"use client";
import { useState } from "react";
import {
  Check,
  Clock,
  Pencil,
  Plus,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { cn } from "@/shared/lib/utils/core.util";
import { formatCurrency } from "@/shared/lib/utils/currency.util";
import { deleteTransactionPreset } from "../helpers/transaction-preset.helper";
import type {
  PresetFormDraft,
  TransactionPreset,
} from "../types/transactions.type";
import TransactionPresetDialog from "./TransactionPresetDialog";

interface TransactionPresetBarProps {
  presets: TransactionPreset[];
  activePresetId: string | null;
  draft: PresetFormDraft;
  displayDate: string;
  currentNote: string;
  isGuest: boolean;
  isLoading?: boolean;
  resolveAssetName: (id: string | null) => string | null;
  resolveCategoryName: (id: string | null) => string | null;
  onApplyPreset: (preset: TransactionPreset) => void;
  onDeleteActivePreset: () => void;
  onOpenMoreDetails: () => void;
}

export default function TransactionPresetBar({
  presets,
  activePresetId,
  draft,
  displayDate,
  currentNote,
  isGuest,
  isLoading = false,
  resolveAssetName,
  resolveCategoryName,
  onApplyPreset,
  onDeleteActivePreset,
  onOpenMoreDetails,
}: Readonly<TransactionPresetBarProps>) {
  const { t } = useTranslation();
  const [isManaging, setIsManaging] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [presetToEdit, setPresetToEdit] = useState<TransactionPreset | null>(
    null,
  );

  const hasPresets = presets.length > 0;
  const effectiveManaging = isManaging && hasPresets;
  const activePreset =
    presets.find((preset) => preset.id === activePresetId) ?? null;

  const trimmedNote = currentNote.trim();
  const hasSummaryContent =
    Boolean(activePreset?.fixedTime) || trimmedNote.length > 0;
  const showSummaryPill =
    Boolean(activePreset) && !effectiveManaging && hasSummaryContent;

  const openCreateDialog = () => {
    setPresetToEdit(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (preset: TransactionPreset) => {
    setPresetToEdit(preset);
    setIsDialogOpen(true);
  };

  const handleDelete = (preset: TransactionPreset) => {
    const deleted = deleteTransactionPreset(preset.id, isGuest);
    if (!deleted) return;
    if (preset.id === activePresetId) {
      onDeleteActivePreset();
    }
    toast.success(t("presetDeletedSuccess"));
  };

  if (isLoading) {
    return (
      <section className="px-4 lg:px-0">
        <div className="flex items-center gap-1.5 overflow-hidden py-0.5">
          <Skeleton className="h-8 w-28 shrink-0 rounded-full" />
          <Skeleton className="h-8 w-24 shrink-0 rounded-full" />
          <Skeleton className="h-8 w-20 shrink-0 rounded-full" />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 px-4">
        {presets.map((preset) => {
          const isActive = preset.id === activePresetId;

          if (effectiveManaging) {
            return (
              <div
                key={preset.id}
                className="inline-flex shrink-0 items-center h-8 rounded-full border border-border bg-surface-secondary/70 overflow-hidden"
              >
                <Button
                  type="button"
                  variant="unstyled"
                  onClick={() => openEditDialog(preset)}
                  aria-label={t("presetEditAria").replace(
                    "{name}",
                    preset.label,
                  )}
                  className="inline-flex items-center gap-1.5 h-full pl-2.5 pr-2 text-xs font-medium text-primary-text hover:bg-surface-secondary transition-colors cursor-pointer"
                >
                  <Pencil className="size-3 text-secondary-text shrink-0" />
                  <span className="max-w-32 truncate">{preset.label}</span>
                </Button>
                <Button
                  type="button"
                  variant="unstyled"
                  onClick={() => handleDelete(preset)}
                  aria-label={t("presetDeleteAria").replace(
                    "{name}",
                    preset.label,
                  )}
                  className="inline-flex items-center justify-center h-full px-2 border-l border-border/70 text-expense hover:bg-expense/10 transition-colors cursor-pointer"
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            );
          }

          return (
            <Button
              key={preset.id}
              type="button"
              variant="unstyled"
              onClick={() => onApplyPreset(preset)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 h-8 rounded-full border px-2.5 text-xs transition-colors cursor-pointer",
                isActive
                  ? "bg-primary-light border-primary text-primary font-semibold"
                  : "bg-surface border-border text-primary-text hover:bg-surface-secondary",
              )}
            >
              <Zap
                className={cn(
                  "size-3 shrink-0",
                  isActive ? "text-primary" : "text-secondary-text",
                )}
              />
              <span className="max-w-32 truncate">{preset.label}</span>
              {preset.amount !== null && (
                <span
                  className={cn(
                    "tabular-nums font-medium",
                    isActive ? "text-primary" : "text-secondary-text",
                  )}
                >
                  {formatCurrency(preset.amount)}
                </span>
              )}
              {preset.fixedTime && (
                <span className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-secondary-text">
                  <Clock className="size-2.5" />
                  {preset.fixedTime}
                </span>
              )}
            </Button>
          );
        })}

        <Button
          type="button"
          variant="unstyled"
          onClick={openCreateDialog}
          className="inline-flex shrink-0 items-center gap-1 h-8 rounded-full border border-dashed border-border px-2.5 text-xs font-medium text-secondary-text hover:border-primary/60 hover:text-primary transition-colors cursor-pointer"
        >
          <Plus className="size-3.5" />
          <span>{hasPresets ? t("presetAddBtn") : t("presetSaveAsBtn")}</span>
        </Button>

        {hasPresets && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setIsManaging((prev) => !prev)}
            className="shrink-0 h-8 rounded-full px-2.5 text-xs text-secondary-text hover:text-primary-text"
          >
            {effectiveManaging ? (
              <>
                <Check className="size-3.5 text-primary" />
                <span className="text-primary font-medium">
                  {t("presetDone")}
                </span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="size-3" />
                <span>{t("presetManage")}</span>
              </>
            )}
          </Button>
        )}
      </div>

      {showSummaryPill && (
        <div className="px-4">
          <Button
            type="button"
            variant="unstyled"
            tapScale={1}
            hoverScale={1}
            onClick={onOpenMoreDetails}
            className="w-full flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary-light/50 px-3 py-1.5 text-xs text-primary-text hover:bg-primary-light transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Clock className="size-3.5 text-primary shrink-0" />
              <span className="truncate">
                {displayDate}
                {trimmedNote ? ` · ${trimmedNote}` : ""}
              </span>
            </span>
            <span className="text-primary font-medium shrink-0">
              {t("presetSummaryEditHint")}
            </span>
          </Button>
        </div>
      )}

      <TransactionPresetDialog
        isOpen={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        draft={draft}
        presetToEdit={presetToEdit}
        isGuest={isGuest}
        resolveAssetName={resolveAssetName}
        resolveCategoryName={resolveCategoryName}
      />
    </section>
  );
}
