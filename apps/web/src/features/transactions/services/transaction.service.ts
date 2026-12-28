import http from "@/shared/lib/api/http";
import {
  CreateTransactionPayload,
  CreateTransactionSplitInput,
  LocalTransactionSplit,
  TransactionQuery,
  UpdateTransactionRequest,
  TransactionResponse,
  PaginatedTransactionResponse,
  TransactionType,
} from "@/shared/lib/types/transaction.type";
import { useGuestStore } from "@/shared/lib/storages/guest.storage";
import {
  db,
  LocalCategory,
  LocalTransaction,
  TransactionType as DexieTransactionType,
} from "@/shared/lib/storages/dexie.storage";
import { v4 as uuidv4 } from "uuid";
import {
  transactionResponseSchema,
  paginatedTransactionResponseSchema,
} from "../schemas/transaction.response.schema";

const MAX_TRANSACTION_SPLITS = 50;
const MAX_FETCH_ALL_RANGE_MS = 367 * 24 * 60 * 60 * 1000;

const assertGuestFetchAllDateRange = (from?: string, to?: string) => {
  if (!from || !to) {
    throw new Error(
      'pagination="all" requires both "from" and "to" date filters',
    );
  }

  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (
    Number.isNaN(fromDate.getTime()) ||
    Number.isNaN(toDate.getTime()) ||
    fromDate > toDate
  ) {
    throw new Error('Invalid date range for pagination="all"');
  }

  if (toDate.getTime() - fromDate.getTime() > MAX_FETCH_ALL_RANGE_MS) {
    throw new Error(
      'Date range exceeds maximum allowed span for pagination="all"',
    );
  }
};

const toSatang = (amount: number): number => Math.round(Number(amount) * 100);

const mapCategoryRelation = (category: LocalCategory) => ({
  id: category.id,
  name: category.name,
  type: category.type as string,
  color: category.color ?? undefined,
  icon: category.icon ?? undefined,
});

const mapSplitsWithCategories = (
  splits: LocalTransactionSplit[],
  categoryMap: Map<string, LocalCategory>,
) =>
  [...splits]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((split) => {
      const category = split.categoryId
        ? categoryMap.get(split.categoryId)
        : undefined;
      return {
        id: split.id,
        categoryId: split.categoryId ?? null,
        amount: split.amount,
        note: split.note ?? null,
        displayOrder: split.displayOrder,
        category: category ? mapCategoryRelation(category) : undefined,
      };
    });

const validateAndBuildLocalSplits = (
  type: TransactionType,
  totalAmount: number,
  splits: CreateTransactionSplitInput[],
): LocalTransactionSplit[] => {
  if (type !== "EXPENSE") {
    throw new Error("Splits are only supported for EXPENSE transactions");
  }
  if (splits.length < 2) {
    throw new Error("Split transactions must contain at least 2 items");
  }
  if (splits.length > MAX_TRANSACTION_SPLITS) {
    throw new Error(
      `Split transactions cannot exceed ${MAX_TRANSACTION_SPLITS} items`,
    );
  }

  let splitSumSatang = 0;
  for (const split of splits) {
    if (!split.categoryId) {
      throw new Error("Each split must have a category");
    }
    if (!Number.isFinite(split.amount) || split.amount <= 0) {
      throw new Error("Each split amount must be greater than 0");
    }
    splitSumSatang += toSatang(split.amount);
  }

  if (totalAmount <= 0 || splitSumSatang !== toSatang(totalAmount)) {
    throw new Error("Split amounts must equal the transaction total amount");
  }

  return splits.map((split, index) => ({
    id: uuidv4(),
    categoryId: split.categoryId,
    amount: split.amount,
    note: split.note ?? null,
    displayOrder: split.displayOrder ?? index,
  }));
};

const appendPayloadToFormData = (
  formData: FormData,
  payload: Record<string, unknown>,
) => {
  Object.entries(payload).forEach(([key, value]) => {
    formData.append(
      key,
      typeof value === "object" && value !== null
        ? JSON.stringify(value)
        : String(value),
    );
  });
};

