import { useCallback, useSyncExternalStore } from "react";
import { v4 as uuidv4 } from "uuid";
import type { TransactionType } from "@/shared/lib/types/transaction.type";
import {
  EXTERNAL_PRESET_ASSET_ID,
  MAX_PRESET_LABEL_LENGTH,
  MAX_PRESET_NOTE_LENGTH,
  MAX_TRANSACTION_PRESETS,
  TRANSACTION_PRESETS_CHANGED_EVENT,
  TRANSACTION_PRESETS_STORAGE_KEY_PREFIX,
} from "../configs/transactions.config";
import type {
  AmountOrigin,
  PresetAmountAction,
  PresetMissingRef,
  ResolvedPresetFormPatch,
  ResolvePresetFormContext,
  SavePresetResult,
  TransactionPreset,
  TransactionPresetInput,
  TransactionPresetPatch,
  UpdatePresetResult,
} from "../types/transactions.type";

const VALID_TRANSACTION_TYPES = new Set<TransactionType>([
  "EXPENSE",
  "INCOME",
  "TRANSFER",
  "ADJUSTMENT",
]);

const FIXED_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const EMPTY_PRESETS: TransactionPreset[] = [];
const snapshotCache = new Map<
  string,
  { raw: string | null; presets: TransactionPreset[] }
>();

export const getPresetStorageKey = (isGuest: boolean): string =>
  `${TRANSACTION_PRESETS_STORAGE_KEY_PREFIX}_${isGuest ? "guest" : "cloud"}`;

export const isValidFixedTime = (value: unknown): value is string =>
  typeof value === "string" && FIXED_TIME_PATTERN.test(value.trim());

const normalizePresetLabel = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, MAX_PRESET_LABEL_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
};

const normalizeOptionalText = (
  value: unknown,
  maxLength?: number,
): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return maxLength ? trimmed.slice(0, maxLength) : trimmed;
};

const normalizePresetAmount = (value: unknown): number | null => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round(value * 100) / 100;
};

const normalizeFixedTime = (value: unknown): string | null =>
  isValidFixedTime(value) ? value.trim() : null;

const normalizePresetFields = (
  type: TransactionType,
  raw: {
    amount?: unknown;
    assetId?: unknown;
    toAssetId?: unknown;
    categoryId?: unknown;
    note?: unknown;
    fixedTime?: unknown;
  },
) => {
  const assetId = normalizeOptionalText(raw.assetId);
  let toAssetId =
    type === "TRANSFER" ? normalizeOptionalText(raw.toAssetId) : null;
  if (
    toAssetId &&
    toAssetId !== EXTERNAL_PRESET_ASSET_ID &&
    toAssetId === assetId
  ) {
    toAssetId = null;
  }

  const allowsCategory =
    type === "EXPENSE" ||
    type === "INCOME" ||
    (type === "TRANSFER" && toAssetId === EXTERNAL_PRESET_ASSET_ID);

  return {
    amount: normalizePresetAmount(raw.amount),
    assetId,
    toAssetId,
    categoryId: allowsCategory ? normalizeOptionalText(raw.categoryId) : null,
    note: normalizeOptionalText(raw.note, MAX_PRESET_NOTE_LENGTH),
    fixedTime: normalizeFixedTime(raw.fixedTime),
  };
};

const sanitizePreset = (raw: unknown): TransactionPreset | null => {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const id = normalizeOptionalText(record.id);
  const label = normalizePresetLabel(record.label);
  const type = record.type as TransactionType;

  if (!id || !label || !VALID_TRANSACTION_TYPES.has(type)) {
    return null;
  }

  const fields = normalizePresetFields(type, record);
  const createdAt =
    typeof record.createdAt === "string" && record.createdAt.trim()
      ? record.createdAt
      : new Date(0).toISOString();

  return {
    id,
    label,
    type,
    ...fields,
    createdAt,
  };
};

const parsePresetsRaw = (raw: string | null): TransactionPreset[] => {
  if (!raw) return EMPTY_PRESETS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_PRESETS;

    const seenIds = new Set<string>();
    const valid: TransactionPreset[] = [];

    for (const item of parsed) {
      const sanitized = sanitizePreset(item);
      if (!sanitized || seenIds.has(sanitized.id)) continue;
      seenIds.add(sanitized.id);
      valid.push(sanitized);
      if (valid.length >= MAX_TRANSACTION_PRESETS) break;
    }

    return valid.length > 0 ? valid : EMPTY_PRESETS;
  } catch {
    return EMPTY_PRESETS;
  }
};

export const readTransactionPresets = (
  isGuest = false,
): TransactionPreset[] => {
  if (typeof window === "undefined") return EMPTY_PRESETS;
  const key = getPresetStorageKey(isGuest);
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return EMPTY_PRESETS;
  }
  const cached = snapshotCache.get(key);

  if (cached?.raw === raw) return cached.presets;

  const presets = parsePresetsRaw(raw);
  snapshotCache.set(key, { raw, presets });
  return presets;
};

