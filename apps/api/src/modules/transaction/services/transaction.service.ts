import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import type { Cache } from "cache-manager";
import "multer";
import { TransactionRepository } from "../repositories/transaction.repository";
import { AssetRepository } from "../../asset/repositories/asset.repository";
import { CategoryRepository } from "../../category/repositories/category.repository";
import { PrismaService } from "../../../prisma/prisma.service";
import { CreateTransactionDto } from "../dto/create-transaction.dto";
import { UpdateTransactionDto } from "../dto/update-transaction.dto";
import {
  CreateTransactionSplitDto,
  MAX_TRANSACTION_SPLITS,
} from "../dto/transaction-split.dto";
import {
  CategoryType,
  Transaction,
  TransactionSplit,
  TransactionType,
  Prisma,
} from "@prisma/client";
import { TransactionQueryDto } from "../dto/transaction-query.dto";
import { StorageService } from "../../../common/storage/storage.service";

const TRANSACTION_SPLITS_INCLUDE = {
  splits: {
    include: { category: true },
    orderBy: { displayOrder: "asc" as const },
  },
};

type NormalizedSplitInput = {
  categoryId: string;
  amount: number;
  note: string | null;
  displayOrder: number;
};

type TransactionWithSplits = Transaction & {
  splits?: TransactionSplit[];
};

@Injectable()
export class TransactionService implements OnModuleInit, OnModuleDestroy {
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly assetRepository: AssetRepository,
    private readonly categoryRepository: CategoryRepository,
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  private async invalidateSummaryCache(userId: string): Promise<void> {
    await Promise.all([
      this.cacheManager.del(`summary_today_${userId}`),
      this.cacheManager.del(`summary_month_${userId}`),
    ]);
  }

