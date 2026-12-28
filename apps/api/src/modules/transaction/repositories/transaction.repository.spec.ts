import { BadRequestException } from "@nestjs/common";
import { TransactionRepository } from "./transaction.repository";
import type { Transaction } from "@prisma/client";

describe("TransactionRepository cursor direction", () => {
  const cursor = Buffer.from(
    JSON.stringify({
      date: "2026-08-01T00:00:00.000Z",
      createdAt: "2026-08-01T00:00:00.000Z",
      id: "transaction-1",
    }),
  ).toString("base64url");

  it("uses the opposite comparison when fetching the previous page", () => {
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    const where = {};

    (
      repository as unknown as {
        applyCursorFilter: (
          filter: object,
          value: string,
          sort?: string,
          direction?: "next" | "previous",
        ) => void;
      }
    ).applyCursorFilter(where, cursor, "DATE_NEWEST", "previous");

    expect(where).toEqual({
      AND: [
        expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({ date: { gt: expect.any(Date) } }),
          ]),
        }),
      ],
    });
  });

  it("returns the page immediately before the cursor in the normal order", async () => {
    const transaction = (id: string, date: string) =>
      ({ id, date: new Date(date), createdAt: new Date(date) }) as Transaction;
    const findMany = jest
      .fn()
      .mockResolvedValue([
        transaction("page-2-old", "2026-08-02T00:00:00.000Z"),
        transaction("page-2-new", "2026-08-03T00:00:00.000Z"),
        transaction("page-1-old", "2026-08-04T00:00:00.000Z"),
      ]);
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    Object.assign(repository, { prisma: { transaction: { findMany } } });

    const result = await repository.findAllByUserId("user-1", {
      limit: 2,
      pagination: "cursor",
      cursor,
      cursorDirection: "previous",
      sortType: "DATE_NEWEST",
    });

    expect(result.items.map((item) => item.id)).toEqual([
      "page-2-new",
      "page-2-old",
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      }),
    );
  });
});

describe("TransactionRepository split queries", () => {
  it("includes ordered splits on findById", async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    Object.assign(repository, { prisma: { transaction: { findFirst } } });

    await repository.findById("tx-1", true);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: "tx-1" },
      include: {
        splits: {
          orderBy: { displayOrder: "asc" },
        },
      },
    });
  });

  it("filters by categoryId across both parent categoryId and splits", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    Object.assign(repository, {
      prisma: { transaction: { findMany, count } },
    });

    await repository.findAllByUserId("user-1", { categoryId: "cat-food" });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user-1",
          AND: expect.arrayContaining([
            {
              OR: [
                { categoryId: "cat-food" },
                { splits: { some: { categoryId: "cat-food" } } },
              ],
            },
          ]),
        }),
        include: expect.objectContaining({
          splits: {
            include: { category: true },
            orderBy: { displayOrder: "asc" },
          },
        }),
      }),
    );
  });

  it("searches split notes, split categories, and split amounts", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const queryRaw = jest.fn().mockResolvedValue([{ id: "tx-split-match" }]);
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    Object.assign(repository, {
      prisma: {
        $queryRaw: queryRaw,
        transaction: { findMany, count },
      },
    });

    await repository.findAllByUserId("user-1", { searchKeyword: "250" });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const sqlQuery = queryRaw.mock.calls[0][0] as { strings: string[] };
    expect(sqlQuery.strings.join(" ")).toContain('FROM "TransactionSplit"');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              OR: expect.arrayContaining([
                {
                  splits: {
                    some: {
                      OR: [
                        { note: { contains: "250", mode: "insensitive" } },
                        {
                          category: {
                            name: { contains: "250", mode: "insensitive" },
                          },
                        },
                      ],
                    },
                  },
                },
                { id: { in: ["tx-split-match"] } },
              ]),
            },
          ]),
        }),
      }),
    );
  });
});

describe('TransactionRepository pagination="all"', () => {
  const createRepo = (items: Partial<Transaction>[] = []) => {
    const findMany = jest.fn().mockResolvedValue(items);
    const count = jest.fn().mockResolvedValue(999);
    const repository = Object.create(
      TransactionRepository.prototype,
    ) as TransactionRepository;
    Object.assign(repository, {
      prisma: { transaction: { findMany, count } },
    });
    return { repository, findMany, count };
  };

  it("fetches all matching rows without skip/take and skips count()", async () => {
    const mockItems = Array.from({ length: 125 }, (_, i) => ({
      id: `tx-${i + 1}`,
      date: new Date("2026-04-15T12:00:00.000Z"),
      createdAt: new Date("2026-04-15T12:00:00.000Z"),
    }));
    const { repository, findMany, count } = createRepo(mockItems);

    const result = await repository.findAllByUserId("user-1", {
      pagination: "all",
      from: "2026-04-01T00:00:00.000Z",
      to: "2026-04-30T23:59:59.999Z",
      assetId: "asset-1",
      sortType: "DATE_NEWEST",
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: undefined,
        take: undefined,
      }),
    );
    expect(count).not.toHaveBeenCalled();
    expect(result.items).toHaveLength(125);
    expect(result.total).toBe(125);
    expect(result.nextCursor).toBeNull();
    expect(result.previousCursor).toBeNull();
  });

  it("allows spans up to 367 days (leap year + timezone slack)", async () => {
    const { repository, findMany } = createRepo([]);

    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        from: "2024-01-01T00:00:00.000Z",
        to: "2025-01-02T00:00:00.000Z",
      }),
    ).resolves.toMatchObject({ items: [], total: 0 });
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it("rejects missing from or to date filters", async () => {
    const { repository, findMany } = createRepo();

    await expect(
      repository.findAllByUserId("user-1", { pagination: "all" }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        from: "2026-04-01T00:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        to: "2026-04-30T23:59:59.999Z",
      }),
    ).rejects.toThrow(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("rejects invalid dates, inverted ranges, and spans exceeding 367 days", async () => {
    const { repository, findMany } = createRepo();

    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        from: "not-a-date",
        to: "2026-04-30T23:59:59.999Z",
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        from: "2026-05-01T00:00:00.000Z",
        to: "2026-04-01T00:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      repository.findAllByUserId("user-1", {
        pagination: "all",
        from: "2024-01-01T00:00:00.000Z",
        to: "2025-01-02T00:00:00.001Z",
      }),
    ).rejects.toThrow(BadRequestException);

    expect(findMany).not.toHaveBeenCalled();
  });
});