const writeTransactionPresets = (
  presets: TransactionPreset[],
  isGuest: boolean,
): boolean => {
  if (typeof window === "undefined") return false;
  const key = getPresetStorageKey(isGuest);
  try {
    const serialized = JSON.stringify(presets);
    window.localStorage.setItem(key, serialized);
    snapshotCache.set(key, {
      raw: serialized,
      presets: presets.length > 0 ? presets : EMPTY_PRESETS,
    });
    window.dispatchEvent(
      new CustomEvent(TRANSACTION_PRESETS_CHANGED_EVENT, { detail: { key } }),
    );
    return true;
  } catch {
    return false;
  }
};

export const saveTransactionPreset = (
  input: TransactionPresetInput,
  isGuest = false,
): SavePresetResult => {
  const label = normalizePresetLabel(input.label);

  if (!label) return { ok: false, reason: "invalid_label" };

  const current = readTransactionPresets(isGuest);
  if (current.length >= MAX_TRANSACTION_PRESETS) {
    return { ok: false, reason: "limit_reached" };
  }

  const preset: TransactionPreset = {
    id: uuidv4(),
    label,
    type: input.type,
    ...normalizePresetFields(input.type, input),
    createdAt: new Date().toISOString(),
  };

  const written = writeTransactionPresets([...current, preset], isGuest);

  if (!written) return { ok: false, reason: "storage_error" };

  return { ok: true, preset };
};

export const updateTransactionPreset = (
  id: string,
  patch: TransactionPresetPatch,
  isGuest = false,
): UpdatePresetResult => {
  const current = readTransactionPresets(isGuest);
  const index = current.findIndex((item) => item.id === id);

  if (index === -1) return { ok: false, reason: "not_found" };

  const existing = current[index];
  const nextLabel =
    patch.label === undefined
      ? existing.label
      : normalizePresetLabel(patch.label);

  if (!nextLabel) return { ok: false, reason: "invalid_label" };

  const mergedFields = normalizePresetFields(existing.type, {
    amount: patch.amount === undefined ? existing.amount : patch.amount,
    assetId: patch.assetId === undefined ? existing.assetId : patch.assetId,
    toAssetId:
      patch.toAssetId === undefined ? existing.toAssetId : patch.toAssetId,
    categoryId:
      patch.categoryId === undefined ? existing.categoryId : patch.categoryId,
    note: patch.note === undefined ? existing.note : patch.note,
    fixedTime:
      patch.fixedTime === undefined ? existing.fixedTime : patch.fixedTime,
  });

  const updated: TransactionPreset = {
    ...existing,
    label: nextLabel,
    ...mergedFields,
  };

  const nextList = current.map((item, i) => (i === index ? updated : item));
  const written = writeTransactionPresets(nextList, isGuest);

  if (!written) return { ok: false, reason: "storage_error" };

  return { ok: true, preset: updated };
};

export const deleteTransactionPreset = (
  id: string,
  isGuest = false,
): boolean => {
  const current = readTransactionPresets(isGuest);
  const nextList = current.filter((item) => item.id !== id);
  if (nextList.length === current.length) return false;
  return writeTransactionPresets(nextList, isGuest);
};

const getServerPresetsSnapshot = (): TransactionPreset[] => EMPTY_PRESETS;

export const useTransactionPresets = (isGuest = false): TransactionPreset[] => {
  const storageKey = getPresetStorageKey(isGuest);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleCustomChange = (event: Event) => {
        const detail = (event as CustomEvent<{ key?: string }>).detail;
        if (!detail?.key || detail.key === storageKey) onStoreChange();
      };

      const handleStorageChange = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) onStoreChange();
      };

      window.addEventListener(
        TRANSACTION_PRESETS_CHANGED_EVENT,
        handleCustomChange,
      );
      window.addEventListener("storage", handleStorageChange);

      return () => {
        window.removeEventListener(
          TRANSACTION_PRESETS_CHANGED_EVENT,
          handleCustomChange,
        );
        window.removeEventListener("storage", handleStorageChange);
      };
    },
    [storageKey],
  );

  const getSnapshot = useCallback(
    () => readTransactionPresets(isGuest),
    [isGuest],
  );

  return useSyncExternalStore(subscribe, getSnapshot, getServerPresetsSnapshot);
};

export const resolvePresetDate = (
  fixedTime: string | null | undefined,
  now: Date = new Date(),
): Date => {
  const resolved = new Date(now);

  if (!isValidFixedTime(fixedTime)) return resolved;

  const [hoursStr, minutesStr] = fixedTime.trim().split(":");
  resolved.setHours(Number(hoursStr), Number(minutesStr), 0, 0);
  return resolved;
};

