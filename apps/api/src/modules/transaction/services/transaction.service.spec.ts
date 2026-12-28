import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CategoryType, Prisma, TransactionType } from "@prisma/client";
import { TransactionService } from "./transaction.service";
import { MAX_TRANSACTION_SPLITS } from "../dto/transaction-split.dto";

describe("TransactionService Last Write Wins", () => {
  it("resurrects a soft-deleted transaction when a later edit commits", async () => {
    const deletedAt = new Date("2026-08-01T00:00:00.000Z");
    const deletedTransaction = {
      id: "tx-1",
      userId: "user-1",
      type: TransactionType.EXPENSE,
      amount: 100,
      date: new Date("2026-07-31T00:00:00.000Z"),
      assetId: "asset-1",
      toAssetId: null,
      categoryId: "category-1",
      attachmentUrl: null,
      note: "old",
      deletedAt,
    } as any;
    const updatedTransaction = {
      ...deletedTransaction,
      note: "edited later",
      deletedAt: null,
    };
    const transactionUpdate = jest.fn().mockResolvedValue(updatedTransaction);
    const assetUpdate = jest.fn().mockResolvedValue({});
    const prismaTransaction = {
      asset: { update: assetUpdate },
      transaction: { update: transactionUpdate },
    };

    const service = Object.create(
      TransactionService.prototype,
    ) as TransactionService;
    Object.assign(service, {
      transactionRepository: {
        findById: jest.fn().mockResolvedValue(deletedTransaction),
      },
      prisma: {
        $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
          callback(prismaTransaction),
        ),
      },
      storageService: { getSignedUrl: jest.fn() },
      cacheManager: { del: jest.fn().mockResolvedValue(undefined) },
    });

    const result = await service.update("tx-1", "user-1", {
      note: "edited later",
    });

    expect(result).toEqual(updatedTransaction);
    expect(assetUpdate).toHaveBeenCalledWith({
      where: { id: "asset-1" },
      data: { balance: { decrement: 100 } },
    });
    expect(transactionUpdate).toHaveBeenCalledWith({
      where: { id: "tx-1" },
      data: expect.objectContaining({
        note: "edited later",
        deletedAt: null,
      }),
    });
  });

  it("handles external transfer by deducting source asset only", async () => {
    const assetUpdate = jest.fn().mockResolvedValue({});
    const transactionCreate = jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: "tx-ext-1",
        ...data,
      }),
    );
    const prismaTransaction = {
      asset: { update: assetUpdate },
      transaction: { create: transactionCreate },
    };

    const service = Object.create(
      TransactionService.prototype,
    ) as TransactionService;
    Object.assign(service, {
      assetRepository: {
        findById: jest
          .fn()
          .mockResolvedValue({ id: "asset-1", userId: "user-1" }),
      },
      categoryRepository: {
        findById: jest
          .fn()
          .mockResolvedValue({ id: "cat-1", userId: "user-1" }),
      },
      prisma: {
        $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
          callback(prismaTransaction),
        ),
      },
      storageService: { getSignedUrl: jest.fn((url) => Promise.resolve(url)) },
      cacheManager: { del: jest.fn().mockResolvedValue(undefined) },
    });

    const result = await service.create("user-1", {
      type: TransactionType.TRANSFER,
      amount: 500,
      assetId: "asset-1",
      date: "2026-11-06T00:00:00.000Z",
      note: "Transfer to friend",
      categoryId: "cat-1",
    });

    expect(result).toMatchObject({
      id: "tx-ext-1",
      type: TransactionType.TRANSFER,
      amount: 500,
      assetId: "asset-1",
      toAssetId: null,
      categoryId: "cat-1",
      note: "Transfer to friend",
    });

    expect(assetUpdate).toHaveBeenCalledTimes(1);
    expect(assetUpdate).toHaveBeenCalledWith({
      where: { id: "asset-1" },
      data: { balance: { decrement: 500 } },
    });
  });
});

