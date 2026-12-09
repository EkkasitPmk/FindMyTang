import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXTERNAL_PRESET_ASSET_ID,
  MAX_PRESET_LABEL_LENGTH,
  MAX_TRANSACTION_PRESETS,
  TRANSACTION_PRESETS_CHANGED_EVENT,
} from "../configs/transactions.config";
import type {
  PresetFormDraft,
  TransactionPreset,
} from "../types/transactions.type";
import {
  buildDefaultPresetLabel,
  buildPresetDialogInitialState,
  buildPresetPreviewSummary,
  deleteTransactionPreset,
  formatPresetAmountOnBlur,
  getPresetStorageKey,
  isPresetAmountInputInvalid,
  isValidFixedTime,
  persistPresetDialogForm,
  readTransactionPresets,
  resolvePresetAmountAction,
  resolvePresetDate,
  resolvePresetFormPatch,
  saveTransactionPreset,
  updateTransactionPreset,
  useTransactionPresets,
} from "./transaction-preset.helper";

describe("transaction-preset.helper", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  describe("isValidFixedTime & resolvePresetDate", () => {
    it("accepts valid 24-hour HH:mm strings and rejects invalid ones", () => {
      expect(isValidFixedTime("00:00")).toBe(true);
      expect(isValidFixedTime("07:00")).toBe(true);
      expect(isValidFixedTime("23:59")).toBe(true);
      expect(isValidFixedTime(" 08:30 ")).toBe(true);

      expect(isValidFixedTime("24:00")).toBe(false);
      expect(isValidFixedTime("7:00")).toBe(false);
      expect(isValidFixedTime("12:60")).toBe(false);
      expect(isValidFixedTime("")).toBe(false);
      expect(isValidFixedTime(null)).toBe(false);
    });

    it("applies fixedTime to today's date without mutating the reference date", () => {
      const now = new Date(2026, 11, 13, 15, 42, 19, 500);
      const originalTime = now.getTime();

      const resolved = resolvePresetDate("07:05", now);

      expect(now.getTime()).toBe(originalTime);
      expect(resolved.getFullYear()).toBe(2026);
      expect(resolved.getMonth()).toBe(11);
      expect(resolved.getDate()).toBe(13);
      expect(resolved.getHours()).toBe(7);
      expect(resolved.getMinutes()).toBe(5);
      expect(resolved.getSeconds()).toBe(0);
      expect(resolved.getMilliseconds()).toBe(0);
    });

    it("returns current time when fixedTime is null or invalid", () => {
      const now = new Date(2026, 11, 13, 15, 42, 19, 500);

      expect(resolvePresetDate(null, now).getTime()).toBe(now.getTime());
      expect(resolvePresetDate("99:99", now).getTime()).toBe(now.getTime());
    });
  });

  describe("storage CRUD, validation & scope isolation", () => {
    it("saves presets in fixed creation order and scopes cloud vs guest separately", () => {
      const first = saveTransactionPreset(
        {
          label: "ออมอาทิตย์ละ 210",
          type: "TRANSFER",
          amount: 210,
          assetId: "kbank",
          toAssetId: "dime",
          note: "ออมรายสัปดาห์ 1 ปี",
          fixedTime: "07:00",
        },
        false,
      );
      const second = saveTransactionPreset(
        {
          label: "ฝากเงินสด → KBank",
          type: "TRANSFER",
          amount: null,
          assetId: "cash",
          toAssetId: "kbank",
        },
        false,
      );
      const guest = saveTransactionPreset(
        {
          label: "Guest Food",
          type: "EXPENSE",
          amount: 50,
          assetId: "guest-cash",
          categoryId: "guest-food",
        },
        true,
      );

      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      expect(guest.ok).toBe(true);

      const cloudList = readTransactionPresets(false);
      const guestList = readTransactionPresets(true);

      expect(cloudList.map((p) => p.label)).toEqual([
        "ออมอาทิตย์ละ 210",
        "ฝากเงินสด → KBank",
      ]);
      expect(cloudList[0]).toMatchObject({
        amount: 210,
        assetId: "kbank",
        toAssetId: "dime",
        categoryId: null,
        fixedTime: "07:00",
      });
      expect(cloudList[1].amount).toBeNull();
      expect(guestList.map((p) => p.label)).toEqual(["Guest Food"]);
    });

    it("rejects empty labels, truncates overly long labels, and enforces max limit", () => {
      expect(saveTransactionPreset({ label: "   ", type: "EXPENSE" })).toEqual({
        ok: false,
        reason: "invalid_label",
      });

      const longLabel = "a".repeat(MAX_PRESET_LABEL_LENGTH + 15);
      const saved = saveTransactionPreset({
        label: longLabel,
        type: "EXPENSE",
        amount: 50.556,
      });
      expect(saved.ok).toBe(true);
      if (saved.ok) {
        expect(saved.preset.label).toHaveLength(MAX_PRESET_LABEL_LENGTH);
        expect(saved.preset.amount).toBe(50.56);
      }

      for (let i = 1; i < MAX_TRANSACTION_PRESETS; i++) {
        const res = saveTransactionPreset({
          label: `Preset ${i}`,
          type: "EXPENSE",
        });
        expect(res.ok).toBe(true);
      }

      expect(
        saveTransactionPreset({ label: "Overflow", type: "EXPENSE" }),
      ).toEqual({ ok: false, reason: "limit_reached" });
    });

    it("updates a preset in-place without changing its position and clears category when switching to internal transfer", () => {
      const a = saveTransactionPreset({
        label: "โอนให้พ่อ",
        type: "TRANSFER",
        amount: 500,
        assetId: "kbank",
        toAssetId: EXTERNAL_PRESET_ASSET_ID,
        categoryId: "cat-personal",
      });
      const b = saveTransactionPreset({
        label: "โอน SCB",
        type: "TRANSFER",
        amount: 100,
        assetId: "kbank",
        toAssetId: "scb",
      });
      if (!a.ok || !b.ok) throw new Error("Setup failed");

      const updated = updateTransactionPreset(a.preset.id, {
        label: "ออม Dime",
        amount: 210,
        toAssetId: "dime",
        fixedTime: "07:00",
      });

      expect(updated.ok).toBe(true);
      const list = readTransactionPresets();
      expect(list.map((p) => p.id)).toEqual([a.preset.id, b.preset.id]);
      expect(list[0]).toMatchObject({
        label: "ออม Dime",
        amount: 210,
        toAssetId: "dime",
        categoryId: null,
        fixedTime: "07:00",
      });

      expect(updateTransactionPreset("missing-id", { label: "X" })).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(updateTransactionPreset(a.preset.id, { label: "  " })).toEqual({
        ok: false,
        reason: "invalid_label",
      });

      const updatedMeta = updateTransactionPreset(a.preset.id, {
        assetId: "scb",
        categoryId: "cat-ignored-internal",
        note: "   ",
      });
      expect(updatedMeta.ok).toBe(true);
      if (updatedMeta.ok) {
        expect(updatedMeta.preset.label).toBe("ออม Dime");
        expect(updatedMeta.preset.amount).toBe(210);
        expect(updatedMeta.preset.assetId).toBe("scb");
        expect(updatedMeta.preset.fixedTime).toBe("07:00");
        expect(updatedMeta.preset.note).toBeNull();
      }

      const clearedNullable = updateTransactionPreset(a.preset.id, {
        amount: null,
        fixedTime: null,
        note: null,
      });
      expect(clearedNullable.ok).toBe(true);
      if (clearedNullable.ok) {
        expect(clearedNullable.preset.amount).toBeNull();
        expect(clearedNullable.preset.fixedTime).toBeNull();
        expect(clearedNullable.preset.note).toBeNull();
        expect(clearedNullable.preset.assetId).toBe("scb");
      }
    });

    it("deletes existing presets and returns false for unknown ids", () => {
      const a = saveTransactionPreset({ label: "A", type: "EXPENSE" });
      if (!a.ok) throw new Error("Setup failed");

      expect(deleteTransactionPreset("unknown")).toBe(false);
      expect(deleteTransactionPreset(a.preset.id)).toBe(true);
      expect(readTransactionPresets()).toEqual([]);
    });

    it("sanitizes corrupted, malformed, duplicate, or invalid localStorage payloads", () => {
      const key = getPresetStorageKey(false);

      window.localStorage.setItem(key, "{invalid-json");
      expect(readTransactionPresets(false)).toEqual([]);

      window.localStorage.setItem(key, JSON.stringify({ not: "an-array" }));
      expect(readTransactionPresets(false)).toEqual([]);

      window.localStorage.setItem(key, JSON.stringify([null, { id: "x" }]));
      expect(readTransactionPresets(false)).toEqual([]);

      window.localStorage.setItem(
        key,
        JSON.stringify([
          null,
          { id: "bad-type", label: "X", type: "UNKNOWN" },
          { id: "empty-label", label: "   ", type: "EXPENSE" },
          {
            id: "dup",
            label: "Valid Transfer",
            type: "TRANSFER",
            amount: -10,
            assetId: "kbank",
            toAssetId: "kbank",
            categoryId: "cat-1",
            note: "   ",
            fixedTime: "99:99",
            createdAt: "2026-12-09T01:00:00.000Z",
          },
          {
            id: "dup",
            label: "Duplicate Ignored",
            type: "EXPENSE",
          },
          {
            id: "adj",
            label: "Cash Check",
            type: "ADJUSTMENT",
            amount: 500,
            assetId: "cash",
            toAssetId: "kbank",
            categoryId: "cat-1",
            fixedTime: "23:30",
          },
        ]),
      );

      const presets = readTransactionPresets(false);
      expect(presets).toHaveLength(2);
      expect(presets[0]).toMatchObject({
        id: "dup",
        amount: null,
        assetId: "kbank",
        toAssetId: null,
        categoryId: null,
        note: null,
        fixedTime: null,
        createdAt: "2026-12-09T01:00:00.000Z",
      });
      expect(presets[1]).toMatchObject({
        id: "adj",
        amount: 500,
        assetId: "cash",
        toAssetId: null,
        categoryId: null,
        fixedTime: "23:30",
      });

      const oversized = Array.from(
        { length: MAX_TRANSACTION_PRESETS + 3 },
        (_, index) => ({
          id: `id-${index}`,
          label: `Item ${index}`,
          type: "EXPENSE",
        }),
      );
      window.localStorage.setItem(key, JSON.stringify(oversized));
      expect(readTransactionPresets(false)).toHaveLength(
        MAX_TRANSACTION_PRESETS,
      );
    });

    it("handles localStorage read/write failures and SSR window-undefined safely", () => {
      const existing = saveTransactionPreset({
        label: "Seed",
        type: "EXPENSE",
      });
      if (!existing.ok) throw new Error("Setup failed");

      const getSpy = vi
        .spyOn(Storage.prototype, "getItem")
        .mockImplementation(() => {
          throw new Error("SecurityError");
        });
      expect(readTransactionPresets(false)).toEqual([]);
      getSpy.mockRestore();

      const setSpy = vi
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("QuotaExceededError");
        });
      expect(saveTransactionPreset({ label: "Test", type: "EXPENSE" })).toEqual(
        { ok: false, reason: "storage_error" },
      );
      expect(
        updateTransactionPreset(existing.preset.id, { label: "Updated" }),
      ).toEqual({ ok: false, reason: "storage_error" });
      setSpy.mockRestore();

      vi.stubGlobal("window", undefined);
      try {
        expect(readTransactionPresets(false)).toEqual([]);
        expect(
          saveTransactionPreset({ label: "SSR", type: "EXPENSE" }),
        ).toEqual({ ok: false, reason: "storage_error" });
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe("useTransactionPresets hook", () => {
    it("reactively updates on CRUD, cross-tab storage events, ignores other scopes, and renders empty on SSR", () => {
      const { result } = renderHook(() => useTransactionPresets(false));
      expect(result.current).toEqual([]);

      let createdId = "";
      act(() => {
        const res = saveTransactionPreset(
          { label: "เติมน้ำมัน 100", type: "EXPENSE", amount: 100 },
          false,
        );
        if (res.ok) createdId = res.preset.id;
      });

      expect(result.current).toHaveLength(1);
      expect(result.current[0].label).toBe("เติมน้ำมัน 100");

      act(() => {
        saveTransactionPreset({ label: "Guest Only", type: "EXPENSE" }, true);
        window.dispatchEvent(
          new CustomEvent(TRANSACTION_PRESETS_CHANGED_EVENT, {
            detail: { key: getPresetStorageKey(true) },
          }),
        );
      });
      expect(result.current).toHaveLength(1);

      act(() => {
        updateTransactionPreset(createdId, { label: "น้ำมัน 100" }, false);
      });
      expect(result.current[0].label).toBe("น้ำมัน 100");

      act(() => {
        window.localStorage.setItem(
          getPresetStorageKey(false),
          JSON.stringify([
            { id: "ext-1", label: "Synced Tab", type: "TRANSFER" },
          ]),
        );
        window.dispatchEvent(
          new StorageEvent("storage", { key: getPresetStorageKey(true) }),
        );
        window.dispatchEvent(
          new StorageEvent("storage", { key: getPresetStorageKey(false) }),
        );
      });
      expect(result.current.map((p) => p.label)).toEqual(["Synced Tab"]);

      act(() => {
        window.localStorage.clear();
        window.dispatchEvent(new StorageEvent("storage", { key: null }));
      });
      expect(result.current).toEqual([]);

      const Probe = () => {
        const presets = useTransactionPresets(false);
        return createElement("span", null, String(presets.length));
      };
      expect(renderToStaticMarkup(createElement(Probe))).toBe("<span>0</span>");
    });
  });

  describe("resolvePresetAmountAction (Grill-Me Decision #6)", () => {
    it("sets fixed preset amount regardless of prior origin", () => {
      expect(resolvePresetAmountAction(210, 0, "empty")).toEqual({
        kind: "set",
        amount: 210,
        nextOrigin: "preset",
        shouldFocusAmount: false,
      });
      expect(resolvePresetAmountAction(100, 800, "manual")).toEqual({
        kind: "set",
        amount: 100,
        nextOrigin: "preset",
        shouldFocusAmount: false,
      });
    });

    it("preserves user-typed manual amount when applying an unfixed preset", () => {
      expect(resolvePresetAmountAction(null, 800, "manual")).toEqual({
        kind: "keep",
        amount: 800,
        nextOrigin: "manual",
        shouldFocusAmount: false,
      });
    });

    it("clears prior preset amount and focuses input when switching to an unfixed preset", () => {
      expect(resolvePresetAmountAction(null, 210, "preset")).toEqual({
        kind: "clear",
        amount: 0,
        nextOrigin: "empty",
        shouldFocusAmount: true,
      });
    });

    it("keeps zero and focuses input when form is empty and applying an unfixed preset", () => {
      expect(resolvePresetAmountAction(null, 0, "empty")).toEqual({
        kind: "keep",
        amount: 0,
        nextOrigin: "empty",
        shouldFocusAmount: true,
      });
    });
  });

  describe("resolvePresetFormPatch", () => {
    const activeAssets = [
      { id: "kbank", isArchived: false, deletedAt: null },
      { id: "dime", isArchived: false, deletedAt: null },
      { id: "archived-make", isArchived: true, deletedAt: null },
      { id: "deleted-ktb", isArchived: false, deletedAt: "2026-11-29" },
    ];
    const categories = [
      { id: "cat-food", type: "EXPENSE", deletedAt: null },
      { id: "cat-grab", type: "INCOME", deletedAt: null },
      { id: "cat-deleted", type: "EXPENSE", deletedAt: "2026-11-01" },
    ];
    const baseNow = new Date(2026, 11, 13, 14, 0, 0);

    const makePreset = (
      overrides: Partial<TransactionPreset>,
    ): TransactionPreset => ({
      id: "p1",
      label: "Test",
      type: "TRANSFER",
      amount: 210,
      assetId: "kbank",
      toAssetId: "dime",
      categoryId: null,
      note: "ออมรายสัปดาห์ 1 ปี",
      fixedTime: "07:00",
      createdAt: "2026-12-09T00:00:00.000Z",
      ...overrides,
    });

    it("resolves internal TRANSFER with fixedTime and clears categoryId", () => {
      const patch = resolvePresetFormPatch(makePreset({}), {
        activeAssets,
        categories,
        now: baseNow,
      });

      expect(patch.assetId).toBe("kbank");
      expect(patch.toAssetId).toBe("dime");
      expect(patch.categoryId).toBe("");
      expect(patch.note).toBe("ออมรายสัปดาห์ 1 ปี");
      expect(patch.transactionDate.getHours()).toBe(7);
      expect(patch.transactionDate.getMinutes()).toBe(0);
      expect(patch.missingRefs).toEqual([]);
    });

    it("resolves EXTERNAL TRANSFER with optional EXPENSE category", () => {
      const patch = resolvePresetFormPatch(
        makePreset({
          toAssetId: EXTERNAL_PRESET_ASSET_ID,
          categoryId: "cat-food",
          fixedTime: null,
        }),
        { activeAssets, categories, now: baseNow },
      );

      expect(patch.toAssetId).toBe(EXTERNAL_PRESET_ASSET_ID);
      expect(patch.categoryId).toBe("cat-food");
      expect(patch.transactionDate.getTime()).toBe(baseNow.getTime());
      expect(patch.missingRefs).toEqual([]);
    });

    it("resolves EXPENSE, INCOME, and ADJUSTMENT and reports archived/deleted references", () => {
      const expensePatch = resolvePresetFormPatch(
        makePreset({
          type: "EXPENSE",
          assetId: "archived-make",
          toAssetId: null,
          categoryId: "cat-deleted",
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(expensePatch.assetId).toBeNull();
      expect(expensePatch.categoryId).toBeNull();
      expect(expensePatch.toAssetId).toBe("");
      expect(expensePatch.missingRefs).toEqual(["asset", "category"]);

      const incomePatch = resolvePresetFormPatch(
        makePreset({
          type: "INCOME",
          assetId: "kbank",
          toAssetId: null,
          categoryId: "cat-grab",
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(incomePatch.assetId).toBe("kbank");
      expect(incomePatch.categoryId).toBe("cat-grab");
      expect(incomePatch.missingRefs).toEqual([]);

      const adjustmentPatch = resolvePresetFormPatch(
        makePreset({
          type: "ADJUSTMENT",
          assetId: "deleted-ktb",
          toAssetId: null,
          categoryId: null,
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(adjustmentPatch.assetId).toBeNull();
      expect(adjustmentPatch.toAssetId).toBe("");
      expect(adjustmentPatch.categoryId).toBe("");
      expect(adjustmentPatch.missingRefs).toEqual(["asset"]);
    });

    it("flags archived target asset on TRANSFER as missing toAsset and handles unset optional fields", () => {
      const patch = resolvePresetFormPatch(
        makePreset({
          assetId: "kbank",
          toAssetId: "archived-make",
        }),
        { activeAssets, categories, now: baseNow },
      );

      expect(patch.assetId).toBe("kbank");
      expect(patch.toAssetId).toBeNull();
      expect(patch.missingRefs).toEqual(["toAsset"]);

      const minimalTransfer = resolvePresetFormPatch(
        makePreset({
          assetId: null,
          toAssetId: null,
          categoryId: null,
          note: null,
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(minimalTransfer.assetId).toBeNull();
      expect(minimalTransfer.toAssetId).toBeNull();
      expect(minimalTransfer.categoryId).toBe("");
      expect(minimalTransfer.note).toBe("");
      expect(minimalTransfer.missingRefs).toEqual([]);

      const externalNoCat = resolvePresetFormPatch(
        makePreset({
          toAssetId: EXTERNAL_PRESET_ASSET_ID,
          categoryId: null,
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(externalNoCat.categoryId).toBe("");

      const expenseNoCat = resolvePresetFormPatch(
        makePreset({
          type: "EXPENSE",
          assetId: "kbank",
          toAssetId: null,
          categoryId: null,
          note: null,
        }),
        { activeAssets, categories, now: baseNow },
      );
      expect(expenseNoCat.categoryId).toBeNull();
      expect(expenseNoCat.note).toBe("");
    });
  });

  describe("buildDefaultPresetLabel", () => {
    it("prioritizes note, then transfer pair, then category, then asset/fallback", () => {
      expect(
        buildDefaultPresetLabel({
          type: "TRANSFER",
          note: "ออมรายสัปดาห์ 1 ปี",
          assetName: "KBank",
          toAssetName: "Dime",
          fallbackLabel: "Preset",
        }),
      ).toBe("ออมรายสัปดาห์ 1 ปี");

      expect(
        buildDefaultPresetLabel({
          type: "TRANSFER",
          assetName: "KBank",
          toAssetName: "Dime",
          fallbackLabel: "Preset",
        }),
      ).toBe("KBank → Dime");

      expect(
        buildDefaultPresetLabel({
          type: "TRANSFER",
          assetName: "KBank",
          isExternalTransfer: true,
          externalLabel: "บัญชีภายนอก",
          fallbackLabel: "Preset",
        }),
      ).toBe("KBank → บัญชีภายนอก");

      expect(
        buildDefaultPresetLabel({
          type: "EXPENSE",
          categoryName: "Transport",
          assetName: "เงินสด",
          fallbackLabel: "Preset",
        }),
      ).toBe("Transport");

      expect(
        buildDefaultPresetLabel({
          type: "ADJUSTMENT",
          assetName: "เงินสด",
          fallbackLabel: "Preset",
        }),
      ).toBe("เงินสด");

      expect(
        buildDefaultPresetLabel({
          type: "ADJUSTMENT",
          fallbackLabel: "Quick Preset",
        }),
      ).toBe("Quick Preset");
    });
  });

  describe("buildPresetPreviewSummary", () => {
    it("formats preview summaries for internal/external transfers, expense/income, and adjustment", () => {
      expect(
        buildPresetPreviewSummary({
          typeLabel: "โอนเงิน",
          type: "TRANSFER",
          assetName: "KBank",
          toAssetId: "dime",
          toAssetName: "Dime",
          categoryName: null,
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("โอนเงิน · KBank → Dime");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "โอนเงิน",
          type: "TRANSFER",
          assetName: "KBank",
          toAssetId: null,
          toAssetName: null,
          categoryName: null,
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("โอนเงิน · KBank");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "โอนเงิน",
          type: "TRANSFER",
          assetName: null,
          toAssetId: null,
          toAssetName: null,
          categoryName: null,
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("โอนเงิน");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "โอนเงิน",
          type: "TRANSFER",
          assetName: "KBank",
          toAssetId: EXTERNAL_PRESET_ASSET_ID,
          toAssetName: null,
          categoryName: "Personal",
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("โอนเงิน · KBank → บัญชีภายนอก · Personal");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "รายจ่าย",
          type: "EXPENSE",
          assetName: "เงินสด",
          toAssetId: null,
          toAssetName: null,
          categoryName: "Food",
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("รายจ่าย · เงินสด · Food");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "รายรับ",
          type: "INCOME",
          assetName: "KBank",
          toAssetId: null,
          toAssetName: null,
          categoryName: "Grab Rider",
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("รายรับ · KBank · Grab Rider");

      expect(
        buildPresetPreviewSummary({
          typeLabel: "ปรับยอด",
          type: "ADJUSTMENT",
          assetName: null,
          toAssetId: null,
          toAssetName: null,
          categoryName: null,
          externalLabel: "บัญชีภายนอก",
        }),
      ).toBe("ปรับยอด");
    });
  });

  describe("dialog initial state & submit helpers", () => {
    const sampleDraft: PresetFormDraft = {
      type: "TRANSFER",
      amount: 210,
      assetId: "kbank",
      assetName: "KBank",
      toAssetId: "dime",
      toAssetName: "Dime",
      categoryId: null,
      categoryName: null,
      note: "ออมรายสัปดาห์ 1 ปี",
      defaultTime: "07:00",
    };

    it("validates locked vs unlocked amount inputs and formats to 2 decimals on blur", () => {
      expect(isPresetAmountInputInvalid(false, "")).toBe(false);
      expect(isPresetAmountInputInvalid(true, "")).toBe(true);
      expect(isPresetAmountInputInvalid(true, "0")).toBe(true);
      expect(isPresetAmountInputInvalid(true, "abc")).toBe(true);
      expect(isPresetAmountInputInvalid(true, "210")).toBe(false);

      expect(formatPresetAmountOnBlur("210")).toBe("210.00");
      expect(formatPresetAmountOnBlur("50.5")).toBe("50.50");
      expect(formatPresetAmountOnBlur("50.556")).toBe("50.56");
      expect(formatPresetAmountOnBlur(" 100 ")).toBe("100.00");
      expect(formatPresetAmountOnBlur("")).toBe("");
      expect(formatPresetAmountOnBlur("   ")).toBe("");
      expect(formatPresetAmountOnBlur("0")).toBe("0");
      expect(formatPresetAmountOnBlur("-5")).toBe("-5");
      expect(formatPresetAmountOnBlur("abc")).toBe("abc");
    });

    it("builds initial dialog state for create and edit modes", () => {
      const createFixed = buildPresetDialogInitialState({
        draft: sampleDraft,
        presetToEdit: null,
        typeLabel: "โอนเงิน",
        externalLabel: "บัญชีภายนอก",
        resolveAssetName: () => null,
        resolveCategoryName: () => null,
      });
      expect(createFixed).toEqual({
        label: "ออมรายสัปดาห์ 1 ปี",
        lockAmount: true,
        amountInput: "210.00",
        timeMode: "now",
        fixedTime: "07:00",
        note: "ออมรายสัปดาห์ 1 ปี",
        previewText: "โอนเงิน · KBank → Dime",
      });

      const createUnfixed = buildPresetDialogInitialState({
        draft: { ...sampleDraft, amount: 0, note: "", defaultTime: "invalid" },
        presetToEdit: null,
        typeLabel: "โอนเงิน",
        externalLabel: "บัญชีภายนอก",
        resolveAssetName: () => null,
        resolveCategoryName: () => null,
      });
      expect(createUnfixed).toMatchObject({
        label: "KBank → Dime",
        lockAmount: false,
        amountInput: "",
        timeMode: "now",
        fixedTime: "07:00",
        note: "",
      });

      const editState = buildPresetDialogInitialState({
        draft: sampleDraft,
        presetToEdit: {
          id: "p1",
          label: "ออม 210",
          type: "TRANSFER",
          amount: null,
          assetId: "kbank",
          toAssetId: "dime",
          categoryId: null,
          note: null,
          fixedTime: "08:30",
          createdAt: "2026-12-09T00:00:00.000Z",
        },
        typeLabel: "โอนเงิน",
        externalLabel: "บัญชีภายนอก",
        resolveAssetName: (id) => (id === "kbank" ? "KBank" : "Dime"),
        resolveCategoryName: () => null,
      });
      expect(editState).toMatchObject({
        label: "ออม 210",
        lockAmount: false,
        amountInput: "",
        timeMode: "fixed",
        fixedTime: "08:30",
        note: "",
        previewText: "โอนเงิน · KBank → Dime",
      });
    });

    it("persists create, edit, validation, limit, and storage error paths cleanly", () => {
      // Validation failures return null toastKey (handled inline by form)
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: null,
          label: "  ",
          lockAmount: true,
          amountInput: "210",
          timeMode: "now",
          fixedTime: "07:00",
          note: "",
          isGuest: false,
        }),
      ).toEqual({ ok: false, toastKey: null });

      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: null,
          label: "Valid",
          lockAmount: true,
          amountInput: "0",
          timeMode: "now",
          fixedTime: "07:00",
          note: "",
          isGuest: false,
        }),
      ).toEqual({ ok: false, toastKey: null });

      // Create TRANSFER preset with fixed time
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: null,
          label: "ออมอาทิตย์ละ 210",
          lockAmount: true,
          amountInput: "210",
          timeMode: "fixed",
          fixedTime: "07:00",
          note: "ออมรายสัปดาห์ 1 ปี",
          isGuest: false,
        }),
      ).toEqual({ ok: true, toastKey: "presetSavedSuccess" });

      const created = readTransactionPresets(false)[0];
      expect(created).toMatchObject({
        label: "ออมอาทิตย์ละ 210",
        amount: 210,
        fixedTime: "07:00",
      });

      // Create EXPENSE unfixed preset with now time
      expect(
        persistPresetDialogForm({
          draft: { ...sampleDraft, type: "EXPENSE", toAssetId: null },
          presetToEdit: null,
          label: "ข้าวเที่ยง",
          lockAmount: false,
          amountInput: "",
          timeMode: "now",
          fixedTime: "07:00",
          note: "  ",
          isGuest: false,
        }),
      ).toEqual({ ok: true, toastKey: "presetSavedSuccess" });

      // Edit existing preset
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: created,
          label: "ออม Dime 210",
          lockAmount: true,
          amountInput: "210",
          timeMode: "fixed",
          fixedTime: "07:30",
          note: "ออม 1 ปี",
          isGuest: false,
        }),
      ).toEqual({ ok: true, toastKey: "presetUpdatedSuccess" });

      // Edit missing preset -> presetSaveError
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: { ...created, id: "missing-id" },
          label: "Missing",
          lockAmount: false,
          amountInput: "",
          timeMode: "now",
          fixedTime: "07:00",
          note: "",
          isGuest: false,
        }),
      ).toEqual({ ok: false, toastKey: "presetSaveError" });

      // Storage write failure -> presetSaveError
      const setSpy = vi
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("QuotaExceededError");
        });
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: null,
          label: "Storage Fail",
          lockAmount: false,
          amountInput: "",
          timeMode: "now",
          fixedTime: "07:00",
          note: "",
          isGuest: false,
        }),
      ).toEqual({ ok: false, toastKey: "presetSaveError" });
      setSpy.mockRestore();

      // Limit reached -> presetLimitReached
      for (
        let i = readTransactionPresets(false).length;
        i < MAX_TRANSACTION_PRESETS;
        i++
      ) {
        saveTransactionPreset({ label: `Fill ${i}`, type: "EXPENSE" }, false);
      }
      expect(
        persistPresetDialogForm({
          draft: sampleDraft,
          presetToEdit: null,
          label: "Too Many",
          lockAmount: false,
          amountInput: "",
          timeMode: "now",
          fixedTime: "07:00",
          note: "",
          isGuest: false,
        }),
      ).toEqual({ ok: false, toastKey: "presetLimitReached" });
    });
  });
});
