import type { TransactionType } from "@/shared/lib/types/transaction.type";

export interface SplitDraftItem {
  id: string;
  categoryId: string;
  amountDigits: string;
  note: string;
}

export interface SplitBalanceSummary {
  totalSplitSatang: number;
  targetTotalSatang: number;
  diffSatang: number;
  totalSplitAmount: number;
  targetTotalAmount: number;
  remainingAmount: number;
  excessAmount: number;
  isBalanced: boolean;
}

export interface SplitDraftSnapshot {
  rows: SplitDraftItem[];
  isManualTotal: boolean;
}

export type SplitValidationErrorKey =
  | "errSplitMinItems"
  | "errSplitMaxItems"
  | "errSplitSelectCategory"
  | "errSplitInvalidAmount"
  | "errSplitTotalMismatch";

// ceiling is no cross-device sync and browser storage eviction.
// Upgrade path: swap read/write helpers with a TransactionPreset API/Dexie table.
export interface TransactionPreset {
  id: string;
  label: string;
  type: TransactionType;
  amount: number | null;
  assetId: string | null;
  toAssetId: string | null;
  categoryId: string | null;
  note: string | null;
  fixedTime: string | null;
  createdAt: string;
}

export interface TransactionPresetInput {
  label: string;
  type: TransactionType;
  amount?: number | null;
  assetId?: string | null;
  toAssetId?: string | null;
  categoryId?: string | null;
  note?: string | null;
  fixedTime?: string | null;
}

export type TransactionPresetPatch = Partial<
  Omit<TransactionPresetInput, "type">
>;

export type SavePresetResult =
  | { ok: true; preset: TransactionPreset }
  | { ok: false; reason: "invalid_label" | "limit_reached" | "storage_error" };

export type UpdatePresetResult =
  | { ok: true; preset: TransactionPreset }
  | { ok: false; reason: "not_found" | "invalid_label" | "storage_error" };

export type AmountOrigin = "empty" | "manual" | "preset";

export interface PresetAmountAction {
  kind: "set" | "clear" | "keep";
  amount: number;
  nextOrigin: AmountOrigin;
  shouldFocusAmount: boolean;
}

export type PresetMissingRef = "asset" | "toAsset" | "category";

export interface ResolvePresetFormContext {
  activeAssets: Array<{
    id: string;
    isArchived?: boolean;
    deletedAt?: string | null;
  }>;
  categories: Array<{
    id: string;
    type: string;
    deletedAt?: string | null;
  }>;
  now?: Date;
}

export interface ResolvedPresetFormPatch {
  assetId: string | null;
  toAssetId: string | null;
  categoryId: string | null;
  note: string;
  transactionDate: Date;
  missingRefs: PresetMissingRef[];
}

export interface PresetFormDraft {
  type: TransactionType;
  amount: number;
  assetId: string | null;
  assetName: string | null;
  toAssetId: string | null;
  toAssetName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  note: string;
  defaultTime: string;
}

export interface PresetDialogInitialState {
  label: string;
  lockAmount: boolean;
  amountInput: string;
  timeMode: "now" | "fixed";
  fixedTime: string;
  note: string;
  previewText: string;
}

export type PersistPresetDialogResult =
  | { ok: true; toastKey: "presetSavedSuccess" | "presetUpdatedSuccess" }
  | {
      ok: false;
      toastKey: "presetLimitReached" | "presetSaveError" | null;
    };
