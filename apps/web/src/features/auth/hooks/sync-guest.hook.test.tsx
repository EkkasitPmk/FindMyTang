import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "react-toastify";
import {
  CategoryType,
  TransactionType,
  type LocalAsset,
  type LocalCategory,
  type LocalTransaction,
} from "@/shared/lib/storages/dexie.storage";
import { AssetType } from "@/shared/lib/types/asset.type";
import { authService } from "../services/auth.service";
import { useSyncGuestMutation } from "./sync-guest.hook";

let mockAssets: LocalAsset[] = [];
let mockCategories: LocalCategory[] = [];
let mockTransactions: LocalTransaction[] = [];

vi.mock("../services/auth.service", () => ({
  authService: {
    syncGuest: vi.fn(),
  },
}));

vi.mock("@/shared/lib/storages/guest.storage", () => ({
  useGuestStore: (
    selector: (s: { clearGuestData: () => Promise<void> }) => unknown,
  ) => selector({ clearGuestData: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock("@/shared/lib/storages/dexie.storage", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/shared/lib/storages/dexie.storage")
    >();
  return {
    ...actual,
    db: {
      assets: { toArray: vi.fn(async () => [...mockAssets]) },
      categories: { toArray: vi.fn(async () => [...mockCategories]) },
      transactions: { toArray: vi.fn(async () => [...mockTransactions]) },
    },
  };
});

vi.mock("react-toastify", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/shared/lib/hooks/useTranslation.hook", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const createWrapper = () => {
  const queryClient = new QueryClient();
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  return Wrapper;
};

describe("useSyncGuestMutation split transactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssets = [
      {
        id: "local-asset-1",
        name: "Wallet",
        type: AssetType.CASH,
        balance: 500,
        color: null,
        displayOrder: 0,
        isArchived: false,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        deletedAt: null,
      },
    ];
    mockCategories = [
      {
        id: "local-cat-food",
        name: "Food",
        type: CategoryType.EXPENSE,
        color: null,
        icon: null,
        displayOrder: 0,
        isSystem: false,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        deletedAt: null,
      },
    ];
    mockTransactions = [
      {
        id: "local-tx-split",
        amount: 850,
        date: "2026-12-07T10:00:00.000Z",
        type: TransactionType.EXPENSE,
        assetId: "local-asset-1",
        categoryId: null,
        note: "Tops",
        splits: [
          {
            id: "s1",
            categoryId: "local-cat-food",
            amount: 500,
            note: "Lunch",
            displayOrder: 0,
          },
          {
            id: "s2",
            categoryId: null,
            amount: 350,
            note: null,
            displayOrder: undefined as unknown as number,
          },
        ],
        createdAt: "2026-12-07T10:00:00.000Z",
        updatedAt: "2026-12-07T10:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "local-tx-single",
        amount: 100,
        date: "2026-12-06T10:00:00.000Z",
        type: TransactionType.TRANSFER,
        assetId: "local-asset-1",
        toAssetId: "local-asset-2",
        categoryId: "local-cat-food",
        note: null,
        attachmentUrl: "data:image/png;base64,abc",
        createdAt: "2026-12-06T10:00:00.000Z",
        updatedAt: "2026-12-06T10:00:00.000Z",
        deletedAt: null,
      },
      {
        id: "local-tx-single-no-cat",
        amount: 50,
        date: "2026-12-05T10:00:00.000Z",
        type: TransactionType.ADJUSTMENT,
        assetId: "local-asset-1",
        categoryId: null,
        note: null,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-05T10:00:00.000Z",
        deletedAt: null,
      },
    ];
  });

  it("maps guest assets, categories, single and split transactions when syncing to cloud", async () => {
    vi.mocked(authService.syncGuest).mockResolvedValueOnce({
      success: true,
      syncedAssetsCount: 1,
      syncedCategoriesCount: 1,
      syncedTransactionsCount: 3,
    });

    const { result } = renderHook(() => useSyncGuestMutation(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(authService.syncGuest).toHaveBeenCalledWith({
      assets: [
        {
          localId: "local-asset-1",
          name: "Wallet",
          type: AssetType.CASH,
          balance: 500,
          color: undefined,
          displayOrder: 0,
          isArchived: false,
          includeInSnapshot: true,
          savingsAmount: 0,
          deletedAt: null,
        },
      ],
      categories: [
        {
          localId: "local-cat-food",
          name: "Food",
          type: CategoryType.EXPENSE,
          color: undefined,
          icon: undefined,
          displayOrder: 0,
          isSystem: false,
          deletedAt: null,
        },
      ],
      transactions: [
        {
          localId: "local-tx-split",
          localAssetId: "local-asset-1",
          localToAssetId: undefined,
          localCategoryId: undefined,
          type: "EXPENSE",
          amount: 850,
          note: "Tops",
          date: "2026-12-07T10:00:00.000Z",
          attachmentUrl: undefined,
          deletedAt: null,
          splits: [
            {
              localCategoryId: "local-cat-food",
              amount: 500,
              note: "Lunch",
              displayOrder: 0,
            },
            {
              localCategoryId: null,
              amount: 350,
              note: undefined,
              displayOrder: 1,
            },
          ],
        },
        {
          localId: "local-tx-single",
          localAssetId: "local-asset-1",
          localToAssetId: "local-asset-2",
          localCategoryId: "local-cat-food",
          type: "TRANSFER",
          amount: 100,
          note: undefined,
          date: "2026-12-06T10:00:00.000Z",
          attachmentUrl: "data:image/png;base64,abc",
          deletedAt: null,
        },
        {
          localId: "local-tx-single-no-cat",
          localAssetId: "local-asset-1",
          localToAssetId: undefined,
          localCategoryId: undefined,
          type: "ADJUSTMENT",
          amount: 50,
          note: undefined,
          date: "2026-12-05T10:00:00.000Z",
          attachmentUrl: undefined,
          deletedAt: null,
        },
      ],
    });
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("handles empty sync, unsuccessful sync, and API errors", async () => {
    mockAssets = [];
    mockCategories = [];
    mockTransactions = [];

    const { result } = renderHook(() => useSyncGuestMutation(), {
      wrapper: createWrapper(),
    });

    vi.mocked(authService.syncGuest).mockResolvedValueOnce({
      success: true,
    });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(toast.info).toHaveBeenCalledWith("guestSyncEmpty");

    vi.mocked(authService.syncGuest).mockResolvedValueOnce({
      success: false,
    });
    await act(async () => {
      await result.current.mutateAsync();
    });

    vi.mocked(authService.syncGuest).mockRejectedValueOnce({
      response: { data: { message: ["Array error"] } },
      message: "fallback",
    });
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeDefined();
    });

    vi.mocked(authService.syncGuest).mockRejectedValueOnce({
      response: { data: { message: "String error" } },
      message: "fallback",
    });
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeDefined();
    });

    vi.mocked(authService.syncGuest).mockRejectedValueOnce(
      new Error("Network error"),
    );
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeDefined();
    });

    expect(toast.error).toHaveBeenCalledTimes(3);
  });
});
