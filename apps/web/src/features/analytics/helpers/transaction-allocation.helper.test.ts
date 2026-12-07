import { describe, expect, it } from "vitest";
import {
  TransactionType,
  type LocalTransaction,
} from "@/shared/lib/storages/dexie.storage";
import {
  extractLocalMatchedCategorySummary,
  matchesLocalDrilldownCategory,
  resolveLocalAllocationCategoryKey,
  resolveLocalTransactionAllocations,
} from "./transaction-allocation.helper";

const baseTx: LocalTransaction = {
  id: "tx-1",
  amount: 850,
  date: "2026-12-07T10:00:00.000Z",
  type: TransactionType.EXPENSE,
  assetId: "asset-1",
  categoryId: null,
  note: "Tops Market",
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

describe("transaction-allocation.helper", () => {
  it("resolves single-category transaction as one allocation (including nullish categoryId/note)", () => {
    const single: LocalTransaction = {
      ...baseTx,
      amount: 150,
      categoryId: "cat-food",
      note: "Noodles",
    };

    expect(resolveLocalTransactionAllocations(single)).toEqual([
      { categoryId: "cat-food", amount: 150, note: "Noodles" },
    ]);

    const uncategorizedSingle: LocalTransaction = {
      ...baseTx,
      amount: 90,
      categoryId: undefined,
      note: undefined,
    };

    expect(resolveLocalTransactionAllocations(uncategorizedSingle)).toEqual([
      { categoryId: null, amount: 90, note: null },
    ]);
  });

  it("resolves split transaction sorted by displayOrder", () => {
    const splitTx: LocalTransaction = {
      ...baseTx,
      splits: [
        {
          id: "s-2",
          categoryId: "cat-home",
          amount: 350,
          note: "Tissue",
          displayOrder: 1,
        },
        {
          id: "s-1",
          categoryId: "cat-food",
          amount: 500,
          note: "Lunch",
          displayOrder: 0,
        },
      ],
    };

    expect(resolveLocalTransactionAllocations(splitTx)).toEqual([
      { categoryId: "cat-food", amount: 500, note: "Lunch" },
      { categoryId: "cat-home", amount: 350, note: "Tissue" },
    ]);
  });

  it("maps uncategorized keys by transaction type", () => {
    expect(resolveLocalAllocationCategoryKey("EXPENSE", "cat-1")).toBe("cat-1");
    expect(resolveLocalAllocationCategoryKey("EXPENSE", null)).toBe(
      "uncategorized",
    );
    expect(resolveLocalAllocationCategoryKey("ADJUSTMENT", null)).toBe(
      "uncategorized_adjustment",
    );
    expect(resolveLocalAllocationCategoryKey("TRANSFER", null)).toBe(
      "uncategorized_transfer",
    );
  });

  it("matches drilldown categories accurately", () => {
    expect(matchesLocalDrilldownCategory("EXPENSE", "cat-1", "cat-1")).toBe(
      true,
    );
    expect(
      matchesLocalDrilldownCategory("EXPENSE", null, "uncategorized"),
    ).toBe(true);
    expect(
      matchesLocalDrilldownCategory("TRANSFER", null, "uncategorized"),
    ).toBe(false);
    expect(
      matchesLocalDrilldownCategory("TRANSFER", null, "uncategorized_transfer"),
    ).toBe(true);
    expect(
      matchesLocalDrilldownCategory(
        "ADJUSTMENT",
        null,
        "uncategorized_adjustment",
      ),
    ).toBe(true);
  });

  it("merges duplicate-category splits per receipt and falls back to parent note", () => {
    const splitTx: LocalTransaction = {
      ...baseTx,
      splits: [
        {
          id: "s-1",
          categoryId: "cat-food",
          amount: 300.1,
          note: "Bento",
          displayOrder: 0,
        },
        {
          id: "s-2",
          categoryId: "cat-food",
          amount: 199.9,
          note: "Coffee",
          displayOrder: 1,
        },
        {
          id: "s-3",
          categoryId: "cat-home",
          amount: 350,
          note: null,
          displayOrder: 2,
        },
      ],
    };

    expect(extractLocalMatchedCategorySummary(splitTx, "cat-food")).toEqual({
      amount: 500,
      note: "Bento, Coffee",
      isSplit: true,
      totalAmount: 850,
    });

    expect(extractLocalMatchedCategorySummary(splitTx, "cat-home")).toEqual({
      amount: 350,
      note: "Tops Market",
      isSplit: true,
      totalAmount: 850,
    });

    expect(
      extractLocalMatchedCategorySummary(splitTx, "uncategorized"),
    ).toBeNull();

    const splitNoNotes: LocalTransaction = {
      ...baseTx,
      note: null,
      splits: [
        {
          id: "s-1",
          categoryId: "cat-food",
          amount: 500,
          note: "   ",
          displayOrder: 0,
        },
        {
          id: "s-2",
          categoryId: undefined,
          amount: 350,
          note: undefined,
          displayOrder: 1,
        },
      ],
    };

    expect(
      extractLocalMatchedCategorySummary(splitNoNotes, "cat-food"),
    ).toEqual({
      amount: 500,
      note: null,
      isSplit: true,
      totalAmount: 850,
    });
    expect(
      extractLocalMatchedCategorySummary(splitNoNotes, "uncategorized"),
    ).toEqual({
      amount: 350,
      note: null,
      isSplit: true,
      totalAmount: 850,
    });

    const singleTx: LocalTransaction = {
      ...baseTx,
      amount: 120,
      categoryId: "cat-food",
      note: "Pad Thai",
    };
    expect(extractLocalMatchedCategorySummary(singleTx, "cat-food")).toEqual({
      amount: 120,
      note: "Pad Thai",
      isSplit: false,
      totalAmount: undefined,
    });
  });
});
