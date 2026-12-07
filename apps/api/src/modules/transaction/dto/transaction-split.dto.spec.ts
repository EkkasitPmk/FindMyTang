import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { TransactionType } from "@prisma/client";
import { CreateTransactionDto } from "./create-transaction.dto";
import { UpdateTransactionDto } from "./update-transaction.dto";
import {
  CreateTransactionSplitDto,
  MAX_TRANSACTION_SPLITS,
} from "./transaction-split.dto";

describe("Transaction Split DTO validation", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const basePayload = {
    type: TransactionType.EXPENSE,
    amount: 850,
    date: "2026-12-07T00:00:00.000Z",
    assetId: "asset-1",
  };

  it("transforms and validates JSON splits array on CreateTransactionDto", async () => {
    const result = (await pipe.transform(
      {
        ...basePayload,
        splits: [
          { categoryId: "cat-1", amount: 500, note: "Lunch", displayOrder: 0 },
          { categoryId: "cat-2", amount: 350 },
        ],
      },
      { type: "body", metatype: CreateTransactionDto },
    )) as CreateTransactionDto;

    expect(result.splits).toHaveLength(2);
    expect(result.splits?.[0]).toBeInstanceOf(CreateTransactionSplitDto);
    expect(result.splits?.[0]).toMatchObject({
      categoryId: "cat-1",
      amount: 500,
      note: "Lunch",
      displayOrder: 0,
    });
  });

  it("parses JSON stringified splits from multipart/form-data", async () => {
    const result = (await pipe.transform(
      {
        ...basePayload,
        amount: "850",
        splits: JSON.stringify([
          { categoryId: "cat-1", amount: "500.25", note: "Food" },
          { categoryId: "cat-2", amount: "349.75", displayOrder: "1" },
        ]),
      },
      { type: "body", metatype: CreateTransactionDto },
    )) as CreateTransactionDto;

    expect(result.amount).toBe(850);
    expect(result.splits).toHaveLength(2);
    expect(result.splits?.[0]).toBeInstanceOf(CreateTransactionSplitDto);
    expect(result.splits?.[0].amount).toBe(500.25);
    expect(result.splits?.[1].displayOrder).toBe(1);
  });

  it("preserves empty array string '[]' on UpdateTransactionDto to clear splits", async () => {
    const result = (await pipe.transform(
      {
        categoryId: "cat-1",
        splits: "[]",
      },
      { type: "body", metatype: UpdateTransactionDto },
    )) as UpdateTransactionDto;

    expect(result.splits).toEqual([]);
  });

  it("transforms multipart string amount and splits on UpdateTransactionDto", async () => {
    const result = (await pipe.transform(
      {
        amount: "850.5",
        splits: JSON.stringify([
          { categoryId: "cat-1", amount: "500.5", note: "Lunch" },
          { categoryId: "cat-2", amount: "350" },
        ]),
      },
      { type: "body", metatype: UpdateTransactionDto },
    )) as UpdateTransactionDto;

    expect(result.amount).toBe(850.5);
    expect(result.splits).toHaveLength(2);
    expect(result.splits?.[0]).toBeInstanceOf(CreateTransactionSplitDto);
    expect(result.splits?.[0].amount).toBe(500.5);
  });

  it("rejects invalid JSON string in splits", async () => {
    await expect(
      pipe.transform(
        {
          ...basePayload,
          splits: "[invalid-json",
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects non-array JSON in splits", async () => {
    await expect(
      pipe.transform(
        {
          ...basePayload,
          splits: JSON.stringify({ categoryId: "cat-1", amount: 850 }),
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects extra non-whitelisted properties inside a split item", async () => {
    await expect(
      pipe.transform(
        {
          ...basePayload,
          splits: JSON.stringify([
            { categoryId: "cat-1", amount: 500, extraField: true },
            { categoryId: "cat-2", amount: 350 },
          ]),
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects non-positive or malformed numeric amounts inside splits", async () => {
    await expect(
      pipe.transform(
        {
          ...basePayload,
          splits: [
            { categoryId: "cat-1", amount: 0 },
            { categoryId: "cat-2", amount: 850 },
          ],
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          ...basePayload,
          splits: JSON.stringify([
            { categoryId: "cat-1", amount: "500abc" },
            { categoryId: "cat-2", amount: 350 },
          ]),
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects splits exceeding MAX_TRANSACTION_SPLITS", async () => {
    const splits = Array.from({ length: MAX_TRANSACTION_SPLITS + 1 }, () => ({
      categoryId: "cat-1",
      amount: 10,
    }));

    await expect(
      pipe.transform(
        {
          ...basePayload,
          amount: (MAX_TRANSACTION_SPLITS + 1) * 10,
          splits,
        },
        { type: "body", metatype: CreateTransactionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
