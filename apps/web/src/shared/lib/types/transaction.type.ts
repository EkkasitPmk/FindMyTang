import {
  TransactionResponse as ZodTransactionResponse,
  TransactionSplitResponse as ZodTransactionSplitResponse,
  PaginatedTransactionResponse as ZodPaginatedTransactionResponse,
} from "@/features/transactions/schemas/transaction.response.schema";

export interface CreateTransactionSplitInput {
  categoryId: string;
  amount: number;
  note?: string;
  displayOrder?: number;
}

export interface LocalTransactionSplit {
  id: string;
  categoryId?: string | null;
  amount: number;
  note?: string | null;
  displayOrder: number;
}

export interface CreateExpenseRequest {
  assetId: string;
  categoryId?: string;
  amount: number;
  note?: string;
  transactionDate: string;
  attachmentUrl?: string;
  file?: File;
  splits?: CreateTransactionSplitInput[];
}

export interface CreateIncomeRequest {
  assetId: string;
  categoryId: string;
  amount: number;
  note?: string;
  transactionDate: string;
  attachmentUrl?: string;
  file?: File;
}

export interface CreateTransferRequest {
  assetId: string;
  toAssetId?: string;
  categoryId?: string;
  amount: number;
  note?: string;
  transactionDate: string;
  attachmentUrl?: string;
  file?: File;
}

export interface CreateAdjustmentRequest {
  assetId: string;
  amount: number;
  note?: string;
  transactionDate: string;
  attachmentUrl?: string;
  file?: File;
}
export type CreateTransactionPayload =
  | CreateExpenseRequest
  | CreateIncomeRequest
  | CreateTransferRequest
  | CreateAdjustmentRequest;

export interface UpdateTransactionRequest {
  type: TransactionType;
  assetId: string;
  amount: number;
  note?: string;
  transactionDate: string;
  toAssetId?: string | null;
  categoryId?: string | null;
  attachmentUrl?: string | null;
  file?: File | null;
  deletedAt?: string | null;
  splits?: CreateTransactionSplitInput[];
}

export type TransactionType = "INCOME" | "EXPENSE" | "TRANSFER" | "ADJUSTMENT";

export type TransactionSplitResponse = ZodTransactionSplitResponse;
export type TransactionResponse = ZodTransactionResponse;

export interface TransactionQuery {
  page?: number;
  limit?: number;
  pagination?: "page" | "cursor" | "all";
  cursor?: string;
  cursorDirection?: "next" | "previous";
  type?: string;
  assetId?: string;
  categoryId?: string;
  from?: string;
  to?: string;
  isDeleted?: boolean;
  sortType?: string;
  searchKeyword?: string;
}

export type PaginatedTransactionResponse = ZodPaginatedTransactionResponse;

export interface GroupedTransaction {
  dateStr: string;
  items: TransactionResponse[];
}
