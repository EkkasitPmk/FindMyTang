import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { Prisma, TransactionType } from "@prisma/client";
import { AuthService } from "./auth.service";
import { SyncGuestDto } from "../dto/sync-guest.dto";

describe("AuthService refresh session cleanup", () => {
  it("deletes revoked or expired sessions older than the retention window", async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 2 });
    const service = Object.create(AuthService.prototype) as AuthService;
    Object.assign(service, {
      prisma: { refreshSession: { deleteMany } },
      logger: { log: jest.fn(), error: jest.fn() },
    });

    await (
      service as unknown as {
        cleanupRefreshSessions: () => Promise<void>;
      }
    ).cleanupRefreshSessions();

    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { revokedAt: { lt: expect.any(Date) } },
          { expiresAt: { lt: expect.any(Date) } },
        ],
      },
    });
  });

  it("triggers cleanup on application bootstrap and sets daily timer", () => {
    jest.useFakeTimers();
    const service = Object.create(AuthService.prototype) as AuthService;
    const cleanupSpy = jest.fn();
    (
      service as unknown as { cleanupRefreshSessions: () => void }
    ).cleanupRefreshSessions = cleanupSpy;

    service.onApplicationBootstrap();

    expect(cleanupSpy).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(cleanupSpy).toHaveBeenCalledTimes(2);

    service.onModuleDestroy();
    jest.useRealTimers();
  });

  it("returns the current cloud revision after recording a sync", async () => {
    const update = jest.fn().mockResolvedValue({ syncRevision: 7 });
    const service = Object.create(AuthService.prototype) as AuthService;
    Object.assign(service, { prisma: { user: { update } } });

    await expect(
      (
        service as unknown as {
          syncUser: (userId: string) => Promise<unknown>;
        }
      ).syncUser("user-1"),
    ).resolves.toEqual({
      success: true,
      lastSyncedAt: expect.any(Date),
      lastSyncStatus: "SUCCESS",
      syncRevision: 7,
    });

    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        lastSyncedAt: expect.any(Date),
        lastSyncStatus: "SUCCESS",
      },
    });
  });

  describe("refresh rotation and grace period", () => {
    const mockJwtPayload = {
      sub: "user-1",
      email: "user@example.com",
      jti: "jti-old",
    };
    const mockUser = {
      id: "user-1",
      email: "user@example.com",
      displayName: "Test User",
    };

    it("rotates refresh token normally when session is active", async () => {
      const activeSession = {
        id: "sess-1",
        userId: "user-1",
        jti: "jti-old",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        createdAt: new Date(),
      };

      const verifyAsync = jest.fn().mockResolvedValue(mockJwtPayload);
      const signAsync = jest
        .fn()
        .mockImplementation((payload) =>
          Promise.resolve(`signed-${payload.jti || "access"}`),
        );
      const findFirst = jest.fn().mockResolvedValue(activeSession);
      const update = jest.fn().mockResolvedValue({});
      const create = jest.fn().mockResolvedValue({});
      const transaction = jest.fn().mockResolvedValue([{}, {}]);
      const findById = jest.fn().mockResolvedValue(mockUser);

      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        jwtService: { verifyAsync, signAsync },
        configService: { get: jest.fn().mockReturnValue("secret") },
        prisma: {
          refreshSession: { findFirst, update, create },
          $transaction: transaction,
        },
        userRepository: { findById },
      });

      const result = await service.refresh("valid-refresh-token");

      expect(result.user).toEqual(mockUser);
      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
      expect(transaction).toHaveBeenCalledTimes(1);
    });

    it("returns active successor session when token was rotated within grace period", async () => {
      const recentlyRevokedSession = {
        id: "sess-1",
        userId: "user-1",
        jti: "jti-old",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(Date.now() - 5_000), // revoked 5 seconds ago (< 30s)
        createdAt: new Date(Date.now() - 6_000),
      };

      const activeSuccessorSession = {
        id: "sess-2",
        userId: "user-1",
        jti: "jti-new",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        createdAt: new Date(Date.now() - 5_000),
      };

      const verifyAsync = jest.fn().mockResolvedValue(mockJwtPayload);
      const signAsync = jest
        .fn()
        .mockImplementation((payload) =>
          Promise.resolve(`signed-${payload.jti || "access"}`),
        );
      const findFirst = jest
        .fn()
        .mockResolvedValueOnce(recentlyRevokedSession)
        .mockResolvedValueOnce(activeSuccessorSession);
      const findById = jest.fn().mockResolvedValue(mockUser);

      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        jwtService: { verifyAsync, signAsync },
        configService: { get: jest.fn().mockReturnValue("secret") },
        prisma: {
          refreshSession: { findFirst },
        },
        userRepository: { findById },
      });

      const result = await service.refresh("valid-old-token-in-grace-period");

      expect(result.user).toEqual(mockUser);
      expect(result.refreshToken).toBe("signed-jti-new");
      expect(findFirst).toHaveBeenCalledTimes(2);
    });

    it("throws UnauthorizedException when token was revoked outside grace period (> 120s)", async () => {
      const oldRevokedSession = {
        id: "sess-1",
        userId: "user-1",
        jti: "jti-old",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(Date.now() - 130_000), // revoked 130s ago (> 120s)
        createdAt: new Date(Date.now() - 140_000),
      };

      const verifyAsync = jest.fn().mockResolvedValue(mockJwtPayload);
      const findFirst = jest.fn().mockResolvedValue(oldRevokedSession);

      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        jwtService: { verifyAsync },
        configService: { get: jest.fn().mockReturnValue("secret") },
        prisma: { refreshSession: { findFirst } },
      });

      await expect(
        service.refresh("expired-grace-period-token"),
      ).rejects.toThrow("Refresh session is invalid or revoked");
    });

    it("throws UnauthorizedException when revoked token has no active successor (e.g. user logged out)", async () => {
      const loggedOutSession = {
        id: "sess-1",
        userId: "user-1",
        jti: "jti-old",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(Date.now() - 2_000),
        createdAt: new Date(Date.now() - 10_000),
      };

      const verifyAsync = jest.fn().mockResolvedValue(mockJwtPayload);
      const findFirst = jest
        .fn()
        .mockResolvedValueOnce(loggedOutSession)
        .mockResolvedValueOnce(null); // No active successor session

      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        jwtService: { verifyAsync },
        configService: { get: jest.fn().mockReturnValue("secret") },
        prisma: { refreshSession: { findFirst } },
      });

      await expect(service.refresh("logged-out-token")).rejects.toThrow(
        "Refresh session is invalid or revoked",
      );
    });
  });

  describe("syncGuest split transactions", () => {
    it("maps split localCategoryIds and creates nested splits during guest sync", async () => {
      const transactionCreate = jest.fn().mockResolvedValue({ id: "cloud-tx" });
      const uploadBase64 = jest.fn().mockResolvedValue("uploads/guest.jpg");
      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        storageService: { uploadBase64 },
      });

      const assetMap = new Map([["local-asset-1", "cloud-asset-1"]]);
      const categoryMap = new Map([
        ["local-cat-food", "cloud-cat-food"],
        ["local-cat-home", "cloud-cat-home"],
      ]);

      const syncedCount = await (
        service as unknown as {
          _syncTransactions: (
            tx: unknown,
            userId: string,
            transactions: SyncGuestDto["transactions"],
            assets: Map<string, string>,
            categories: Map<string, string>,
          ) => Promise<number>;
        }
      )._syncTransactions(
        { transaction: { create: transactionCreate } },
        "user-1",
        [
          {
            localId: "local-tx-1",
            localAssetId: "local-asset-1",
            localCategoryId: "local-cat-food",
            type: TransactionType.EXPENSE,
            amount: 850,
            date: "2026-12-07T00:00:00.000Z",
            note: "Tops",
            attachmentUrl: "data:image/png;base64,abc",
            splits: [
              { localCategoryId: "local-cat-food", amount: 500, note: "Lunch" },
              { localCategoryId: "local-cat-home", amount: 250, note: "Soap" },
              { localCategoryId: null, amount: 100, note: "Deleted cat item" },
            ],
          },
        ],
        assetMap,
        categoryMap,
      );

      expect(syncedCount).toBe(1);
      expect(uploadBase64).toHaveBeenCalledTimes(1);
      expect(transactionCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: TransactionType.EXPENSE,
          amount: new Prisma.Decimal(850),
          assetId: "cloud-asset-1",
          categoryId: null,
          attachmentUrl: "uploads/guest.jpg",
          splits: {
            create: [
              {
                categoryId: "cloud-cat-food",
                amount: new Prisma.Decimal(500),
                note: "Lunch",
                displayOrder: 0,
              },
              {
                categoryId: "cloud-cat-home",
                amount: new Prisma.Decimal(250),
                note: "Soap",
                displayOrder: 1,
              },
              {
                categoryId: null,
                amount: new Prisma.Decimal(100),
                note: "Deleted cat item",
                displayOrder: 2,
              },
            ],
          },
        }),
      });
    });

    it("rejects invalid guest splits before uploading attachments", async () => {
      const transactionCreate = jest.fn();
      const uploadBase64 = jest.fn();
      const service = Object.create(AuthService.prototype) as AuthService;
      Object.assign(service, {
        storageService: { uploadBase64 },
      });

      const assetMap = new Map([["local-asset-1", "cloud-asset-1"]]);
      const categoryMap = new Map([["local-cat-food", "cloud-cat-food"]]);
      const runSync = (transactions: SyncGuestDto["transactions"]) =>
        (
          service as unknown as {
            _syncTransactions: (
              tx: unknown,
              userId: string,
              txs: SyncGuestDto["transactions"],
              assets: Map<string, string>,
              categories: Map<string, string>,
            ) => Promise<number>;
          }
        )._syncTransactions(
          { transaction: { create: transactionCreate } },
          "user-1",
          transactions,
          assetMap,
          categoryMap,
        );

      await expect(
        runSync([
          {
            localId: "tx-bad-sum",
            localAssetId: "local-asset-1",
            type: TransactionType.EXPENSE,
            amount: 850,
            date: "2026-12-07T00:00:00.000Z",
            attachmentUrl: "data:image/png;base64,abc",
            splits: [
              { localCategoryId: "local-cat-food", amount: 500 },
              { localCategoryId: "local-cat-food", amount: 300 },
            ],
          },
        ]),
      ).rejects.toThrow(BadRequestException);

      await expect(
        runSync([
          {
            localId: "tx-bad-type",
            localAssetId: "local-asset-1",
            type: TransactionType.INCOME,
            amount: 500,
            date: "2026-12-07T00:00:00.000Z",
            splits: [
              { localCategoryId: "local-cat-food", amount: 250 },
              { localCategoryId: "local-cat-food", amount: 250 },
            ],
          },
        ]),
      ).rejects.toThrow(BadRequestException);

      expect(uploadBase64).not.toHaveBeenCalled();
      expect(transactionCreate).not.toHaveBeenCalled();
    });

    it("validates SyncGuestDto split items with ValidationPipe (forbidNonWhitelisted)", async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });

      const valid = (await pipe.transform(
        {
          assets: [],
          categories: [],
          transactions: [
            {
              localId: "tx-1",
              localAssetId: "asset-1",
              type: TransactionType.EXPENSE,
              amount: 850,
              date: "2026-12-07T00:00:00.000Z",
              splits: [
                { localCategoryId: "cat-1", amount: 500, note: "Food" },
                { localCategoryId: null, amount: 350 },
              ],
            },
          ],
        },
        { type: "body", metatype: SyncGuestDto },
      )) as SyncGuestDto;

      expect(valid.transactions[0].splits).toHaveLength(2);
      expect(valid.transactions[0].splits?.[0].localCategoryId).toBe("cat-1");

      await expect(
        pipe.transform(
          {
            assets: [],
            categories: [],
            transactions: [
              {
                localId: "tx-1",
                localAssetId: "asset-1",
                type: TransactionType.EXPENSE,
                amount: 850,
                date: "2026-12-07T00:00:00.000Z",
                splits: [
                  { categoryId: "cat-1", amount: 500 },
                  { localCategoryId: "cat-2", amount: 350 },
                ],
              },
            ],
          },
          { type: "body", metatype: SyncGuestDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
