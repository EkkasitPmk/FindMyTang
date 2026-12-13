import * as z from "zod";

export const transactionSplitFormItemSchema = z.object({
  categoryId: z.string(),
  amount: z.number(),
  note: z.string().max(255).optional(),
  displayOrder: z.number().int().min(0).optional(),
});

export const createTransactionSchema = z.object({
  assetId: z.string().min(1, { message: "errSelectAsset" }),
  categoryId: z.string().optional(),
  toAssetId: z.string().optional(),
  amount: z
    .number({ message: "errAmountNumber" })
    .positive({ message: "errAmountPositive" }),
  note: z.string().max(255).optional(),
  transactionDate: z.string().min(1, { message: "errDateRequired" }),
  file: z.any().optional(),
  splits: z.array(transactionSplitFormItemSchema).optional(),
});

export type CreateTransactionFormValues = z.infer<
  typeof createTransactionSchema
>;
