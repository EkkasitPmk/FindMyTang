import { describe, expect, it } from "vitest";
import {
  getAmountDisplayConfig,
  getTransferDetails,
  getDisplayTitle,
  getDisplaySubtitle,
  getOrderedSplits,
  getPrimarySplitCategory,
  getTimeDisplay,
  getTimeOnly,
} from "./transaction-item.helper";
import { TransactionResponse } from "../types/transaction.type";

describe("transaction-item.helper", () => {
  describe("getTransferDetails", () => {
    it("returns both false for non-transfer transaction", () => {
      const tx = {
        type: "EXPENSE",
        assetId: "a1",
      } as unknown as TransactionResponse;
      expect(getTransferDetails(tx, "a1")).toEqual({
        isTransferIn: false,
        isTransferOut: false,
      });
    });

    it("marks transfer in when currentAssetId equals toAssetId", () => {
      const tx = {
        type: "TRANSFER",
        assetId: "a1",
        toAssetId: "a2",
      } as unknown as TransactionResponse;
      expect(getTransferDetails(tx, "a2")).toEqual({
        isTransferIn: true,
        isTransferOut: false,
      });
    });

    it("marks transfer out when currentAssetId equals assetId", () => {
      const tx = {
        type: "TRANSFER",
        assetId: "a1",
        toAssetId: "a2",
      } as unknown as TransactionResponse;
      expect(getTransferDetails(tx, "a1")).toEqual({
        isTransferIn: false,
        isTransferOut: true,
      });
    });

    it("returns both false when currentAssetId matches neither asset", () => {
      const tx = {
        type: "TRANSFER",
        assetId: "a1",
        toAssetId: "a2",
      } as unknown as TransactionResponse;
      expect(getTransferDetails(tx, "a3")).toEqual({
        isTransferIn: false,
        isTransferOut: false,
      });
      expect(getTransferDetails(tx, undefined)).toEqual({
        isTransferIn: false,
        isTransferOut: false,
      });
    });
  });

  describe("getAmountDisplayConfig", () => {
    it("handles income transactions correctly", () => {
      expect(getAmountDisplayConfig("INCOME", false, false, 50)).toEqual({
        amountColorClass: "text-income",
        amountPrefix: "+",
        isIncome: true,
        isExpense: false,
      });
    });

    it("handles expense transactions correctly", () => {
      expect(getAmountDisplayConfig("EXPENSE", false, false, 50)).toEqual({
        amountColorClass: "text-expense",
        amountPrefix: "-",
        isIncome: false,
        isExpense: true,
      });
    });

    it("handles positive and negative adjustment transactions correctly", () => {
      expect(
        getAmountDisplayConfig("ADJUSTMENT", false, false, 10),
      ).toMatchObject({
        amountColorClass: "text-income",
        amountPrefix: "+",
      });
      expect(
        getAmountDisplayConfig("ADJUSTMENT", false, false, -10),
      ).toMatchObject({
        amountColorClass: "text-expense",
        amountPrefix: "-",
      });
      expect(getAmountDisplayConfig("ADJUSTMENT", false, false)).toMatchObject({
        amountColorClass: "text-income",
        amountPrefix: "+",
      });
    });

    it("keeps transfers neutral when no asset context is provided", () => {
      expect(getAmountDisplayConfig("TRANSFER", false, false, 100)).toEqual({
        amountColorClass: "text-primary-text",
        amountPrefix: "",
        isIncome: false,
        isExpense: false,
      });
    });

    it("shows transfer direction when an asset context is provided", () => {
      expect(
        getAmountDisplayConfig("TRANSFER", true, false, 100).amountPrefix,
      ).toBe("+");
      expect(
        getAmountDisplayConfig("TRANSFER", false, true, 100).amountPrefix,
      ).toBe("-");
    });

    it("marks external transfer as transfer out and shows minus amount", () => {
      const externalTx = {
        type: "TRANSFER",
        amount: 250,
        assetId: "asset-1",
        toAssetId: null,
      } as unknown as TransactionResponse;

      const { isTransferIn, isTransferOut } = getTransferDetails(externalTx);
      expect(isTransferIn).toBe(false);
      expect(isTransferOut).toBe(true);

      const config = getAmountDisplayConfig(
        "TRANSFER",
        isTransferIn,
        isTransferOut,
        250,
      );
      expect(config.amountPrefix).toBe("-");
      expect(config.amountColorClass).toBe("text-expense");
    });
  });

  describe("getDisplayTitle", () => {
    it("returns transferOut title for external transfer", () => {
      const externalTx = {
        type: "TRANSFER",
        amount: 250,
        assetId: "asset-1",
        toAssetId: null,
      } as unknown as TransactionResponse;

      expect(getDisplayTitle(externalTx)).toBe("transfer out");
      expect(
        getDisplayTitle(externalTx, (key) =>
          key === "transferOut" ? "โอนเงินออก" : key,
        ),
      ).toBe("โอนเงินออก");
    });

    it("returns localized or lowercase title for internal transfer and adjustment", () => {
      const transferTx = {
        type: "TRANSFER",
        toAssetId: "a2",
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(transferTx)).toBe("transfer");
      expect(getDisplayTitle(transferTx, () => "โอนเงิน")).toBe("โอนเงิน");

      const adjTx = {
        type: "ADJUSTMENT",
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(adjTx)).toBe("adjustment");
      expect(getDisplayTitle(adjTx, () => "ปรับปรุงยอด")).toBe("ปรับปรุงยอด");
    });

    it("falls back to category name, note, or type", () => {
      const withCategory = {
        type: "EXPENSE",
        category: { name: "Dining" },
        note: "Dinner",
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(withCategory)).toBe("Dining");

      const withNoteOnly = {
        type: "EXPENSE",
        category: null,
        note: "Dinner",
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(withNoteOnly)).toBe("Dinner");

      const withTypeOnly = {
        type: "EXPENSE",
        category: null,
        note: "",
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(withTypeOnly)).toBe("EXPENSE");
    });

    it("formats split transaction titles for multiple categories, same category, mixed uncategorized, and all uncategorized", () => {
      const mockT = (key: string) => {
        const map: Record<string, string> = {
          splitCategoryPlusMore: "{category} +{count} หมวดหมู่",
          splitSameCategoryItems: "{category} ({count} รายการ)",
          splitUncategorizedItems: "ไม่ระบุหมวดหมู่ ({count} รายการ)",
        };
        return map[key] ?? key;
      };

      const multiCatTx = {
        type: "EXPENSE",
        splits: [
          {
            id: "s2",
            amount: 350,
            displayOrder: 2,
            category: { id: "c2", name: "Household" },
          },
          {
            id: "s0",
            amount: 300,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s1",
            amount: 200,
            displayOrder: 1,
            category: { id: "c1", name: "Food" },
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(multiCatTx, mockT)).toBe("Food +1 หมวดหมู่");
      expect(getDisplayTitle(multiCatTx)).toBe("Food +1 more");

      const sameCatTx = {
        type: "EXPENSE",
        splits: [
          {
            id: "s0",
            amount: 100,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s1",
            amount: 50,
            displayOrder: 1,
            category: { id: "c1", name: "Food" },
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(sameCatTx, mockT)).toBe("Food (2 รายการ)");
      expect(getDisplayTitle(sameCatTx)).toBe("Food (2 items)");

      const mixedUncategorizedTx = {
        type: "EXPENSE",
        splits: [
          {
            id: "s0",
            amount: 100,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          { id: "s1", amount: 50, displayOrder: 1, category: null },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(mixedUncategorizedTx, mockT)).toBe(
        "Food +1 หมวดหมู่",
      );

      const allUncategorizedTx = {
        type: "EXPENSE",
        splits: [
          { id: "s0", amount: 100, displayOrder: 0, category: null },
          { id: "s1", amount: 50, displayOrder: 1, category: null },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplayTitle(allUncategorizedTx, mockT)).toBe(
        "ไม่ระบุหมวดหมู่ (2 รายการ)",
      );
      expect(getDisplayTitle(allUncategorizedTx)).toBe(
        "Uncategorized (2 items)",
      );
    });
  });

  describe("getOrderedSplits, getPrimarySplitCategory, and getDisplaySubtitle", () => {
    it("returns ordered splits and primary category or empty/null for non-splits", () => {
      const normalTx = { type: "EXPENSE" } as unknown as TransactionResponse;
      expect(getOrderedSplits(normalTx)).toEqual([]);
      expect(getPrimarySplitCategory(normalTx)).toBeNull();

      const splitTx = {
        type: "EXPENSE",
        splits: [
          {
            id: "s2",
            amount: 200,
            displayOrder: 2,
            category: { id: "c2", name: "Drinks" },
          },
          { id: "s1", amount: 100, displayOrder: 1, category: null },
        ],
      } as unknown as TransactionResponse;
      expect(getOrderedSplits(splitTx).map((s) => s.id)).toEqual(["s1", "s2"]);
      expect(getPrimarySplitCategory(splitTx)).toEqual({
        id: "c2",
        name: "Drinks",
      });

      const uncategorizedSplits = {
        type: "EXPENSE",
        splits: [
          { id: "s1", amount: 100, displayOrder: 0, category: null },
          { id: "s2", amount: 200, displayOrder: 1, category: null },
        ],
      } as unknown as TransactionResponse;
      expect(getPrimarySplitCategory(uncategorizedSplits)).toBeNull();
    });

    it("resolves subtitles for parent note, external transfer, multi-category splits, same-category notes, mixed uncategorized, and empty splits", () => {
      const mockT = (key: string) => {
        if (key === "externalAccount") return "บัญชีภายนอก";
        if (key === "uncategorized") return "ไม่ระบุหมวดหมู่";
        return key;
      };

      expect(
        getDisplaySubtitle({
          type: "EXPENSE",
          note: "7-Eleven",
        } as unknown as TransactionResponse),
      ).toBe("7-Eleven");

      const extTransfer = {
        type: "TRANSFER",
        toAssetId: null,
        note: "",
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(extTransfer, mockT)).toBe("บัญชีภายนอก");
      expect(getDisplaySubtitle(extTransfer)).toBe("External Account");

      expect(
        getDisplaySubtitle({
          type: "EXPENSE",
          note: "   ",
        } as unknown as TransactionResponse),
      ).toBeNull();

      const multiCatTx = {
        type: "EXPENSE",
        note: "",
        splits: [
          {
            id: "s1",
            amount: 100,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s2",
            amount: 200,
            displayOrder: 1,
            category: { id: "c2", name: "Household" },
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(multiCatTx, mockT)).toBe("Food, Household");

      const multiCatWithUncatTx = {
        type: "EXPENSE",
        note: "",
        splits: [
          {
            id: "s1",
            amount: 100,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s2",
            amount: 200,
            displayOrder: 1,
            category: { id: "c2", name: "Household" },
          },
          { id: "s3", amount: 50, displayOrder: 2, category: null },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(multiCatWithUncatTx, mockT)).toBe(
        "Food, Household, ไม่ระบุหมวดหมู่",
      );
      expect(getDisplaySubtitle(multiCatWithUncatTx)).toBe(
        "Food, Household, Uncategorized",
      );

      const sameCatWithNotesTx = {
        type: "EXPENSE",
        note: "",
        splits: [
          {
            id: "s1",
            amount: 100,
            displayOrder: 0,
            note: "Noodles",
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s2",
            amount: 50,
            displayOrder: 1,
            note: "Coffee",
            category: { id: "c1", name: "Food" },
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(sameCatWithNotesTx, mockT)).toBe(
        "Noodles, Coffee",
      );

      const oneCatPlusUncatNoNotes = {
        type: "EXPENSE",
        note: "",
        splits: [
          {
            id: "s1",
            amount: 100,
            displayOrder: 0,
            note: "",
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s2",
            amount: 50,
            displayOrder: 1,
            note: null,
            category: null,
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(oneCatPlusUncatNoNotes, mockT)).toBe(
        "Food, ไม่ระบุหมวดหมู่",
      );

      const sameCatNoNotes = {
        type: "EXPENSE",
        note: "",
        splits: [
          {
            id: "s1",
            amount: 100,
            displayOrder: 0,
            category: { id: "c1", name: "Food" },
          },
          {
            id: "s2",
            amount: 50,
            displayOrder: 1,
            category: { id: "c1", name: "Food" },
          },
        ],
      } as unknown as TransactionResponse;
      expect(getDisplaySubtitle(sameCatNoNotes, mockT)).toBeNull();
    });
  });

  describe("getTimeDisplay and getTimeOnly", () => {
    it("formats date without time when transactionDate is midnight T00:00:00", () => {
      const display = getTimeDisplay("2026-07-08T00:00:00.000Z");
      expect(display).not.toMatch(/\d{2}:\d{2}$/);

      // date without literal 'T00:00:00' but midnight in local time
      const localMidnight = new Date(2026, 6, 8, 0, 0, 0)
        .toISOString()
        .replace("T00:00:00", " 00:00:00");
      expect(getTimeDisplay(localMidnight)).toBeDefined();
    });

    it("formats date with time when transaction has specific time", () => {
      const display = getTimeDisplay("2026-07-08T14:30:00.000Z");
      expect(display).toMatch(/\d{2}:\d{2}$/);
    });

    it("returns null for getTimeOnly when transactionDate has no time", () => {
      expect(getTimeOnly("2026-07-08T00:00:00.000Z")).toBeNull();

      const localMidnight = new Date(2026, 6, 8, 0, 0, 0)
        .toISOString()
        .replace("T00:00:00", " 00:00:00");
      expect(getTimeOnly(localMidnight)).toBeNull();
    });

    it("returns HH:mm string for getTimeOnly when transactionDate has time", () => {
      const time = getTimeOnly("2026-07-08T14:30:00.000Z");
      expect(time).toMatch(/\d{2}:\d{2}/);
    });
  });
});
