import * as z from "zod";
import { AssetType } from "@/shared/lib/types/asset.type";

function parseNumeric(val: unknown): number {
  if (typeof val === "string") {
    return Number(val.replaceAll(",", ""));
  }
  return Number(val);
}

export const createAssetSchema = z.object({
  name: z
    .string()
    .min(1, { message: "errAssetNameRequired" })
    .max(30, { message: "errAssetNameMaxLength" })
    .refine((val) => val.trim().length > 0, {
      message: "errAssetNameWhitespace",
    }),
  type: z.enum(Object.values(AssetType) as [AssetType, ...AssetType[]]),
  balance: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return !Number.isNaN(parseNumeric(val));
      },
      { message: "errBalanceNumber" },
    )
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return parseNumeric(val) >= 1;
      },
      { message: "errBalanceMin" },
    )
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return parseNumeric(val) <= 99999999.99;
      },
      { message: "errBalanceMax" },
    )
    .optional(),
  color: z.string().optional(),
  includeInSnapshot: z.boolean().default(true).optional(),
  savingsAmount: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return !Number.isNaN(parseNumeric(val));
      },
      { message: "errSavingsAmountNumber" },
    )
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return parseNumeric(val) >= 0;
      },
      { message: "errSavingsAmountMin" },
    )
    .refine(
      (val) => {
        if (val === "" || val === null || val === undefined) return true;
        return parseNumeric(val) <= 99999999.99;
      },
      { message: "errSavingsAmountMax" },
    )
    .optional(),
});

export const editAssetSchema = createAssetSchema.extend({
  balance: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .optional(),
});

export type CreateAssetFormValues = z.infer<typeof createAssetSchema>;