  onModuleInit() {
    this.cleanupTimer = setInterval(
      () => {
        void (async () => {
          try {
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

            const expiredTransactions = await this.prisma.transaction.findMany({
              where: {
                deletedAt: {
                  lte: thirtyDaysAgo,
                },
              },
            });

            if (expiredTransactions.length > 0) {
              console.log(
                `Auto-deleting ${expiredTransactions.length} expired transactions`,
              );

              await Promise.all(
                expiredTransactions
                  .filter((tx) => tx.attachmentUrl)
                  .map((tx) =>
                    this.storageService.removeFile(tx.attachmentUrl),
                  ),
              );

              await this.prisma.transaction.deleteMany({
                where: {
                  id: { in: expiredTransactions.map((t) => t.id) },
                },
              });
            }

            const expiredCategories = await this.prisma.category.findMany({
              where: { deletedAt: { lte: thirtyDaysAgo } },
              select: { id: true },
            });
            if (expiredCategories.length > 0) {
              const categoryIds = expiredCategories.map(
                (category) => category.id,
              );
              await this.prisma.transaction.updateMany({
                where: { categoryId: { in: categoryIds } },
                data: { categoryId: null },
              });
              await this.prisma.transactionSplit.updateMany({
                where: { categoryId: { in: categoryIds } },
                data: { categoryId: null },
              });
              await this.prisma.category.deleteMany({
                where: { id: { in: categoryIds } },
              });
            }

            const expiredAssets = await this.prisma.asset.findMany({
              where: { deletedAt: { lte: thirtyDaysAgo } },
              select: { id: true },
            });
            if (expiredAssets.length > 0) {
              const assetIds = expiredAssets.map((asset) => asset.id);
              const assetTransactions = await this.prisma.transaction.findMany({
                where: {
                  OR: [
                    { assetId: { in: assetIds } },
                    { toAssetId: { in: assetIds } },
                  ],
                  attachmentUrl: { not: null },
                },
                select: { attachmentUrl: true },
              });
              await Promise.all(
                assetTransactions
                  .map((transaction) => transaction.attachmentUrl)
                  .filter((url): url is string => Boolean(url))
                  .map((url) => this.storageService.removeFile(url)),
              );
              await this.prisma.transaction.deleteMany({
                where: { toAssetId: { in: assetIds } },
              });
              await this.prisma.asset.deleteMany({
                where: { id: { in: assetIds } },
              });
            }
          } catch (e) {
            console.error("Error running auto-delete cron:", e);
          }
        })();
      },
      60 * 60 * 1000,
    ); // Check every hour
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  private async handleTransfer(
    tx: Prisma.TransactionClient,
    userId: string,
    dto: CreateTransactionDto,
    attachmentUrl?: string | null,
  ): Promise<Transaction> {
    let toAssetId: string | null = null;
    if (dto.toAssetId) {
      const toAsset = await this.assetRepository.findById(dto.toAssetId);
      if (!toAsset) throw new NotFoundException("Target asset not found");
      if (toAsset.userId !== userId)
        throw new ForbiddenException("You do not own the target asset");
      toAssetId = dto.toAssetId;
    }

    // Optional category for external transfer (e.g. family, food)
    let categoryId: string | null = null;
    if (!toAssetId && dto.categoryId) {
      const category = await this.categoryRepository.findById(dto.categoryId);
      if (!category) throw new NotFoundException("Category not found");
      if (category.userId !== userId)
        throw new ForbiddenException("You do not own this category");
      categoryId = dto.categoryId;
    }

    const transaction = await tx.transaction.create({
      data: {
        type: TransactionType.TRANSFER,
        amount: dto.amount,
        note: dto.note,
        date: new Date(dto.date),
        userId,
        assetId: dto.assetId,
        toAssetId,
        categoryId,
        attachmentUrl,
      },
    });
    await tx.asset.update({
      where: { id: dto.assetId },
      data: { balance: { decrement: dto.amount } },
    });
    if (toAssetId) {
      await tx.asset.update({
        where: { id: toAssetId },
        data: { balance: { increment: dto.amount } },
      });
    }
    return transaction;
  }

  private async handleAdjustment(
    tx: Prisma.TransactionClient,
    userId: string,
    dto: CreateTransactionDto,
    attachmentUrl?: string | null,
  ): Promise<Transaction> {
    const asset = await tx.asset.findUnique({ where: { id: dto.assetId } });
    if (!asset) throw new NotFoundException("Asset not found");

    // dto.amount is the target balance sent by frontend
    const difference = dto.amount - Number(asset.balance);

    const transaction = await tx.transaction.create({
      data: {
        type: TransactionType.ADJUSTMENT,
        amount: difference,
        note: dto.note,
        date: new Date(dto.date),
        userId,
        assetId: dto.assetId,
        attachmentUrl,
      },
    });
    await tx.asset.update({
      where: { id: dto.assetId },
      data: { balance: dto.amount },
    });
    return transaction;
  }

  private assertSplitAmountsMatchTotal(
    totalAmount: number | Prisma.Decimal,
    splits: CreateTransactionSplitDto[],
  ): void {
    const expectedTotal = new Prisma.Decimal(totalAmount);
    if (expectedTotal.lte(0)) {
      throw new BadRequestException(
        "Transaction amount must be greater than 0",
      );
    }

    let splitSum = new Prisma.Decimal(0);
    for (const split of splits) {
      if (!Number.isFinite(split.amount) || split.amount <= 0) {
        throw new BadRequestException(
          "Each split amount must be greater than 0",
        );
      }
      splitSum = splitSum.plus(new Prisma.Decimal(split.amount));
    }

    if (!splitSum.equals(expectedTotal)) {
      throw new BadRequestException(
        "Split amounts must equal the transaction total amount",
      );
    }
  }

  private assertSplitCategoryValid(
    category:
      | {
          id: string;
          userId: string;
          type: CategoryType;
          deletedAt: Date | null;
        }
      | undefined,
    userId: string,
    allowedDeletedCategoryIds: Set<string>,
  ): void {
    if (!category) throw new NotFoundException("Category not found");
    if (category.userId !== userId) {
      throw new ForbiddenException("You do not own this category");
    }
    if (category.deletedAt && !allowedDeletedCategoryIds.has(category.id)) {
      throw new BadRequestException("Category has been deleted");
    }
    if (category.type !== CategoryType.EXPENSE) {
      throw new BadRequestException("Split categories must be of type EXPENSE");
    }
  }

  private async assertValidSplitCategories(
    userId: string,
    splits: CreateTransactionSplitDto[],
    allowedDeletedCategoryIds: Set<string>,
  ): Promise<void> {
    const uniqueCategoryIds = Array.from(
      new Set(splits.map((split) => split.categoryId)),
    );
    const categories = await this.prisma.category.findMany({
      where: { id: { in: uniqueCategoryIds } },
    });
    const categoryMap = new Map(categories.map((cat) => [cat.id, cat]));

    for (const categoryId of uniqueCategoryIds) {
      this.assertSplitCategoryValid(
        categoryMap.get(categoryId),
        userId,
        allowedDeletedCategoryIds,
      );
    }
  }

  private async validateAndNormalizeSplits(
    userId: string,
    type: TransactionType,
    totalAmount: number | Prisma.Decimal,
    splits: CreateTransactionSplitDto[],
    allowedDeletedCategoryIds: Set<string> = new Set(),
  ): Promise<NormalizedSplitInput[]> {
    if (type !== TransactionType.EXPENSE) {
      throw new BadRequestException(
        "Splits are only supported for EXPENSE transactions",
      );
    }

    if (splits.length < 2) {
      throw new BadRequestException(
        "Split transactions must contain at least 2 items",
      );
    }

    if (splits.length > MAX_TRANSACTION_SPLITS) {
      throw new BadRequestException(
        `Split transactions cannot exceed ${MAX_TRANSACTION_SPLITS} items`,
      );
    }

    this.assertSplitAmountsMatchTotal(totalAmount, splits);
    await this.assertValidSplitCategories(
      userId,
      splits,
      allowedDeletedCategoryIds,
    );

    return splits.map((split, index) => ({
      categoryId: split.categoryId,
      amount: split.amount,
      note: split.note ?? null,
      displayOrder: split.displayOrder ?? index,
    }));
  }

  private async handleIncomeExpense(
    tx: Prisma.TransactionClient,
    userId: string,
    dto: CreateTransactionDto,
    attachmentUrl?: string | null,
    normalizedSplits?: NormalizedSplitInput[],
  ): Promise<Transaction> {
    if (normalizedSplits) {
      const transaction = await tx.transaction.create({
        data: {
          type: dto.type,
          amount: dto.amount,
          note: dto.note,
          date: new Date(dto.date),
          userId,
          assetId: dto.assetId,
          categoryId: null,
          attachmentUrl,
          splits: {
            create: normalizedSplits,
          },
        },
        include: TRANSACTION_SPLITS_INCLUDE,
      });

      await tx.asset.update({
        where: { id: dto.assetId },
        data: { balance: { increment: -dto.amount } },
      });
      return transaction;
    }

    if (!dto.categoryId)
      throw new BadRequestException("Category is required for income/expense");
    const category = await this.categoryRepository.findById(dto.categoryId);
    if (!category) throw new NotFoundException("Category not found");
    if (category.userId !== userId)
      throw new ForbiddenException("You do not own this category");

    if (dto.type === TransactionType.INCOME && category.type !== "INCOME")
      throw new BadRequestException("Category must be of type INCOME");
    if (dto.type === TransactionType.EXPENSE && category.type !== "EXPENSE")
      throw new BadRequestException("Category must be of type EXPENSE");

    const transaction = await tx.transaction.create({
      data: {
        type: dto.type,
        amount: dto.amount,
        note: dto.note,
        date: new Date(dto.date),
        userId,
        assetId: dto.assetId,
        categoryId: dto.categoryId,
        attachmentUrl,
      },
    });

    const increment =
      dto.type === TransactionType.INCOME ? dto.amount : -dto.amount;
    await tx.asset.update({
      where: { id: dto.assetId },
      data: { balance: { increment } },
    });
    return transaction;
  }

  private async updateBalances(
    tx: Prisma.TransactionClient,
    type: TransactionType,
    amount: number | Prisma.Decimal,
    assetId: string,
    toAssetId?: string | null,
    isRevert: boolean = false,
  ) {
    const numericAmount = typeof amount === "number" ? amount : Number(amount);
    const multiplier = isRevert ? -1 : 1;
    if (
      type === TransactionType.INCOME ||
      type === TransactionType.ADJUSTMENT
    ) {
      await tx.asset.update({
        where: { id: assetId },
        data: { balance: { increment: numericAmount * multiplier } },
      });
    } else if (type === TransactionType.EXPENSE) {
      await tx.asset.update({
        where: { id: assetId },
        data: { balance: { decrement: numericAmount * multiplier } },
      });
    } else if (type === TransactionType.TRANSFER) {
      await tx.asset.update({
        where: { id: assetId },
        data: { balance: { decrement: numericAmount * multiplier } },
      });
      if (toAssetId) {
        await tx.asset.update({
          where: { id: toAssetId },
          data: { balance: { increment: numericAmount * multiplier } },
        });
      }
    }
  }

  async create(
    userId: string,
    dto: CreateTransactionDto,
    file?: Express.Multer.File,
  ): Promise<Transaction> {
    // 1. Validate main asset
    const asset = await this.assetRepository.findById(dto.assetId);
    if (!asset) throw new NotFoundException("Asset not found");
    if (asset.userId !== userId)
      throw new ForbiddenException("You do not own this asset");

    // Validate splits before uploading attachment to avoid orphaned files on 400
    let normalizedSplits: NormalizedSplitInput[] | undefined;
    if (dto.splits && dto.splits.length > 0) {
      normalizedSplits = await this.validateAndNormalizeSplits(
        userId,
        dto.type,
        dto.amount,
        dto.splits,
      );
    }

    let attachmentUrl = dto.attachmentUrl;
    if (file) {
      const uploadedUrl = await this.storageService.uploadFile(file);
      if (uploadedUrl) {
        attachmentUrl = uploadedUrl;
      }
    }

    // 2. Handle based on type
    const resultTransaction = await this.prisma.$transaction(async (tx) => {
      if (dto.type === TransactionType.TRANSFER) {
        return this.handleTransfer(tx, userId, dto, attachmentUrl);
      } else if (dto.type === TransactionType.ADJUSTMENT) {
        return this.handleAdjustment(tx, userId, dto, attachmentUrl);
      } else {
        return this.handleIncomeExpense(
          tx,
          userId,
          dto,
          attachmentUrl,
          normalizedSplits,
        );
      }
    });

    if (resultTransaction.attachmentUrl) {
      resultTransaction.attachmentUrl = await this.storageService.getSignedUrl(
        resultTransaction.attachmentUrl,
      );
    }
    await this.invalidateSummaryCache(userId);
    return resultTransaction;
  }

  async findAll(
    userId: string,
    query: TransactionQueryDto,
  ): Promise<{
    items: Transaction[];
    total: number;
    nextCursor?: string | null;
    previousCursor?: string | null;
  }> {
    const result = await this.transactionRepository.findAllByUserId(
      userId,
      query,
    );

    // Batch-sign attachment paths in a single Supabase Storage request
    const attachmentUrls = result.items
      .map((item) => item.attachmentUrl)
      .filter((url): url is string => Boolean(url));

    if (attachmentUrls.length > 0) {
      const signedUrlMap =
        await this.storageService.getSignedUrls(attachmentUrls);
      for (const item of result.items) {
        if (item.attachmentUrl) {
          item.attachmentUrl = signedUrlMap.get(item.attachmentUrl) ?? null;
        }
      }
    }

    return result;
  }

  private async handleAttachmentUpdate(
    currentUrl?: string | null,
    dtoUrl?: string | null,
    file?: Express.Multer.File,
  ): Promise<string | null> {
    if (currentUrl && (dtoUrl === null || dtoUrl === "")) {
      await this.storageService.removeFile(currentUrl);
    }

    let attachmentUrl =
      dtoUrl === null || dtoUrl === "" ? null : dtoUrl || currentUrl;

    if (file) {
      const uploadedUrl = await this.storageService.uploadFile(file);
      if (uploadedUrl) {
        attachmentUrl = uploadedUrl;
        if (currentUrl && currentUrl !== attachmentUrl) {
          await this.storageService.removeFile(currentUrl);
        }
      }
    }

    return attachmentUrl ?? null;
  }

  private async resolveToAssetId(
    userId: string,
    newType: TransactionType,
    dtoToAssetId?: string,
    existingToAssetId?: string | null,
  ): Promise<string | null> {
    if (newType !== "TRANSFER" || dtoToAssetId === "") {
      return null;
    }
    const toAssetId = dtoToAssetId ?? existingToAssetId ?? null;
    if (
      dtoToAssetId &&
      dtoToAssetId !== existingToAssetId &&
      this.assetRepository
    ) {
      const toAsset = await this.assetRepository.findById(dtoToAssetId);
      if (!toAsset) throw new NotFoundException("Target asset not found");
      if (toAsset.userId !== userId)
        throw new ForbiddenException("You do not own the target asset");
    }
    return toAssetId;
  }

  private async resolveCategoryId(
    userId: string,
    newType: TransactionType,
    newToAssetId: string | null,
    dtoCategoryId?: string,
    existingCategoryId?: string | null,
  ): Promise<string | null> {
    if (
      (newType === "TRANSFER" && newToAssetId) ||
      newType === "ADJUSTMENT" ||
      dtoCategoryId === ""
    ) {
      return null;
    }
    const categoryId = dtoCategoryId ?? existingCategoryId ?? null;
    if (
      dtoCategoryId &&
      dtoCategoryId !== existingCategoryId &&
      this.categoryRepository
    ) {
      const category = await this.categoryRepository.findById(dtoCategoryId);
      if (!category) throw new NotFoundException("Category not found");
      if (category.userId !== userId)
        throw new ForbiddenException("You do not own this category");
      if (newType === TransactionType.INCOME && category.type !== "INCOME") {
        throw new BadRequestException("Category must be of type INCOME");
      }
      if (newType === TransactionType.EXPENSE && category.type !== "EXPENSE") {
        throw new BadRequestException("Category must be of type EXPENSE");
      }
    }
    return categoryId;
  }

  private assertExistingSplitMetadataUpdateAllowed(
    tx: TransactionWithSplits,
    newType: TransactionType,
    scalarDto: Omit<UpdateTransactionDto, "splits">,
  ): void {
    if (newType !== TransactionType.EXPENSE) {
      throw new BadRequestException(
        "Cannot change type of a split transaction without clearing splits",
      );
    }
    if (
      scalarDto.amount !== undefined &&
      !new Prisma.Decimal(scalarDto.amount).equals(
        new Prisma.Decimal(tx.amount),
      )
    ) {
      throw new BadRequestException(
        "Cannot change amount of a split transaction without providing updated splits",
      );
    }
    if (scalarDto.categoryId) {
      throw new BadRequestException(
        "Cannot set categoryId on a split transaction without clearing splits",
      );
    }
  }

  private async prepareUpdateSplits(
    userId: string,
    tx: TransactionWithSplits,
    newType: TransactionType,
    newAmount: number | Prisma.Decimal,
    scalarDto: Omit<UpdateTransactionDto, "splits">,
    dtoSplits: CreateTransactionSplitDto[] | undefined,
  ): Promise<NormalizedSplitInput[] | undefined> {
    const existingSplits = tx.splits ?? [];
    const isIncomeOrExpense =
      newType === TransactionType.INCOME || newType === TransactionType.EXPENSE;

    if (dtoSplits && dtoSplits.length > 0) {
      const allowedDeletedCategoryIds = new Set<string>(
        [tx.categoryId, ...existingSplits.map((s) => s.categoryId)].filter(
          (catId): catId is string => Boolean(catId),
        ),
      );
      return this.validateAndNormalizeSplits(
        userId,
        newType,
        newAmount,
        dtoSplits,
        allowedDeletedCategoryIds,
      );
    }

    if (dtoSplits?.length === 0) {
      if (isIncomeOrExpense && !scalarDto.categoryId && !tx.categoryId) {
        throw new BadRequestException(
          "Category is required for income/expense",
        );
      }
      return undefined;
    }

    if (existingSplits.length > 0) {
      this.assertExistingSplitMetadataUpdateAllowed(tx, newType, scalarDto);
    }

    return undefined;
  }

  private buildSplitsUpdateWrite(
    normalizedSplits: NormalizedSplitInput[] | undefined,
    isClearingSplits: boolean,
    hasExistingSplits: boolean,
  ): Prisma.TransactionUncheckedUpdateInput["splits"] {
    if (normalizedSplits) {
      return {
        deleteMany: {},
        create: normalizedSplits,
      };
    }
    if (isClearingSplits && hasExistingSplits) {
      return {
        deleteMany: {},
      };
    }
    return undefined;
  }

  private async executeTransactionUpdate(
    prismaTx: Prisma.TransactionClient,
    params: {
      id: string;
      userId: string;
      tx: TransactionWithSplits;
      scalarDto: Omit<UpdateTransactionDto, "splits">;
      newType: TransactionType;
      newAmount: number | Prisma.Decimal;
      newAttachmentUrl: string | null;
      isSplitAfterUpdate: boolean;
      isClearingSplits: boolean;
      splitsWrite: Prisma.TransactionUncheckedUpdateInput["splits"];
      shouldIncludeSplits: boolean;
    },
  ): Promise<Transaction> {
    const {
      id,
      userId,
      tx,
      scalarDto,
      newType,
      newAmount,
      newAttachmentUrl,
      isSplitAfterUpdate,
      isClearingSplits,
      splitsWrite,
      shouldIncludeSplits,
    } = params;

    if (!tx.deletedAt) {
      await this.updateBalances(
        prismaTx,
        tx.type,
        tx.amount,
        tx.assetId,
        tx.toAssetId,
        true,
      );
    }

    const newAssetId = scalarDto.assetId ?? tx.assetId;
    const newToAssetId = await this.resolveToAssetId(
      userId,
      newType,
      scalarDto.toAssetId,
      tx.toAssetId,
    );
    const newCategoryId = isSplitAfterUpdate
      ? null
      : await this.resolveCategoryId(
          userId,
          newType,
          newToAssetId,
          scalarDto.categoryId,
          tx.categoryId,
        );

    const isIncomeOrExpense =
      newType === TransactionType.INCOME || newType === TransactionType.EXPENSE;
    if (isClearingSplits && isIncomeOrExpense && !newCategoryId) {
      throw new BadRequestException("Category is required for income/expense");
    }

    await this.updateBalances(
      prismaTx,
      newType,
      newAmount,
      newAssetId,
      newToAssetId,
      false,
    );

    const updateData: Prisma.TransactionUncheckedUpdateInput = {
      ...scalarDto,
      toAssetId: newToAssetId,
      categoryId: newCategoryId,
      attachmentUrl: newAttachmentUrl,
      date: scalarDto.date ? new Date(scalarDto.date) : undefined,
      deletedAt: null,
    };
    if (splitsWrite) {
      updateData.splits = splitsWrite;
    }

    return prismaTx.transaction.update({
      where: { id },
      data: updateData,
      ...(shouldIncludeSplits ? { include: TRANSACTION_SPLITS_INCLUDE } : {}),
    });
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateTransactionDto,
    file?: Express.Multer.File,
  ): Promise<Transaction> {
    const tx = (await this.transactionRepository.findById(
      id,
      true,
    )) as TransactionWithSplits | null;
    if (!tx) throw new NotFoundException("Transaction not found");
    if (tx.userId !== userId)
      throw new ForbiddenException("You do not own this transaction");

    const hasExistingSplits = (tx.splits ?? []).length > 0;
    const { splits: dtoSplits, ...scalarDto } = dto;
    const hasDtoSplits = dtoSplits !== undefined;
    const isClearingSplits = hasDtoSplits && dtoSplits.length === 0;
    const newType = scalarDto.type ?? tx.type;
    const newAmount = scalarDto.amount ?? tx.amount;

    const normalizedSplits = await this.prepareUpdateSplits(
      userId,
      tx,
      newType,
      newAmount,
      scalarDto,
      dtoSplits,
    );

    const newAttachmentUrl = await this.handleAttachmentUpdate(
      tx.attachmentUrl,
      scalarDto.attachmentUrl,
      file,
    );

    const isSplitAfterUpdate =
      Boolean(normalizedSplits) || (!hasDtoSplits && hasExistingSplits);
    const splitsWrite = this.buildSplitsUpdateWrite(
      normalizedSplits,
      isClearingSplits,
      hasExistingSplits,
    );
    const shouldIncludeSplits = hasExistingSplits || hasDtoSplits;

    const updatedTx = await this.prisma.$transaction((prismaTx) =>
      this.executeTransactionUpdate(prismaTx, {
        id,
        userId,
        tx,
        scalarDto,
        newType,
        newAmount,
        newAttachmentUrl,
        isSplitAfterUpdate,
        isClearingSplits,
        splitsWrite,
        shouldIncludeSplits,
      }),
    );

    if (updatedTx.attachmentUrl) {
      updatedTx.attachmentUrl = await this.storageService.getSignedUrl(
        updatedTx.attachmentUrl,
      );
    }
    await this.invalidateSummaryCache(userId);
    return updatedTx;
  }

  async delete(
    id: string,
    userId: string,
    isHardDelete?: boolean,
  ): Promise<Transaction> {
    const tx = await this.transactionRepository.findById(id, true); // Include soft-deleted if we are hard deleting
    if (!tx) throw new NotFoundException("Transaction not found");
    if (tx.userId !== userId)
      throw new ForbiddenException("You do not own this transaction");

    if (isHardDelete && tx.attachmentUrl) {
      await this.storageService.removeFile(tx.attachmentUrl);
    }

    const deletedTx = await this.prisma.$transaction(async (prismaTx) => {
      // If it's not already soft deleted, revert its balances
      if (!tx.deletedAt) {
        await this.updateBalances(
          prismaTx,
          tx.type,
          tx.amount,
          tx.assetId,
          tx.toAssetId,
          true,
        );
      }

      if (isHardDelete) {
        return prismaTx.transaction.delete({ where: { id } });
      }

      return prismaTx.transaction.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
    });

    await this.invalidateSummaryCache(userId);
    return deletedTx;
  }

  async getAvailableDates(
    userId: string,
    assetId?: string,
    isDeleted?: boolean,
  ) {
    return this.transactionRepository.getAvailableDates(
      userId,
      assetId,
      isDeleted,
    );
  }

  async findOne(userId: string, id: string) {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
      include: {
        asset: true,
        toAsset: true,
        category: true,
        ...TRANSACTION_SPLITS_INCLUDE,
      },
    });
    if (!transaction) throw new NotFoundException("Transaction not found");

    if (transaction.attachmentUrl) {
      transaction.attachmentUrl = await this.storageService.getSignedUrl(
        transaction.attachmentUrl,
      );
    }

    return transaction;
  }

  async applyIncome(
    userId: string,
    assetId: string,
    amount: number,
  ): Promise<void> {
    //  asset.balance += amount
    await this.assetRepository.incrementBalance(assetId, userId, amount);
  }

  async applyExpense(
    userId: string,
    assetId: string,
    amount: number,
  ): Promise<void> {
    await this.assetRepository.decrementBalance(assetId, userId, amount);
  }

  async getAvailableYears(userId: string): Promise<number[]> {
    return this.transactionRepository.getAvailableYears(userId);
  }
}
