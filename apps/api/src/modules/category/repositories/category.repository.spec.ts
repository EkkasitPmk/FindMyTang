import { CategoryRepository } from "./category.repository";

describe("CategoryRepository hardDelete", () => {
  it("clears categoryId on both Transaction and TransactionSplit before deleting category", async () => {
    const category = { id: "cat-1", userId: "user-1", name: "Food" };
    const categoryFindFirst = jest.fn().mockResolvedValue(category);
    const transactionUpdateMany = jest.fn().mockResolvedValue({ count: 2 });
    const transactionSplitUpdateMany = jest
      .fn()
      .mockResolvedValue({ count: 3 });
    const categoryDelete = jest.fn().mockResolvedValue(category);

    const repository = Object.create(
      CategoryRepository.prototype,
    ) as CategoryRepository;
    Object.assign(repository, {
      prisma: {
        category: {
          findFirst: categoryFindFirst,
          delete: categoryDelete,
        },
        transaction: { updateMany: transactionUpdateMany },
        transactionSplit: { updateMany: transactionSplitUpdateMany },
      },
    });

    const result = await repository.hardDelete("cat-1", "user-1");

    expect(result).toEqual(category);
    expect(transactionUpdateMany).toHaveBeenCalledWith({
      where: { categoryId: "cat-1" },
      data: { categoryId: null },
    });
    expect(transactionSplitUpdateMany).toHaveBeenCalledWith({
      where: { categoryId: "cat-1" },
      data: { categoryId: null },
    });
    expect(categoryDelete).toHaveBeenCalledWith({
      where: { id: "cat-1" },
    });
  });
});
