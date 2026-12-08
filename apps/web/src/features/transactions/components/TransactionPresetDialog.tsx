"use client";
import { Dialog } from "@/shared/components/animate-ui/components/radix/dialog";
import type {
  PresetFormDraft,
  TransactionPreset,
} from "../types/transactions.type";
import TransactionPresetDialogForm from "./TransactionPresetDialogForm";

interface TransactionPresetDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  draft: PresetFormDraft;
  presetToEdit: TransactionPreset | null;
  isGuest: boolean;
  resolveAssetName: (id: string | null) => string | null;
  resolveCategoryName: (id: string | null) => string | null;
}

export default function TransactionPresetDialog({
  isOpen,
  onOpenChange,
  draft,
  presetToEdit,
  isGuest,
  resolveAssetName,
  resolveCategoryName,
}: Readonly<TransactionPresetDialogProps>) {
  const formKey = presetToEdit
    ? `edit-${presetToEdit.id}`
    : `new-${draft.type}-${draft.assetId ?? ""}-${draft.toAssetId ?? ""}-${draft.categoryId ?? ""}-${draft.amount}-${draft.note}`;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {isOpen && (
        <TransactionPresetDialogForm
          key={formKey}
          draft={draft}
          presetToEdit={presetToEdit}
          isGuest={isGuest}
          resolveAssetName={resolveAssetName}
          resolveCategoryName={resolveCategoryName}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Dialog>
  );
}