describe("TransactionService Split Transactions", () => {
  const createMockService = (overrides: Record<string, unknown> = {}) => {
    const assetUpdate = jest.fn().mockResolvedValue({});
    const transactionCreate = jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: "tx-split-1",
        ...data,
        splits: data.splits?.create ?? [],
      }),
    );
    const transactionUpdate = jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: "tx-split-1",
        ...data,
      }),
    );
    const prismaTransaction = {
      asset: { update: assetUpdate },
      transaction: {
        create: transactionCreate,
        update: transactionUpdate,
      },
    };
    const categoryFindMany = jest.fn().mockResolvedValue([
      {
        id: "cat-food",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
      {
        id: "cat-home",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
    ]);
    const uploadFile = jest.fn().mockResolvedValue("uploads/receipt.jpg");

    const service = Object.create(
      TransactionService.prototype,
    ) as TransactionService;
    Object.assign(service, {
      assetRepository: {
        findById: jest
          .fn()
          .mockResolvedValue({ id: "asset-1", userId: "user-1" }),
      },
      categoryRepository: {
        findById: jest.fn().mockResolvedValue({
          id: "cat-food",
          userId: "user-1",
          type: CategoryType.EXPENSE,
          deletedAt: null,
        }),
      },
      transactionRepository: {
        findById: jest.fn(),
      },
      prisma: {
        category: { findMany: categoryFindMany },
        transaction: { findFirst: jest.fn() },
        $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
          callback(prismaTransaction),
        ),
      },
      storageService: {
        uploadFile,
        removeFile: jest.fn(),
        getSignedUrl: jest.fn((url: string) => Promise.resolve(url)),
      },
      cacheManager: { del: jest.fn().mockResolvedValue(undefined) },
      ...overrides,
    });

    return {
      service,
      assetUpdate,
      transactionCreate,
      transactionUpdate,
      categoryFindMany,
      uploadFile,
    };
  };

  it("creates an itemized split EXPENSE (allowing duplicate categories) and deducts asset once", async () => {
    const { service, assetUpdate, transactionCreate } = createMockService();

    const result = await service.create("user-1", {
      type: TransactionType.EXPENSE,
      amount: 850,
      assetId: "asset-1",
      date: "2026-12-07T00:00:00.000Z",
      note: "Tops Market",
      categoryId: "cat-food",
      splits: [
        { categoryId: "cat-food", amount: 300, note: "Bento" },
        { categoryId: "cat-food", amount: 200, note: "Coffee" },
        { categoryId: "cat-home", amount: 350, note: "Tissue" },
      ],
    });

    expect(result).toMatchObject({
      id: "tx-split-1",
      categoryId: null,
      amount: 850,
    });
    expect(transactionCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: TransactionType.EXPENSE,
        amount: 850,
        categoryId: null,
        splits: {
          create: [
            {
              categoryId: "cat-food",
              amount: 300,
              note: "Bento",
              displayOrder: 0,
            },
            {
              categoryId: "cat-food",
              amount: 200,
              note: "Coffee",
              displayOrder: 1,
            },
            {
              categoryId: "cat-home",
              amount: 350,
              note: "Tissue",
              displayOrder: 2,
            },
          ],
        },
      }),
      include: {
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
    expect(assetUpdate).toHaveBeenCalledTimes(1);
    expect(assetUpdate).toHaveBeenCalledWith({
      where: { id: "asset-1" },
      data: { balance: { increment: -850 } },
    });
  });

  it("handles decimal arithmetic accurately (0.1 + 0.2 === 0.3)", async () => {
    const { service, transactionCreate } = createMockService();

    await service.create("user-1", {
      type: TransactionType.EXPENSE,
      amount: 0.3,
      assetId: "asset-1",
      date: "2026-12-07T00:00:00.000Z",
      splits: [
        { categoryId: "cat-food", amount: 0.1 },
        { categoryId: "cat-home", amount: 0.2 },
      ],
    });

    expect(transactionCreate).toHaveBeenCalledTimes(1);
  });

  it("rejects splits on non-EXPENSE types before uploading attachment", async () => {
    const { service, uploadFile } = createMockService();
    const fakeFile = { originalname: "slip.jpg" } as Express.Multer.File;

    for (const type of [
      TransactionType.INCOME,
      TransactionType.TRANSFER,
      TransactionType.ADJUSTMENT,
    ]) {
      await expect(
        service.create(
          "user-1",
          {
            type,
            amount: 500,
            assetId: "asset-1",
            date: "2026-12-07T00:00:00.000Z",
            splits: [
              { categoryId: "cat-food", amount: 300 },
              { categoryId: "cat-home", amount: 200 },
            ],
          },
          fakeFile,
        ),
      ).rejects.toThrow(BadRequestException);
    }

    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("rejects split count < 2 or > MAX_TRANSACTION_SPLITS", async () => {
    const { service } = createMockService();

    await expect(
      service.create("user-1", {
        type: TransactionType.EXPENSE,
        amount: 500,
        assetId: "asset-1",
        date: "2026-12-07T00:00:00.000Z",
        splits: [{ categoryId: "cat-food", amount: 500 }],
      }),
    ).rejects.toThrow(BadRequestException);

    const tooManySplits = Array.from(
      { length: MAX_TRANSACTION_SPLITS + 1 },
      () => ({ categoryId: "cat-food", amount: 10 }),
    );
    await expect(
      service.create("user-1", {
        type: TransactionType.EXPENSE,
        amount: (MAX_TRANSACTION_SPLITS + 1) * 10,
        assetId: "asset-1",
        date: "2026-12-07T00:00:00.000Z",
        splits: tooManySplits,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects mismatched split sum or non-positive split amounts", async () => {
    const { service } = createMockService();

    await expect(
      service.create("user-1", {
        type: TransactionType.EXPENSE,
        amount: 20,
        assetId: "asset-1",
        date: "2026-12-07T00:00:00.000Z",
        splits: [
          { categoryId: "cat-food", amount: 10.004 },
          { categoryId: "cat-home", amount: 10.004 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create("user-1", {
        type: TransactionType.EXPENSE,
        amount: 100,
        assetId: "asset-1",
        date: "2026-12-07T00:00:00.000Z",
        splits: [
          { categoryId: "cat-food", amount: 120 },
          { categoryId: "cat-home", amount: -20 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("validates category existence, ownership, active status, and EXPENSE type", async () => {
    const { service, categoryFindMany } = createMockService();
    const dto = {
      type: TransactionType.EXPENSE,
      amount: 500,
      assetId: "asset-1",
      date: "2026-12-07T00:00:00.000Z",
      splits: [
        { categoryId: "cat-food", amount: 300 },
        { categoryId: "cat-home", amount: 200 },
      ],
    };

    categoryFindMany.mockResolvedValueOnce([
      {
        id: "cat-food",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
    ]);
    await expect(service.create("user-1", dto)).rejects.toThrow(
      NotFoundException,
    );

    categoryFindMany.mockResolvedValueOnce([
      {
        id: "cat-food",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
      {
        id: "cat-home",
        userId: "other-user",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
    ]);
    await expect(service.create("user-1", dto)).rejects.toThrow(
      ForbiddenException,
    );

    categoryFindMany.mockResolvedValueOnce([
      {
        id: "cat-food",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
      {
        id: "cat-home",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: new Date(),
      },
    ]);
    await expect(service.create("user-1", dto)).rejects.toThrow(
      BadRequestException,
    );

    categoryFindMany.mockResolvedValueOnce([
      {
        id: "cat-food",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
      {
        id: "cat-home",
        userId: "user-1",
        type: CategoryType.INCOME,
        deletedAt: null,
      },
    ]);
    await expect(service.create("user-1", dto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it("updates single EXPENSE to split EXPENSE and replaces splits atomically", async () => {
    const existingSingle = {
      id: "tx-1",
      userId: "user-1",
      type: TransactionType.EXPENSE,
      amount: new Prisma.Decimal(500),
      date: new Date("2026-12-07T00:00:00.000Z"),
      assetId: "asset-1",
      toAssetId: null,
      categoryId: "cat-food",
      attachmentUrl: null,
      note: "Lunch",
      deletedAt: null,
      splits: [],
    };
    const { service, assetUpdate, transactionUpdate } = createMockService({
      transactionRepository: {
        findById: jest.fn().mockResolvedValue(existingSingle),
      },
    });

    await service.update("tx-1", "user-1", {
      amount: 850,
      splits: [
        { categoryId: "cat-food", amount: 500, note: "Lunch" },
        { categoryId: "cat-home", amount: 350, note: "Soap" },
      ],
    });

    expect(assetUpdate).toHaveBeenNthCalledWith(1, {
      where: { id: "asset-1" },
      data: { balance: { decrement: -500 } },
    });
    expect(assetUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "asset-1" },
      data: { balance: { decrement: 850 } },
    });
    expect(transactionUpdate).toHaveBeenCalledWith({
      where: { id: "tx-1" },
      data: expect.objectContaining({
        amount: 850,
        categoryId: null,
        splits: {
          deleteMany: {},
          create: [
            {
              categoryId: "cat-food",
              amount: 500,
              note: "Lunch",
              displayOrder: 0,
            },
            {
              categoryId: "cat-home",
              amount: 350,
              note: "Soap",
              displayOrder: 1,
            },
          ],
        },
      }),
      include: {
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
  });

  it("allows keeping a previously soft-deleted category when editing an existing split", async () => {
    const existingSplitTx = {
      id: "tx-split-1",
      userId: "user-1",
      type: TransactionType.EXPENSE,
      amount: new Prisma.Decimal(850),
      date: new Date("2026-12-07T00:00:00.000Z"),
      assetId: "asset-1",
      toAssetId: null,
      categoryId: null,
      attachmentUrl: null,
      note: "Old receipt",
      deletedAt: null,
      splits: [
        {
          id: "s1",
          categoryId: "cat-deleted",
          amount: new Prisma.Decimal(500),
        },
        { id: "s2", categoryId: "cat-home", amount: new Prisma.Decimal(350) },
      ],
    };
    const { service, categoryFindMany, transactionUpdate } = createMockService({
      transactionRepository: {
        findById: jest.fn().mockResolvedValue(existingSplitTx),
      },
    });
    categoryFindMany.mockResolvedValueOnce([
      {
        id: "cat-deleted",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "cat-home",
        userId: "user-1",
        type: CategoryType.EXPENSE,
        deletedAt: null,
      },
    ]);

    await service.update("tx-split-1", "user-1", {
      amount: 850,
      splits: [
        { categoryId: "cat-deleted", amount: 450 },
        { categoryId: "cat-home", amount: 400 },
      ],
    });

    expect(transactionUpdate).toHaveBeenCalledTimes(1);
  });

  it("converts split EXPENSE back to single category when splits is [] and requires valid category", async () => {
    const existingSplitTx = {
      id: "tx-split-1",
      userId: "user-1",
      type: TransactionType.EXPENSE,
      amount: new Prisma.Decimal(850),
      date: new Date("2026-12-07T00:00:00.000Z"),
      assetId: "asset-1",
      toAssetId: null,
      categoryId: null,
      attachmentUrl: null,
      note: "Tops",
      deletedAt: null,
      splits: [
        { id: "s1", categoryId: "cat-food", amount: new Prisma.Decimal(500) },
        { id: "s2", categoryId: "cat-home", amount: new Prisma.Decimal(350) },
      ],
    };
    const { service, transactionUpdate } = createMockService({
      transactionRepository: {
        findById: jest.fn().mockResolvedValue(existingSplitTx),
      },
    });

    await expect(
      service.update("tx-split-1", "user-1", {
        splits: [],
      }),
    ).rejects.toThrow(BadRequestException);

    await service.update("tx-split-1", "user-1", {
      splits: [],
      categoryId: "cat-food",
      amount: 500,
    });

    expect(transactionUpdate).toHaveBeenCalledWith({
      where: { id: "tx-split-1" },
      data: expect.objectContaining({
        amount: 500,
        categoryId: "cat-food",
        splits: { deleteMany: {} },
      }),
      include: {
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
  });

  it("preserves existing splits on metadata-only update and rejects unsafe amount/type/category edits without splits", async () => {
    const existingSplitTx = {
      id: "tx-split-1",
      userId: "user-1",
      type: TransactionType.EXPENSE,
      amount: new Prisma.Decimal(850),
      date: new Date("2026-12-07T00:00:00.000Z"),
      assetId: "asset-1",
      toAssetId: null,
      categoryId: null,
      attachmentUrl: null,
      note: "Tops",
      deletedAt: new Date("2026-12-07T01:00:00.000Z"),
      splits: [
        { id: "s1", categoryId: "cat-food", amount: new Prisma.Decimal(500) },
        { id: "s2", categoryId: "cat-home", amount: new Prisma.Decimal(350) },
      ],
    };
    const { service, transactionUpdate } = createMockService({
      transactionRepository: {
        findById: jest.fn().mockResolvedValue(existingSplitTx),
      },
    });

    await expect(
      service.update("tx-split-1", "user-1", { amount: 900 }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.update("tx-split-1", "user-1", { type: TransactionType.INCOME }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.update("tx-split-1", "user-1", { categoryId: "cat-food" }),
    ).rejects.toThrow(BadRequestException);

    await service.update("tx-split-1", "user-1", {
      note: "Restored Tops",
      deletedAt: null,
    });

    expect(transactionUpdate).toHaveBeenCalledWith({
      where: { id: "tx-split-1" },
      data: expect.objectContaining({
        note: "Restored Tops",
        categoryId: null,
        deletedAt: null,
      }),
      include: {
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
    const updateArg = transactionUpdate.mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(updateArg.data.splits).toBeUndefined();
  });

  it("includes ordered splits with categories on findOne", async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: "tx-split-1",
      attachmentUrl: null,
      splits: [],
    });
    const { service } = createMockService({
      prisma: { transaction: { findFirst } },
    });

    await service.findOne("user-1", "tx-split-1");

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: "tx-split-1", userId: "user-1" },
      include: {
        asset: true,
        toAsset: true,
        category: true,
        splits: {
          include: { category: true },
          orderBy: { displayOrder: "asc" },
        },
      },
    });
  });
});

describe("TransactionService findAll batch signed URLs", () => {
  it("batch-signs all attachment URLs in a single storageService.getSignedUrls call", async () => {
    const items = [
      { id: "tx-1", attachmentUrl: "receipt-1.jpg" },
      { id: "tx-2", attachmentUrl: null },
      { id: "tx-3", attachmentUrl: "receipt-2.jpg" },
      { id: "tx-4", attachmentUrl: "missing.jpg" },
    ];
    const findAllByUserId = jest.fn().mockResolvedValue({
      items,
      total: 4,
      nextCursor: null,
      previousCursor: null,
    });
    const getSignedUrls = jest.fn().mockResolvedValue(
      new Map<string, string | null>([
        ["receipt-1.jpg", "https://signed.example/receipt-1.jpg"],
        ["receipt-2.jpg", "https://signed.example/receipt-2.jpg"],
        ["missing.jpg", null],
      ]),
    );
    const getSignedUrl = jest.fn();

    const service = Object.create(
      TransactionService.prototype,
    ) as TransactionService;
    Object.assign(service, {
      transactionRepository: { findAllByUserId },
      storageService: { getSignedUrl, getSignedUrls },
    });

    const result = await service.findAll("user-1", {
      pagination: "all",
      from: "2026-04-01T00:00:00.000Z",
      to: "2026-04-30T23:59:59.999Z",
    });

    expect(getSignedUrls).toHaveBeenCalledTimes(1);
    expect(getSignedUrls).toHaveBeenCalledWith([
      "receipt-1.jpg",
      "receipt-2.jpg",
      "missing.jpg",
    ]);
    expect(getSignedUrl).not.toHaveBeenCalled();
    expect(result.items.map((item) => item.attachmentUrl)).toEqual([
      "https://signed.example/receipt-1.jpg",
      null,
      "https://signed.example/receipt-2.jpg",
      null,
    ]);
  });

  it("skips storageService.getSignedUrls when no transactions have attachments", async () => {
    const findAllByUserId = jest.fn().mockResolvedValue({
      items: [
        { id: "tx-1", attachmentUrl: null },
        { id: "tx-2", attachmentUrl: null },
      ],
      total: 2,
      nextCursor: null,
      previousCursor: null,
    });
    const getSignedUrls = jest.fn();

    const service = Object.create(
      TransactionService.prototype,
    ) as TransactionService;
    Object.assign(service, {
      transactionRepository: { findAllByUserId },
      storageService: { getSignedUrls },
    });

    await service.findAll("user-1", {});

    expect(getSignedUrls).not.toHaveBeenCalled();
  });
});
