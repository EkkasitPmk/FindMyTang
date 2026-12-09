"use client";
import { useState, type SyntheticEvent } from "react";
import { Clock, Save } from "lucide-react";
import { toast } from "react-toastify";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/animate-ui/components/radix/dialog";
import { Button } from "@/shared/components/animate-ui/components/buttons/button";
import { Checkbox } from "@/shared/components/animate-ui/components/radix/checkbox";
import { Input } from "@/shared/components/customs/Input";
import { useTranslation } from "@/shared/lib/hooks/useTranslation.hook";
import { cn } from "@/shared/lib/utils/core.util";
import TransactionDescriptionField from "./TransactionDescriptionField";
import {
  MAX_PRESET_LABEL_LENGTH,
  MAX_PRESET_NOTE_LENGTH,
  MAX_TRANSACTION_PRESETS,
} from "../configs/transactions.config";
import {
  buildPresetDialogInitialState,
  formatPresetAmountOnBlur,
  isPresetAmountInputInvalid,
  persistPresetDialogForm,
} from "../helpers/transaction-preset.helper";
import { getTypeLabel } from "../helpers/transaction.helper";
import type {
  PresetFormDraft,
  TransactionPreset,
} from "../types/transactions.type";

interface TransactionPresetDialogFormProps {
  draft: PresetFormDraft;
  presetToEdit: TransactionPreset | null;
  isGuest: boolean;
  resolveAssetName: (id: string | null) => string | null;
  resolveCategoryName: (id: string | null) => string | null;
  onClose: () => void;
}

