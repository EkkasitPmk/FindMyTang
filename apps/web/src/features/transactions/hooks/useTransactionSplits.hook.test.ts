import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category } from "@/shared/lib/types/category.type";
import type { TransactionResponse } from "@/shared/lib/types/transaction.type";
import { MAX_SPLIT_ITEMS } from "../helpers/transaction-split.helper";
import { useTransactionSplits } from "./useTransactionSplits.hook";

const mockCategories: Category[] = [
  {
    id: "cat-food",
    name: "Food",
    type: "EXPENSE",
    isSystem: false,
    deletedAt: null,
  },
  {
    id: "cat-home",
    name: "Household",
    type: "EXPENSE",
    isSystem: false,
    deletedAt: null,
  },
];

describe("useTransactionSplits", () => {
  const setValue = vi.fn();
  const setAmountDigits = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("starts in single mode and enters Auto-sum split mode when initialAmount is 0", () => {
    const { result } = renderHook(() =>
      useTransactionSplits({
        setValue,
        setAmountDigits,
        currentAmount: 0,
        currentParentNote: "",
      }),
    );

    expect(result.current.isSplitMode).toBe(false);
    expect(result.current.splitRows).toEqual([]);

    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });

    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(false);
    expect(result.current.splitRows).toHaveLength(2);
    expect(result.current.splitRows[0].categoryId).toBe("cat-food");
    expect(result.current.splitRows[1].categoryId).toBe("cat-home");
    expect(result.current.activeSplitCategoryIds).toEqual([
      "cat-food",
      "cat-home",
    ]);
  });

  it("falls back to first category or empty when currentCategoryId is undefined or only 1 category exists", () => {
    const { result } = renderHook(() =>
      useTransactionSplits({
        setValue,
        setAmountDigits,
        currentAmount: 0,
        currentParentNote: "",
      }),
    );

    act(() => {
      result.current.enterSplitMode(0, undefined, []);
    });

    expect(result.current.splitRows[0].categoryId).toBe("");
    expect(result.current.splitRows[1].categoryId).toBe("");
  });

  it("enters Target-Total mode when initialAmount > 0 and supports manual top edit", () => {
    const { result } = renderHook(
      ({ currentAmount }) =>
        useTransactionSplits({
          setValue,
          setAmountDigits,
          currentAmount,
          currentParentNote: "",
        }),
      { initialProps: { currentAmount: 850 } },
    );

    // Calling handleTopAmountManualEdit before split mode is a no-op
    act(() => {
      result.current.handleTopAmountManualEdit();
    });
    expect(result.current.isManualTotal).toBe(false);

    act(() => {
      result.current.enterSplitMode(850, "cat-food", mockCategories);
    });

    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(result.current.balance.targetTotalAmount).toBe(850);
  });

  it("auto-sums top amount in Auto-sum mode and switches to Target-Total on manual top edit", () => {
    const { result, rerender } = renderHook(
      ({ currentAmount }) =>
        useTransactionSplits({
          setValue,
          setAmountDigits,
          currentAmount,
          currentParentNote: "",
        }),
      { initialProps: { currentAmount: 0 } },
    );

    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });

    const firstId = result.current.splitRows[0].id;
    const secondId = result.current.splitRows[1].id;

    act(() => {
      result.current.updateSplitRow(firstId, { amountDigits: "30050" });
    });
    expect(setAmountDigits).toHaveBeenCalledWith("30050");
    expect(setValue).toHaveBeenCalledWith("amount", 300.5, {
      shouldValidate: false,
      shouldTouch: false,
    });

    // Updating note only does not resync amount
    setAmountDigits.mockClear();
    act(() => {
      result.current.updateSplitRow(secondId, { note: "Coffee" });
    });
    expect(setAmountDigits).not.toHaveBeenCalled();

    // Clearing amount to 0 sets empty digits
    act(() => {
      result.current.updateSplitRow(firstId, { amountDigits: "" });
    });
    expect(setAmountDigits).toHaveBeenCalledWith("");
    expect(setValue).toHaveBeenCalledWith("amount", 0, {
      shouldValidate: false,
      shouldTouch: false,
    });

    // Switch to manual total and fill remaining
    act(() => {
      result.current.updateSplitRow(firstId, { amountDigits: "30000" });
      result.current.handleTopAmountManualEdit();
    });
    expect(result.current.isManualTotal).toBe(true);

    rerender({ currentAmount: 500 });
    expect(result.current.balance.remainingAmount).toBe(200);

    act(() => {
      result.current.fillRemainingIntoRow(secondId);
    });
    expect(result.current.splitRows[1].amountDigits).toBe("20000");

    // Calling fillRemaining when balanced (diffSatang === 0) is a no-op
    act(() => {
      result.current.fillRemainingIntoRow(firstId);
    });
    expect(result.current.splitRows[0].amountDigits).toBe("30000");

    // syncTotalToSplitSum switches back to Auto-sum and syncs top amount
    act(() => {
      result.current.syncTotalToSplitSum();
    });
    expect(result.current.isManualTotal).toBe(false);
    expect(setAmountDigits).toHaveBeenLastCalledWith("50000");
  });

  it("adds rows up to MAX_SPLIT_ITEMS and removes rows with auto-sum or auto-collapse to single", () => {
    const { result } = renderHook(
      ({ currentParentNote }) =>
        useTransactionSplits({
          setValue,
          setAmountDigits,
          currentAmount: 0,
          currentParentNote,
        }),
      { initialProps: { currentParentNote: "" } },
    );

    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });

    act(() => {
      result.current.addSplitRow("cat-home");
    });
    expect(result.current.splitRows).toHaveLength(3);

    const [row0, row1, row2] = result.current.splitRows;
    act(() => {
      result.current.updateSplitRow(row0.id, {
        amountDigits: "10000",
        note: "Noodles",
      });
      result.current.updateSplitRow(row1.id, { amountDigits: "20000" });
      result.current.updateSplitRow(row2.id, { amountDigits: "5000" });
    });

    // Removing 1 row from 3 keeps split mode active and updates auto-sum to 300
    act(() => {
      result.current.removeSplitRow(row2.id);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.splitRows).toHaveLength(2);
    expect(setAmountDigits).toHaveBeenLastCalledWith("30000");

    // Removing another row leaves 1 -> auto-collapses inheriting row0's category, amount, and note
    setValue.mockClear();
    act(() => {
      result.current.removeSplitRow(row1.id);
    });
    expect(result.current.isSplitMode).toBe(false);
    expect(result.current.splitRows).toEqual([]);
    expect(setValue).toHaveBeenCalledWith("categoryId", "cat-food", {
      shouldValidate: false,
      shouldTouch: false,
    });
    expect(setValue).toHaveBeenCalledWith("amount", 100, {
      shouldValidate: false,
      shouldTouch: false,
    });
    expect(setValue).toHaveBeenCalledWith("note", "Noodles", {
      shouldValidate: false,
      shouldTouch: false,
    });
  });

  it("caps addSplitRow at MAX_SPLIT_ITEMS and handles manual-total remove & explicit exitSplitMode", () => {
    const { result } = renderHook(() =>
      useTransactionSplits({
        setValue,
        setAmountDigits,
        currentAmount: 500,
        currentParentNote: "Keep existing note",
      }),
    );

    act(() => {
      result.current.enterSplitMode(500, "cat-food", mockCategories);
    });

    // Add rows up to MAX_SPLIT_ITEMS + attempt one extra
    act(() => {
      for (let i = 0; i < MAX_SPLIT_ITEMS; i += 1) {
        result.current.addSplitRow();
      }
    });
    expect(result.current.splitRows).toHaveLength(MAX_SPLIT_ITEMS);
    expect(result.current.canAddMore).toBe(false);

    // Removing a row while isManualTotal === true does not overwrite top amount
    setAmountDigits.mockClear();
    act(() => {
      result.current.removeSplitRow(result.current.splitRows[0].id);
    });
    expect(setAmountDigits).not.toHaveBeenCalled();

    // Explicit exitSplitMode() inherits first non-empty categoryId and keeps top amount
    setValue.mockClear();
    act(() => {
      result.current.exitSplitMode();
    });
    expect(result.current.isSplitMode).toBe(false);
    expect(setValue).toHaveBeenCalledWith("categoryId", "cat-home", {
      shouldValidate: false,
      shouldTouch: false,
    });
    expect(setAmountDigits).not.toHaveBeenCalled();

    // Explicit exitSplitMode when no row has a category skips setting categoryId
    setValue.mockClear();
    act(() => {
      result.current.exitSplitMode();
    });
    expect(setValue).not.toHaveBeenCalledWith(
      "categoryId",
      expect.anything(),
      expect.anything(),
    );

    // Auto-collapse with empty category, 0 amount, and non-empty parent note skips optional updates
    setValue.mockClear();
    setAmountDigits.mockClear();
    act(() => {
      result.current.exitSplitMode({
        id: "r",
        categoryId: "",
        amountDigits: "",
        note: "Child note",
      });
    });
    expect(setAmountDigits).not.toHaveBeenCalled();
    expect(setValue).not.toHaveBeenCalledWith(
      "note",
      expect.anything(),
      expect.anything(),
    );
  });

  it("preserves draft splits across tab changes in Create mode (both Auto-sum and Target-Total) and drops on Edit mode", () => {
    const { result } = renderHook(() =>
      useTransactionSplits({
        setValue,
        setAmountDigits,
        currentAmount: 0,
        currentParentNote: "",
      }),
    );

    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });
    const row0Id = result.current.splitRows[0].id;
    act(() => {
      result.current.updateSplitRow(row0Id, { amountDigits: "25000" });
    });

    // Switch away to INCOME in Create mode -> hides split mode, saves draft
    act(() => {
      result.current.handleTypeTabChange("INCOME", false);
    });
    expect(result.current.isSplitMode).toBe(false);

    // Switch back to EXPENSE in Create mode -> restores draft and syncs auto-sum
    setAmountDigits.mockClear();
    act(() => {
      result.current.handleTypeTabChange("EXPENSE", false);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.splitRows[0].amountDigits).toBe("25000");
    expect(setAmountDigits).toHaveBeenCalledWith("25000");

    // Now switch to manual total, switch tab away, and re-enter via enterSplitMode
    act(() => {
      result.current.handleTopAmountManualEdit();
    });
    act(() => {
      result.current.handleTypeTabChange("TRANSFER", false);
    });
    setAmountDigits.mockClear();
    act(() => {
      result.current.enterSplitMode(900, "cat-food", mockCategories);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(setAmountDigits).not.toHaveBeenCalled();

    // Auto-sum draft restored via enterSplitMode
    act(() => {
      result.current.syncTotalToSplitSum();
    });
    act(() => {
      result.current.handleTypeTabChange("INCOME", false);
    });
    setAmountDigits.mockClear();
    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(setAmountDigits).toHaveBeenCalledWith("25000");

    // Manual-total draft restored via handleTypeTabChange("EXPENSE", false)
    act(() => {
      result.current.handleTopAmountManualEdit();
    });
    act(() => {
      result.current.handleTypeTabChange("INCOME", false);
    });
    setAmountDigits.mockClear();
    act(() => {
      result.current.handleTypeTabChange("EXPENSE", false);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(setAmountDigits).not.toHaveBeenCalled();

    // Switching tab in Edit mode does not save draft
    act(() => {
      result.current.handleTypeTabChange("INCOME", true);
    });
    expect(result.current.isSplitMode).toBe(false);
    act(() => {
      result.current.handleTypeTabChange("EXPENSE", true);
    });
    expect(result.current.isSplitMode).toBe(false);
  });

  it("hydrates from existing split transaction and resets cleanly", () => {
    const { result } = renderHook(() =>
      useTransactionSplits({
        setValue,
        setAmountDigits,
        currentAmount: 500,
        currentParentNote: "",
      }),
    );

    const existingSplitTx = {
      id: "tx-1",
      type: "EXPENSE",
      amount: 500,
      splits: [
        {
          id: "s-2",
          categoryId: "cat-home",
          amount: 200,
          note: "Soap",
          displayOrder: 1,
        },
        {
          id: "s-1",
          categoryId: "cat-food",
          amount: 300,
          note: "Lunch",
          displayOrder: 0,
        },
      ],
    } as unknown as TransactionResponse;

    act(() => {
      result.current.hydrateFromExistingTransaction(existingSplitTx);
    });

    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(result.current.splitRows.map((r) => r.id)).toEqual(["s-1", "s-2"]);
    expect(result.current.splitRows.map((r) => r.amountDigits)).toEqual([
      "30000",
      "20000",
    ]);

    // Clicking single category then re-entering split mode restores the previous split items
    act(() => {
      result.current.exitSplitMode();
    });
    expect(result.current.isSplitMode).toBe(false);
    expect(result.current.splitRows).toEqual([]);

    act(() => {
      result.current.enterSplitMode(500, "cat-food", mockCategories);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(result.current.splitRows.map((r) => r.id)).toEqual(["s-1", "s-2"]);
    expect(result.current.splitRows.map((r) => r.amountDigits)).toEqual([
      "30000",
      "20000",
    ]);

    // Auto-sum draft switches to Target-Total if top amount was modified while in single mode
    act(() => {
      result.current.syncTotalToSplitSum();
    });
    act(() => {
      result.current.exitSplitMode();
    });
    act(() => {
      result.current.enterSplitMode(800, "cat-food", mockCategories);
    });
    expect(result.current.isSplitMode).toBe(true);
    expect(result.current.isManualTotal).toBe(true);
    expect(result.current.splitRows.map((r) => r.id)).toEqual(["s-1", "s-2"]);

    // Hydrating non-split or undefined resets split state
    act(() => {
      result.current.hydrateFromExistingTransaction(undefined);
    });
    expect(result.current.isSplitMode).toBe(false);
    expect(result.current.splitRows).toEqual([]);

    // Explicit resetSplits clears state
    act(() => {
      result.current.enterSplitMode(0, "cat-food", mockCategories);
    });
    act(() => {
      result.current.resetSplits();
    });
    expect(result.current.isSplitMode).toBe(false);
    expect(result.current.splitRows).toEqual([]);
  });
});
