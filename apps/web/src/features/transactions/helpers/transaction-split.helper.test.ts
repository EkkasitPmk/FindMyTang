import { describe, expect, it } from "vitest";
import type { TransactionSplitResponse } from "@/shared/lib/types/transaction.type";
import type { SplitDraftItem } from "../types/transactions.type";
import {
  buildInitialSplitRows,
  calculateSplitBalance,
  createEmptySplitRow,
  MAX_SPLIT_ITEMS,
  toCreateTransactionSplitInputs,
  toSplitAmountDigits,
  toSplitSatang,
  validateSplitRows,
} from "./transaction-split.helper";

describe("transaction-split.helper", () => {
  describe("toSplitSatang", () => {
    it("converts baht amounts to rounded satang integers", () => {
      expect(toSplitSatang(0.1 + 0.2)).toBe(30);
      expect(toSplitSatang(123.45)).toBe(12345);
      expect(toSplitSatang(0)).toBe(0);
    });
  });

  describe("toSplitAmountDigits", () => {
    it("converts positive amounts into ATM digit strings and returns empty for non-positive or non-finite values", () => {
      expect(toSplitAmountDigits(300)).toBe("30000");
      expect(toSplitAmountDigits(12.5)).toBe("1250");
      expect(toSplitAmountDigits(0.05)).toBe("5");
      expect(toSplitAmountDigits(0)).toBe("");
      expect(toSplitAmountDigits(-5)).toBe("");
      expect(toSplitAmountDigits(Number.NaN)).toBe("");
    });
  });

  describe("calculateSplitBalance", () => {
    const makeRow = (id: string, amountDigits: string): SplitDraftItem => ({
      id,
      categoryId: "cat-1",
      amountDigits,
      note: "",
    });

    it("computes remaining amount when split sum is less than target", () => {
      const summary = calculateSplitBalance(
        [makeRow("1", "30000"), makeRow("2", "20000")],
        850,
      );
      expect(summary).toEqual({
        totalSplitSatang: 50000,
        targetTotalSatang: 85000,
        diffSatang: 35000,
        totalSplitAmount: 500,
        targetTotalAmount: 850,
        remainingAmount: 350,
        excessAmount: 0,
        isBalanced: false,
      });
    });

    it("computes excess amount when split sum exceeds target", () => {
      const summary = calculateSplitBalance(
        [makeRow("1", "60000"), makeRow("2", "40000")],
        850,
      );
      expect(summary.excessAmount).toBe(150);
      expect(summary.remainingAmount).toBe(0);
      expect(summary.isBalanced).toBe(false);
    });

    it("marks balanced when satang totals match exactly including decimals", () => {
      const summary = calculateSplitBalance(
        [makeRow("1", "10"), makeRow("2", "20")],
        0.3,
      );
      expect(summary.isBalanced).toBe(true);
      expect(summary.diffSatang).toBe(0);
    });

    it("handles non-positive or non-finite target total safely", () => {
      const summary = calculateSplitBalance([makeRow("1", "10000")], -10);
      expect(summary.targetTotalAmount).toBe(0);
      expect(summary.excessAmount).toBe(100);
      expect(summary.isBalanced).toBe(false);
    });
  });

  describe("createEmptySplitRow & buildInitialSplitRows", () => {
    it("creates empty split row with default or explicit categoryId", () => {
      expect(createEmptySplitRow("r1")).toEqual({
        id: "r1",
        categoryId: "",
        amountDigits: "",
        note: "",
      });
      expect(createEmptySplitRow("r2", "cat-food")).toEqual({
        id: "r2",
        categoryId: "cat-food",
        amountDigits: "",
        note: "",
      });
    });

    it("hydrates and sorts existing splits by displayOrder", () => {
      let seq = 0;
      const existingSplits: TransactionSplitResponse[] = [
        {
          id: "",
          categoryId: null,
          amount: 200.5,
          note: null,
          displayOrder: 1,
        },
        {
          id: "sp-1",
          categoryId: "cat-food",
          amount: 300,
          note: "Lunch",
          displayOrder: 0,
        },
      ];

      const rows = buildInitialSplitRows({
        existingSplits,
        createId: () => `gen-${++seq}`,
      });

      expect(rows).toEqual([
        {
          id: "sp-1",
          categoryId: "cat-food",
          amountDigits: "30000",
          note: "Lunch",
        },
        {
          id: "gen-1",
          categoryId: "",
          amountDigits: "20050",
          note: "",
        },
      ]);
    });

    it("builds two empty starter rows when no existing splits exist", () => {
      let seq = 0;
      const rows = buildInitialSplitRows({
        fallbackCategoryId: "cat-1",
        secondCategoryId: "cat-2",
        createId: () => `row-${++seq}`,
      });
      expect(rows).toEqual([
        { id: "row-1", categoryId: "cat-1", amountDigits: "", note: "" },
        { id: "row-2", categoryId: "cat-2", amountDigits: "", note: "" },
      ]);

      const defaultRows = buildInitialSplitRows({
        createId: () => `row-${++seq}`,
      });
      expect(defaultRows[0].categoryId).toBe("");
      expect(defaultRows[1].categoryId).toBe("");
    });
  });

  describe("toCreateTransactionSplitInputs", () => {
    it("maps draft rows into API payload omitting empty notes", () => {
      const rows: SplitDraftItem[] = [
        {
          id: "1",
          categoryId: "cat-1",
          amountDigits: "30000",
          note: "  Lunch  ",
        },
        { id: "2", categoryId: "cat-2", amountDigits: "20050", note: "   " },
      ];

      expect(toCreateTransactionSplitInputs(rows)).toEqual([
        { categoryId: "cat-1", amount: 300, note: "Lunch", displayOrder: 0 },
        { categoryId: "cat-2", amount: 200.5, displayOrder: 1 },
      ]);
    });
  });

  describe("validateSplitRows", () => {
    const validRows: SplitDraftItem[] = [
      { id: "1", categoryId: "cat-1", amountDigits: "30000", note: "" },
      { id: "2", categoryId: "cat-2", amountDigits: "20000", note: "" },
    ];

    it("returns errSplitMinItems when fewer than 2 rows", () => {
      expect(validateSplitRows([validRows[0]], 300)).toBe("errSplitMinItems");
    });

    it("returns errSplitMaxItems when exceeding MAX_SPLIT_ITEMS", () => {
      const tooMany = Array.from({ length: MAX_SPLIT_ITEMS + 1 }, (_, i) => ({
        id: `${i}`,
        categoryId: "cat-1",
        amountDigits: "1000",
        note: "",
      }));
      expect(validateSplitRows(tooMany, 510)).toBe("errSplitMaxItems");
    });

    it("returns errSplitSelectCategory when any row lacks a category", () => {
      expect(
        validateSplitRows(
          [
            validRows[0],
            { id: "2", categoryId: "", amountDigits: "20000", note: "" },
          ],
          500,
        ),
      ).toBe("errSplitSelectCategory");
    });

    it("returns errSplitInvalidAmount when any row amount is <= 0", () => {
      expect(
        validateSplitRows(
          [
            validRows[0],
            { id: "2", categoryId: "cat-2", amountDigits: "", note: "" },
          ],
          300,
        ),
      ).toBe("errSplitInvalidAmount");
    });

    it("returns errSplitTotalMismatch when split sum does not equal totalAmount", () => {
      expect(validateSplitRows(validRows, 600)).toBe("errSplitTotalMismatch");
    });

    it("returns null for valid balanced split rows", () => {
      expect(validateSplitRows(validRows, 500)).toBeNull();
    });
  });
});
