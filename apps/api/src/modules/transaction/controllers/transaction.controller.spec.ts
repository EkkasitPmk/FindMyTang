import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { TransactionType } from "@prisma/client";
import type { User } from "@prisma/client";
import { TransactionController } from "./transaction.controller";
import { TransactionService } from "../services/transaction.service";
import { TransactionQueryDto } from "../dto/transaction-query.dto";

const mockUser = { id: "user-1" } as User;

const makeTx = (id: string) => ({
  id,
  userId: "user-1",
  type: TransactionType.EXPENSE,
  amount: 100,
  note: null,
  date: new Date("2026-04-15T00:00:00.000Z"),
  assetId: "asset-1",
  toAssetId: null,
  categoryId: "cat-1",
  attachmentUrl: null,
  createdAt: new Date("2026-04-15T00:00:00.000Z"),
  updatedAt: new Date("2026-04-15T00:00:00.000Z"),
  deletedAt: null,
});

describe("TransactionController", () => {
  describe("findAll pagination metadata", () => {
    it('returns page=1, limit=total, totalPages=1 for non-empty pagination="all"', async () => {
      const items = Array.from({ length: 150 }, (_, i) => makeTx(`tx-${i}`));
      const transactionService = {
        findAll: jest.fn().mockResolvedValue({
          items,
          total: 150,
          nextCursor: null,
          previousCursor: null,
        }),
      } as unknown as TransactionService;
      const controller = new TransactionController(transactionService);

      const response = await controller.findAll(mockUser, {
        pagination: "all",
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.999Z",
      });

      expect(response.items).toHaveLength(150);
      expect(response.meta).toEqual({
        page: 1,
        limit: 150,
        total: 150,
        totalPages: 1,
        nextCursor: null,
        previousCursor: null,
      });
    });

    it('returns page=1, limit=0, totalPages=0 for empty pagination="all"', async () => {
      const transactionService = {
        findAll: jest.fn().mockResolvedValue({
          items: [],
          total: 0,
          nextCursor: null,
          previousCursor: null,
        }),
      } as unknown as TransactionService;
      const controller = new TransactionController(transactionService);

      const response = await controller.findAll(mockUser, {
        pagination: "all",
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.999Z",
      });

      expect(response.items).toEqual([]);
      expect(response.meta).toEqual({
        page: 1,
        limit: 0,
        total: 0,
        totalPages: 0,
        nextCursor: null,
        previousCursor: null,
      });
    });

    it("keeps standard page pagination meta calculation intact", async () => {
      const transactionService = {
        findAll: jest.fn().mockResolvedValue({
          items: [makeTx("tx-1")],
          total: 45,
          nextCursor: null,
          previousCursor: null,
        }),
      } as unknown as TransactionService;
      const controller = new TransactionController(transactionService);

      const response = await controller.findAll(mockUser, {
        pagination: "page",
        page: 2,
        limit: 20,
      });

      expect(response.meta).toEqual({
        page: 2,
        limit: 20,
        total: 45,
        totalPages: 3,
        nextCursor: null,
        previousCursor: null,
      });
    });
  });

  describe("TransactionQueryDto validation", () => {
    it('accepts pagination="all" and rejects unsupported pagination values', async () => {
      const validDto = plainToInstance(TransactionQueryDto, {
        pagination: "all",
        from: "2026-04-01T00:00:00.000Z",
        to: "2026-04-30T23:59:59.999Z",
      });
      await expect(validate(validDto)).resolves.toHaveLength(0);

      const invalidDto = plainToInstance(TransactionQueryDto, {
        pagination: "invalid",
      });
      const errors = await validate(invalidDto);
      expect(errors.some((e) => e.property === "pagination")).toBe(true);
    });
  });
});