export default function TransactionPresetDialogForm({
  draft,
  presetToEdit,
  isGuest,
  resolveAssetName,
  resolveCategoryName,
  onClose,
}: Readonly<TransactionPresetDialogFormProps>) {
  const { t } = useTranslation();
  const isEditing = Boolean(presetToEdit);
  const effectiveType = presetToEdit?.type ?? draft.type;

  const initial = buildPresetDialogInitialState({
    draft,
    presetToEdit,
    typeLabel: getTypeLabel(effectiveType, t),
    externalLabel: t("externalAccount"),
    resolveAssetName,
    resolveCategoryName,
  });

  const [label, setLabel] = useState(initial.label);
  const [lockAmount, setLockAmount] = useState(initial.lockAmount);
  const [amountInput, setAmountInput] = useState(initial.amountInput);
  const [timeMode, setTimeMode] = useState<"now" | "fixed">(initial.timeMode);
  const [fixedTime, setFixedTime] = useState(initial.fixedTime);
  const [note, setNote] = useState(initial.note);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const isLabelInvalid = hasSubmitted && !label.trim();
  const isAmountInvalid =
    hasSubmitted && isPresetAmountInputInvalid(lockAmount, amountInput);

  const handleSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setHasSubmitted(true);

    const result = persistPresetDialogForm({
      draft,
      presetToEdit,
      label,
      lockAmount,
      amountInput,
      timeMode,
      fixedTime,
      note,
      isGuest,
    });

    if (result.ok) {
      toast.success(t(result.toastKey));
      onClose();
      return;
    }

    if (result.toastKey) {
      toast.error(
        t(result.toastKey).replace("{max}", String(MAX_TRANSACTION_PRESETS)),
      );
    }
  };

  return (
    <DialogContent
      className="sm:max-w-md w-[calc(100%-2rem)] p-0 rounded-2xl max-h-[85vh] flex flex-col overflow-hidden gap-0"
      onOpenAutoFocus={(event) => event.preventDefault()}
    >
      <DialogHeader className="p-5 pb-3 pr-11 shrink-0 border-b border-border/40">
        <DialogTitle className="text-base font-semibold">
          {isEditing ? t("presetDialogEditTitle") : t("presetDialogAddTitle")}
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          {t("presetDialogDesc")}
        </DialogDescription>
      </DialogHeader>

      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="space-y-4 flex-1 min-h-0 overflow-y-auto p-5">
          <div className="rounded-xl bg-surface-secondary/60 border border-border/60 px-3.5 py-2.5 text-xs font-medium text-secondary-text">
            {initial.previewText}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="preset-label-input"
              className="text-xs font-semibold text-secondary-text"
            >
              {t("presetNameLabel")} *
            </label>
            <Input
              id="preset-label-input"
              type="text"
              maxLength={MAX_PRESET_LABEL_LENGTH}
              placeholder={t("presetNamePlaceholder")}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              error={isLabelInvalid}
              className="h-10 text-sm"
            />
            {isLabelInvalid && (
              <p className="text-xs text-expense font-medium">
                {t("presetNameRequired")}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="preset-lock-amount"
                className="text-xs font-semibold text-secondary-text cursor-pointer select-none"
              >
                {t("presetLockAmount")}
              </label>
              <Checkbox
                id="preset-lock-amount"
                size="sm"
                checked={lockAmount}
                onCheckedChange={(checked) => setLockAmount(Boolean(checked))}
              />
            </div>

            {lockAmount ? (
              <div className="space-y-1">
                <Input
                  id="preset-amount-input"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder={t("presetAmountPlaceholder")}
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                  onBlur={() =>
                    setAmountInput((prev) => formatPresetAmountOnBlur(prev))
                  }
                  error={isAmountInvalid}
                  className="h-10 text-sm tabular-nums"
                />
                {isAmountInvalid && (
                  <p className="text-xs text-expense font-medium">
                    {t("presetAmountRequired")}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-secondary-text/80">
                {t("presetAmountUnsetHint")}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-secondary-text">
              {t("presetTimeLabel")}
            </p>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-secondary/60 rounded-lg border border-border/60">
              <Button
                type="button"
                variant="unstyled"
                onClick={() => setTimeMode("now")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer text-center",
                  timeMode === "now"
                    ? "bg-surface text-primary-text shadow-xs border border-border/60"
                    : "text-secondary-text hover:text-primary-text",
                )}
              >
                {t("presetTimeModeNow")}
              </Button>
              <Button
                type="button"
                variant="unstyled"
                onClick={() => setTimeMode("fixed")}
                className={cn(
                  "py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer text-center",
                  timeMode === "fixed"
                    ? "bg-surface text-primary-text shadow-xs border border-border/60"
                    : "text-secondary-text hover:text-primary-text",
                )}
              >
                {t("presetTimeModeFixed")}
              </Button>
            </div>

            {timeMode === "fixed" && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 bg-surface">
                <label
                  htmlFor="preset-fixed-time"
                  className="flex items-center gap-1.5 text-xs font-medium text-secondary-text cursor-pointer"
                >
                  <Clock className="size-3.5" />
                  <span>{t("time")}</span>
                </label>
                <div className="relative flex items-center border border-border rounded-md px-2.5 py-1 bg-surface-secondary/50 focus-within:ring-2 focus-within:ring-primary/20">
                  <span className="font-semibold text-sm text-primary-text tabular-nums select-none pointer-events-none">
                    {fixedTime}
                  </span>
                  <input
                    id="preset-fixed-time"
                    type="time"
                    value={fixedTime}
                    onChange={(event) => {
                      if (event.target.value) setFixedTime(event.target.value);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
              </div>
            )}
          </div>

          <TransactionDescriptionField
            id="preset-note-input"
            value={note}
            onChange={setNote}
            label={t("presetNoteLabel")}
            placeholder={t("presetNotePlaceholder")}
            maxLength={MAX_PRESET_NOTE_LENGTH}
          />
        </div>

        <DialogFooter className="p-4 shrink-0 border-t border-border/60 bg-surface flex flex-row items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="rounded-xl"
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            variant="default"
            size="sm"
            leftIcon={<Save className="size-3.5" />}
            className="rounded-xl shadow-xs"
          >
            {t("save")}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