export const resolvePresetAmountAction = (
  presetAmount: number | null,
  currentAmount: number,
  amountOrigin: AmountOrigin,
): PresetAmountAction => {
  if (
    presetAmount !== null &&
    Number.isFinite(presetAmount) &&
    presetAmount > 0
  ) {
    return {
      kind: "set",
      amount: presetAmount,
      nextOrigin: "preset",
      shouldFocusAmount: false,
    };
  }

  if (amountOrigin === "preset") {
    return {
      kind: "clear",
      amount: 0,
      nextOrigin: "empty",
      shouldFocusAmount: true,
    };
  }

  if (
    amountOrigin === "manual" &&
    Number.isFinite(currentAmount) &&
    currentAmount > 0
  ) {
    return {
      kind: "keep",
      amount: currentAmount,
      nextOrigin: "manual",
      shouldFocusAmount: false,
    };
  }

  return {
    kind: "keep",
    amount: 0,
    nextOrigin: "empty",
    shouldFocusAmount: true,
  };
};

const resolveTransferTargetAsset = (
  presetToAssetId: string | null,
  resolvedAssetId: string | null,
  activeAssetIds: Set<string>,
  missingRefs: PresetMissingRef[],
): string | null => {
  if (!presetToAssetId) return null;
  if (presetToAssetId === EXTERNAL_PRESET_ASSET_ID) {
    return EXTERNAL_PRESET_ASSET_ID;
  }
  if (
    activeAssetIds.has(presetToAssetId) &&
    presetToAssetId !== resolvedAssetId
  ) {
    return presetToAssetId;
  }
  missingRefs.push("toAsset");
  return null;
};

const resolvePresetCategoryId = (
  preset: TransactionPreset,
  resolvedToAssetId: string | null,
  activeCategoryTypes: Map<string, string>,
  missingRefs: PresetMissingRef[],
): string | null => {
  if (preset.type === "ADJUSTMENT") return "";

  if (
    preset.type === "TRANSFER" &&
    resolvedToAssetId !== EXTERNAL_PRESET_ASSET_ID
  ) {
    return "";
  }

  if (!preset.categoryId) return preset.type === "TRANSFER" ? "" : null;

  const expectedType = preset.type === "TRANSFER" ? "EXPENSE" : preset.type;
  if (activeCategoryTypes.get(preset.categoryId) === expectedType) {
    return preset.categoryId;
  }

  missingRefs.push("category");
  return null;
};

export const resolvePresetFormPatch = (
  preset: TransactionPreset,
  context: ResolvePresetFormContext,
): ResolvedPresetFormPatch => {
  const missingRefs: PresetMissingRef[] = [];
  const activeAssetIds = new Set(
    context.activeAssets
      .filter((asset) => !asset.isArchived && !asset.deletedAt)
      .map((asset) => asset.id),
  );
  const activeCategoryTypes = new Map(
    context.categories
      .filter((category) => !category.deletedAt)
      .map((category) => [category.id, category.type]),
  );

  let assetId: string | null = null;
  if (preset.assetId) {
    if (activeAssetIds.has(preset.assetId)) {
      assetId = preset.assetId;
    } else {
      missingRefs.push("asset");
    }
  }

  const toAssetId =
    preset.type === "TRANSFER"
      ? resolveTransferTargetAsset(
          preset.toAssetId,
          assetId,
          activeAssetIds,
          missingRefs,
        )
      : "";

  const categoryId = resolvePresetCategoryId(
    preset,
    toAssetId,
    activeCategoryTypes,
    missingRefs,
  );

  return {
    assetId,
    toAssetId,
    categoryId,
    note: preset.note ?? "",
    transactionDate: resolvePresetDate(preset.fixedTime, context.now),
    missingRefs,
  };
};

export const buildDefaultPresetLabel = (params: {
  type: TransactionType;
  note?: string | null;
  assetName?: string | null;
  toAssetName?: string | null;
  isExternalTransfer?: boolean;
  externalLabel?: string;
  categoryName?: string | null;
  fallbackLabel: string;
}): string => {
  const noteLabel = normalizePresetLabel(params.note);
  if (noteLabel) return noteLabel;

  const assetName = params.assetName?.trim();
  const targetName = params.isExternalTransfer
    ? params.externalLabel?.trim()
    : params.toAssetName?.trim();

  if (params.type === "TRANSFER" && assetName && targetName) {
    return `${assetName} → ${targetName}`.slice(0, MAX_PRESET_LABEL_LENGTH);
  }

  const categoryName = params.categoryName?.trim();
  if ((params.type === "EXPENSE" || params.type === "INCOME") && categoryName) {
    return categoryName.slice(0, MAX_PRESET_LABEL_LENGTH);
  }

  return (assetName || params.fallbackLabel)
    .trim()
    .slice(0, MAX_PRESET_LABEL_LENGTH);
};