const matchesSplitSearch = (
  splits: LocalTransactionSplit[] | undefined,
  lowerSearch: string,
  normalizedSearch: string,
  categoryMap: Map<string, string>,
): boolean => {
  if (!splits?.length) return false;
  return splits.some((split) => {
    const noteMatch = Boolean(split.note?.toLowerCase().includes(lowerSearch));
    const categoryMatch = split.categoryId
      ? Boolean(categoryMap.get(split.categoryId)?.includes(lowerSearch))
      : false;
    const amountMatch =
      normalizedSearch !== "" &&
      Math.abs(Number(split.amount)).toFixed(2).includes(normalizedSearch);
    return noteMatch || categoryMatch || amountMatch;
  });
};

const assertExistingGuestSplitMetadataUpdateAllowed = (
  existing: LocalTransaction,
  data: UpdateTransactionRequest,
  nextType: TransactionType,
) => {
  if (nextType !== "EXPENSE") {
    throw new Error(
      "Cannot change type of a split transaction without clearing splits",
    );
  }
  if (
    data.amount !== undefined &&
    toSatang(data.amount) !== toSatang(existing.amount)
  ) {
    throw new Error(
      "Cannot change amount of a split transaction without providing updated splits",
    );
  }
  if (data.categoryId) {
    throw new Error(
      "Cannot set categoryId on a split transaction without clearing splits",
    );
  }
};

const resolveUpdatedGuestSplits = (
  existing: LocalTransaction,
  data: UpdateTransactionRequest,
  nextType: TransactionType,
  nextAmount: number,
): {
  splits: LocalTransactionSplit[] | undefined;
  isSplitAfterUpdate: boolean;
} => {
  const existingSplits = existing.splits ?? [];

  if (data.splits !== undefined) {
    if (data.splits.length > 0) {
      return {
        splits: validateAndBuildLocalSplits(nextType, nextAmount, data.splits),
        isSplitAfterUpdate: true,
      };
    }
    const isIncomeOrExpense = nextType === "INCOME" || nextType === "EXPENSE";
    const hasCategory = Boolean(data.categoryId || existing.categoryId);
    if (isIncomeOrExpense && !hasCategory) {
      throw new Error("Category is required for income/expense");
    }
    return { splits: [], isSplitAfterUpdate: false };
  }

  if (existingSplits.length > 0) {
    assertExistingGuestSplitMetadataUpdateAllowed(existing, data, nextType);
    return { splits: existingSplits, isSplitAfterUpdate: true };
  }

  return { splits: existing.splits, isSplitAfterUpdate: false };
};

const mapLocalToTransactionResponse = async (
  t: LocalTransaction,
): Promise<TransactionResponse> => {
  const mapped = {
    ...t,
    transactionDate: t.date,
    type: t.type as unknown as TransactionType,
  } as unknown as TransactionResponse;

  if (
    t.categoryId &&
    t.type !== ("ADJUSTMENT" as unknown as DexieTransactionType)
  ) {
    const category = await db.categories.get(t.categoryId);
    if (category) {
      mapped.category = mapCategoryRelation(category);
    }
  }

  if (t.splits) {
    const uniqueCategoryIds = Array.from(
      new Set(
        t.splits
          .map((split) => split.categoryId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const fetchedCategories = await Promise.all(
      uniqueCategoryIds.map((id) => db.categories.get(id)),
    );
    const splitCategoryMap = new Map<string, LocalCategory>();
    fetchedCategories.forEach((cat) => {
      if (cat) splitCategoryMap.set(cat.id, cat);
    });
    mapped.splits = mapSplitsWithCategories(t.splits, splitCategoryMap);
  }

  if (t.assetId) {
    const asset = await db.assets.get(t.assetId);
    if (asset) {
      mapped.asset = {
        id: asset.id,
        name: asset.name,
        type: asset.type as string,
        balance: asset.balance,
      };
    }
  }

  if (t.toAssetId) {
    const toAsset = await db.assets.get(t.toAssetId);
    if (toAsset) {
      mapped.toAsset = {
        id: toAsset.id,
        name: toAsset.name,
        type: toAsset.type as string,
        balance: toAsset.balance,
      };
    }
  }

  return mapped;
};

const updateAssetBalance = async (assetId: string, delta: number) => {
  if (delta === 0) return;
  const asset = await db.assets.get(assetId);
  if (asset) {
    asset.balance = Number(asset.balance) + delta;
    asset.updatedAt = new Date().toISOString();
    asset.syncStatus = "pending";
    await db.assets.put(asset);
  }
};

const applyTransactionToAssets = async (
  tx: LocalTransaction,
  isReverting = false,
) => {
  const multiplier = isReverting ? -1 : 1;
  const amount = Number(tx.amount);

  if (
    tx.type === ("INCOME" as unknown as DexieTransactionType) ||
    tx.type === ("ADJUSTMENT" as unknown as DexieTransactionType)
  ) {
    await updateAssetBalance(tx.assetId, amount * multiplier);
  } else if (tx.type === ("EXPENSE" as unknown as DexieTransactionType)) {
    await updateAssetBalance(tx.assetId, -amount * multiplier);
  } else if (tx.type === ("TRANSFER" as unknown as DexieTransactionType)) {
    await updateAssetBalance(tx.assetId, -amount * multiplier);
    if (tx.toAssetId) {
      await updateAssetBalance(tx.toAssetId, amount * multiplier);
    }
  }
};

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Failed to read file as Base64"));
  });
};

const createGuestTransactionApi = async (
  data: CreateTransactionPayload,
  type: TransactionType,
): Promise<TransactionResponse> => {
  let amount = data.amount;
  if (type === "ADJUSTMENT") {
    const asset = await db.assets.get(data.assetId);
    if (asset) {
      amount = data.amount - Number(asset.balance);
    }
  }

  const rawSplits = "splits" in data ? data.splits : undefined;
  const localSplits =
    rawSplits && rawSplits.length > 0
      ? validateAndBuildLocalSplits(type, amount, rawSplits)
      : undefined;

  let attachmentUrl = null;
  if (data.file) {
    attachmentUrl = await fileToBase64(data.file);
  }

  const resolvedCategoryId =
    type !== "ADJUSTMENT" && "categoryId" in data && data.categoryId
      ? data.categoryId
      : null;

  const newTx: LocalTransaction = {
    id: uuidv4(),
    amount: amount,
    date: data.transactionDate,
    type: type as unknown as DexieTransactionType,
    assetId: data.assetId,
    categoryId: localSplits ? null : resolvedCategoryId,
    toAssetId:
      "toAssetId" in data && data.toAssetId !== "EXTERNAL"
        ? data.toAssetId
        : null,
    note: data.note || null,
    attachmentUrl,
    ...(localSplits ? { splits: localSplits } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
    syncStatus: "pending" as const,
  };

  await db.transactions.add(newTx);
  await applyTransactionToAssets(newTx);
  return mapLocalToTransactionResponse(newTx);
};

const createCloudTransactionApi = async (
  data: CreateTransactionPayload,
  type: TransactionType,
): Promise<TransactionResponse> => {
  const payload: Record<string, unknown> = {
    type,
    assetId: data.assetId,
    amount: data.amount,
    date: data.transactionDate,
  };

  if (data.note) payload.note = data.note;
  if ("categoryId" in data && data.categoryId)
    payload.categoryId = data.categoryId;
  if ("toAssetId" in data && data.toAssetId && data.toAssetId !== "EXTERNAL") {
    payload.toAssetId = data.toAssetId;
  }
  if ("splits" in data && data.splits && data.splits.length > 0) {
    payload.splits = data.splits;
  }

  if (data.file) {
    const formData = new FormData();
    appendPayloadToFormData(formData, payload);

    const arrayBuffer = await data.file.arrayBuffer();
    const safeBlob = new Blob([arrayBuffer], { type: data.file.type });
    formData.append("file", safeBlob, data.file.name);

    const response = await http.post<TransactionResponse>(
      "/transactions",
      formData,
    );

    return transactionResponseSchema.parse(response.data);
  }

  const response = await http.post<TransactionResponse>(
    "/transactions",
    payload,
  );
  return transactionResponseSchema.parse(response.data);
};

export const createTransactionApi = async (
  data: CreateTransactionPayload,
  type: TransactionType,
): Promise<TransactionResponse> => {
  if (useGuestStore.getState().isGuest) {
    return createGuestTransactionApi(data, type);
  }
  return createCloudTransactionApi(data, type);
};

export const getTransactionsApi = async (
  query?: TransactionQuery,
  signal?: AbortSignal,
) => {
  if (useGuestStore.getState().isGuest) {
    const isFetchAll = query?.pagination === "all";
    if (isFetchAll) assertGuestFetchAllDateRange(query?.from, query?.to);

    let all = await db.transactions.toArray();

    if (!query?.isDeleted) all = all.filter((t) => !t.deletedAt);

    if (query?.assetId)
      all = all.filter(
        (t) => t.assetId === query.assetId || t.toAssetId === query.assetId,
      );
    if (query?.type)
      all = all.filter(
        (t) => t.type === (query.type as unknown as DexieTransactionType),
      );
    if (query?.categoryId) {
      all = all.filter(
        (t) =>
          t.categoryId === query.categoryId ||
          Boolean(t.splits?.some((s) => s.categoryId === query.categoryId)),
      );
    }

    if (query?.from && query?.to) {
      all = all.filter((t) => t.date >= query.from! && t.date <= query.to!);
    }

    if (query?.searchKeyword) {
      const lowerSearch = query.searchKeyword.toLowerCase();
      const normalizedSearch = query.searchKeyword.replace(/[฿,\s+-]/g, "");

      const [categories, assets] = await Promise.all([
        db.categories.toArray(),
        db.assets.toArray(),
      ]);
      const categoryMap = new Map(
        categories.map((c) => [c.id, c.name.toLowerCase()]),
      );
      const assetMap = new Map(assets.map((a) => [a.id, a.name.toLowerCase()]));

      all = all.filter((t) => {
        const noteMatch = t.note?.toLowerCase().includes(lowerSearch);
        const categoryMatch = t.categoryId
          ? categoryMap.get(t.categoryId)?.includes(lowerSearch)
          : false;
        const assetMatch = t.assetId
          ? assetMap.get(t.assetId)?.includes(lowerSearch)
          : false;
        const toAssetMatch = t.toAssetId
          ? assetMap.get(t.toAssetId)?.includes(lowerSearch)
          : false;
        const typeMatch = t.type.toLowerCase().includes(lowerSearch);
        const amountMatch =
          normalizedSearch !== "" &&
          Math.abs(Number(t.amount)).toFixed(2).includes(normalizedSearch);
        const splitMatch = matchesSplitSearch(
          t.splits,
          lowerSearch,
          normalizedSearch,
          categoryMap,
        );

        return (
          noteMatch ||
          categoryMatch ||
          assetMatch ||
          toAssetMatch ||
          typeMatch ||
          amountMatch ||
          splitMatch
        );
      });
    }

    // Sort
    const sortType = query?.sortType || "DATE_NEWEST";

    all.sort((a, b) => {
      if (sortType === "DATE_OLDEST") {
        return (a.date || "").localeCompare(b.date || "");
      }
      if (sortType === "AMOUNT_HIGHEST") {
        return Number(b.amount) - Number(a.amount);
      }
      if (sortType === "AMOUNT_LOWEST") {
        return Number(a.amount) - Number(b.amount);
      }
      if (sortType === "asc") return (a.date || "").localeCompare(b.date || "");
      return (b.date || "").localeCompare(a.date || "");
    });

    const total = all.length;
    const page = isFetchAll ? 1 : query?.page || 1;
    const limit = isFetchAll ? total : query?.limit || 20;
    const totalPages = isFetchAll
      ? total > 0
        ? 1
        : 0
      : Math.ceil(total / limit);
    const paginatedData = isFetchAll
      ? all
      : all.slice((page - 1) * limit, page * limit);

    const [categories, assets] = await Promise.all([
      db.categories.toArray(),
      db.assets.toArray(),
    ]);
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const assetMap = new Map(assets.map((a) => [a.id, a]));

    const mappedItems = paginatedData.map((t) => {
      const mapped = {
        ...t,
        transactionDate: t.date,
        type: t.type as unknown as TransactionType,
      } as unknown as TransactionResponse;

      if (t.categoryId) {
        const category = categoryMap.get(t.categoryId);
        if (category) {
          mapped.category = mapCategoryRelation(category);
        }
      }

      if (t.splits) {
        mapped.splits = mapSplitsWithCategories(t.splits, categoryMap);
      }

      if (t.assetId) {
        const asset = assetMap.get(t.assetId);
        if (asset) {
          mapped.asset = {
            id: asset.id,
            name: asset.name,
            type: asset.type as string,
            balance: asset.balance,
          };
        }
      }

      if (t.toAssetId) {
        const toAsset = assetMap.get(t.toAssetId);
        if (toAsset) {
          mapped.toAsset = {
            id: toAsset.id,
            name: toAsset.name,
            type: toAsset.type as string,
            balance: toAsset.balance,
          };
        }
      }

      return mapped;
    });

    return paginatedTransactionResponseSchema.parse({
      items: mappedItems,
      meta: { total, page, limit, totalPages },
    });
  }

  const { data } = await http.get<PaginatedTransactionResponse>(
    "/transactions",
    { params: query, signal },
  );
  return paginatedTransactionResponseSchema.parse(data);
};

export const getAvailableDatesApi = async (
  assetId?: string,
  isDeleted?: boolean,
) => {
  if (useGuestStore.getState().isGuest) {
    let all = await db.transactions.toArray();
    if (isDeleted) {
      all = all.filter((t) => t.deletedAt);
    } else {
      all = all.filter((t) => !t.deletedAt);
    }
    if (assetId)
      all = all.filter((t) => t.assetId === assetId || t.toAssetId === assetId);

    const MONTHS = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    const map: Record<string, string[]> = {};
    all.forEach((t) => {
      const date = new Date(t.date);
      const year = date.getFullYear().toString();
      const month = MONTHS[date.getMonth()];
      if (!map[year]) map[year] = [];
      if (!map[year].includes(month)) map[year].push(month);
    });
    return map;
  }

  const { data } = await http.get<Record<string, string[]>>(
    "/transactions/available-dates",
    {
      params: { assetId, isDeleted },
    },
  );
  return data;
};

export const getTransactionApi = async (id: string) => {
  if (useGuestStore.getState().isGuest) {
    const t = await db.transactions.get(id);
    if (!t) throw new Error("Transaction not found");
    return mapLocalToTransactionResponse(t);
  }
  const { data } = await http.get<TransactionResponse>(`/transactions/${id}`);
  return data;
};

export const getTransactionYearsApi = async (): Promise<number[]> => {
  if (useGuestStore.getState().isGuest) {
    const all = await db.transactions.filter((t) => !t.deletedAt).toArray();
    const years = new Set(all.map((t) => new Date(t.date).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }
  const response = await http.get<number[]>("/transactions/years");
  return response.data;
};

const resolveGuestAttachmentUpdate = async (
  currentUrl: string | null | undefined,
  data: UpdateTransactionRequest,
): Promise<string | null> => {
  if (data.file) return fileToBase64(data.file);
  if (data.attachmentUrl === null) return null;
  return currentUrl ?? null;
};

const resolveGuestToAssetId = (
  existingToAssetId: string | null | undefined,
  dtoToAssetId: string | null | undefined,
): string | null => {
  if (dtoToAssetId === undefined) return existingToAssetId ?? null;
  if (dtoToAssetId === "EXTERNAL" || !dtoToAssetId) return null;
  return dtoToAssetId;
};

const resolveGuestAdjustmentAmount = async (
  updated: LocalTransaction,
  dtoAmount: number | undefined,
): Promise<number> => {
  if (
    updated.type !== ("ADJUSTMENT" as unknown as DexieTransactionType) ||
    dtoAmount === undefined
  ) {
    return updated.amount;
  }
  const asset = await db.assets.get(updated.assetId);
  return asset ? dtoAmount - Number(asset.balance) : updated.amount;
};

const updateGuestTransactionApi = async (
  id: string,
  data: UpdateTransactionRequest,
): Promise<TransactionResponse> => {
  const existing = await db.transactions.get(id);
  if (!existing) throw new Error("Transaction not found");

  const nextType = (data.type ??
    (existing.type as unknown as TransactionType)) as TransactionType;
  const nextAmount = data.amount ?? existing.amount;
  const { splits, isSplitAfterUpdate } = resolveUpdatedGuestSplits(
    existing,
    data,
    nextType,
    nextAmount,
  );

  const attachmentUrl = await resolveGuestAttachmentUpdate(
    existing.attachmentUrl,
    data,
  );
  const deletedAt =
    data.deletedAt === undefined ? existing.deletedAt : data.deletedAt;
  const toAssetId = resolveGuestToAssetId(existing.toAssetId, data.toAssetId);
  const nextCategoryId =
    data.categoryId === undefined
      ? existing.categoryId
      : data.categoryId || null;
  const resolvedCategoryId =
    nextType === "ADJUSTMENT" || isSplitAfterUpdate ? null : nextCategoryId;

  const updated: LocalTransaction = {
    ...existing,
    type: nextType as unknown as DexieTransactionType,
    amount: nextAmount,
    assetId: data.assetId ?? existing.assetId,
    categoryId: resolvedCategoryId,
    toAssetId,
    date: data.transactionDate ?? existing.date,
    note: data.note ?? existing.note,
    attachmentUrl,
    deletedAt,
    ...(splits !== undefined && { splits }),
    updatedAt: new Date().toISOString(),
    syncStatus: "pending" as const,
  };

  if (!existing.deletedAt) {
    await applyTransactionToAssets(existing, true);
  }

  updated.amount = await resolveGuestAdjustmentAmount(updated, data.amount);
  await db.transactions.put(updated);

  if (!updated.deletedAt) {
    await applyTransactionToAssets(updated, false);
  }

  return mapLocalToTransactionResponse(updated);
};

const updateCloudTransactionApi = async (
  id: string,
  data: UpdateTransactionRequest,
): Promise<TransactionResponse> => {
  const payload: Record<string, unknown> = {
    type: data.type,
    assetId: data.assetId,
    amount: data.amount,
    date: data.transactionDate,
  };

  if (data.note !== undefined) payload.note = data.note;
  if (data.toAssetId !== undefined) {
    payload.toAssetId = data.toAssetId === "EXTERNAL" ? "" : data.toAssetId;
  }
  if (data.categoryId !== undefined) payload.categoryId = data.categoryId ?? "";
  if (data.attachmentUrl === null) payload.attachmentUrl = "";
  if (data.deletedAt === null) payload.deletedAt = "null";
  else if (data.deletedAt) payload.deletedAt = data.deletedAt;
  if (data.splits !== undefined) payload.splits = data.splits;

  if (data.file) {
    const formData = new FormData();
    appendPayloadToFormData(formData, payload);

    const arrayBuffer = await data.file.arrayBuffer();
    const safeBlob = new Blob([arrayBuffer], { type: data.file.type });
    formData.append("file", safeBlob, data.file.name);

    const response = await http.patch<TransactionResponse>(
      `/transactions/${id}`,
      formData,
    );

    return transactionResponseSchema.parse(response.data);
  }

  const response = await http.patch<TransactionResponse>(
    `/transactions/${id}`,
    payload,
  );
  return transactionResponseSchema.parse(response.data);
};

export const updateTransactionApi = async (
  id: string,
  data: UpdateTransactionRequest,
): Promise<TransactionResponse> => {
  if (useGuestStore.getState().isGuest) {
    return updateGuestTransactionApi(id, data);
  }
  return updateCloudTransactionApi(id, data);
};

export const deleteTransactionApi = async (
  id: string,
  isHardDelete?: boolean,
): Promise<void> => {
  if (useGuestStore.getState().isGuest) {
    const existing = await db.transactions.get(id);
    if (isHardDelete) {
      if (existing && !existing.deletedAt) {
        await applyTransactionToAssets(existing, true);
      }
      await db.transactions.delete(id);
    } else if (existing) {
      if (!existing.deletedAt) {
        await applyTransactionToAssets(existing, true);
      }
      existing.deletedAt = new Date().toISOString();
      existing.updatedAt = new Date().toISOString();
      existing.syncStatus = "pending";
      await db.transactions.put(existing);
    }
    return;
  }

  await http.delete(`/transactions/${id}`, {
    params: { hardDelete: isHardDelete },
  });
};
