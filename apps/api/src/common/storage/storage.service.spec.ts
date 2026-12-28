import { ConfigService } from "@nestjs/config";
import { createClient } from "@supabase/supabase-js";
import { StorageService } from "./storage.service";

jest.mock("@supabase/supabase-js", () => ({
  createClient: jest.fn(),
}));

const mockCreateClient = jest.mocked(createClient);

function createStorageService(options?: {
  configured?: boolean;
  bucket?: string;
  createSignedUrl?: jest.Mock;
  createSignedUrls?: jest.Mock;
}) {
  const configured = options?.configured ?? true;
  const bucket = options?.bucket ?? "attachments";
  const createSignedUrl = options?.createSignedUrl ?? jest.fn();
  const createSignedUrls = options?.createSignedUrls ?? jest.fn();
  const from = jest.fn(() => ({
    createSignedUrl,
    createSignedUrls,
  }));

  mockCreateClient.mockReturnValue({
    storage: { from },
  } as unknown as ReturnType<typeof createClient>);

  const configMap: Record<string, string> = configured
    ? {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
        SUPABASE_BUCKET: bucket,
      }
    : {
        SUPABASE_BUCKET: bucket,
      };

  const configService = {
    get: jest.fn((key: string) => configMap[key]),
  } as unknown as ConfigService;

  const service = new StorageService(configService);
  return { service, from, createSignedUrl, createSignedUrls };
}

describe("StorageService", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_BUCKET;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("getSignedUrl", () => {
    it("signs bucket paths and preserves external URLs", async () => {
      const createSignedUrl = jest.fn().mockResolvedValue({
        data: { signedUrl: "https://signed.example/receipt-1.jpg" },
      });
      const { service, from } = createStorageService({ createSignedUrl });

      await expect(
        service.getSignedUrl(
          "https://example.supabase.co/storage/v1/object/public/attachments/receipt-1.jpg",
          600,
        ),
      ).resolves.toBe("https://signed.example/receipt-1.jpg");
      expect(from).toHaveBeenCalledWith("attachments");
      expect(createSignedUrl).toHaveBeenCalledWith("receipt-1.jpg", 600);

      await expect(
        service.getSignedUrl("https://cdn.other.com/img.png"),
      ).resolves.toBe("https://cdn.other.com/img.png");
      expect(createSignedUrl).toHaveBeenCalledTimes(1);
    });
  });

  describe("getSignedUrls", () => {
    it("returns an empty map for empty input without calling Supabase", async () => {
      const { service, from } = createStorageService();

      const result = await service.getSignedUrls([]);

      expect(result.size).toBe(0);
      expect(from).not.toHaveBeenCalled();
    });

    it("returns null for every key when Supabase is not configured", async () => {
      const { service, from } = createStorageService({ configured: false });

      const result = await service.getSignedUrls([
        "receipt-1.jpg",
        "https://cdn.other.com/img.png",
      ]);

      expect(result.get("receipt-1.jpg")).toBeNull();
      expect(result.get("https://cdn.other.com/img.png")).toBeNull();
      expect(from).not.toHaveBeenCalled();
    });

    it("batch-signs deduplicated storage paths and bucket URLs in a single call while preserving external URLs", async () => {
      const bucketUrl =
        "https://example.supabase.co/storage/v1/object/public/attachments/receipt-1.jpg";
      const emptyBucketUrl =
        "https://example.supabase.co/storage/v1/object/public/attachments/";
      const externalUrl = "https://cdn.other.com/receipt.png";
      const createSignedUrls = jest.fn().mockResolvedValue({
        data: [
          {
            error: null,
            path: "receipt-1.jpg",
            signedUrl: "https://signed.example/receipt-1.jpg?token=1",
          },
          {
            error: null,
            path: "receipt-2.jpg",
            signedUrl: "https://signed.example/receipt-2.jpg?token=2",
          },
        ],
        error: null,
      });
      const { service, from } = createStorageService({ createSignedUrls });

      const result = await service.getSignedUrls(
        [
          "receipt-1.jpg",
          "receipt-1.jpg",
          bucketUrl,
          emptyBucketUrl,
          "receipt-2.jpg",
          externalUrl,
          "",
        ],
        1800,
      );

      expect(from).toHaveBeenCalledTimes(1);
      expect(from).toHaveBeenCalledWith("attachments");
      expect(createSignedUrls).toHaveBeenCalledTimes(1);
      expect(createSignedUrls).toHaveBeenCalledWith(
        ["receipt-1.jpg", "receipt-2.jpg"],
        1800,
      );
      expect(result.get("receipt-1.jpg")).toBe(
        "https://signed.example/receipt-1.jpg?token=1",
      );
      expect(result.get(bucketUrl)).toBe(
        "https://signed.example/receipt-1.jpg?token=1",
      );
      expect(result.get(emptyBucketUrl)).toBeNull();
      expect(result.get("receipt-2.jpg")).toBe(
        "https://signed.example/receipt-2.jpg?token=2",
      );
      expect(result.get(externalUrl)).toBe(externalUrl);
      expect(result.get("")).toBeNull();
    });

    it("skips Supabase completely when all inputs are external URLs", async () => {
      const { service, from, createSignedUrls } = createStorageService();
      const externalUrl = "https://cdn.other.com/receipt.png";

      const result = await service.getSignedUrls([externalUrl]);

      expect(result.get(externalUrl)).toBe(externalUrl);
      expect(from).not.toHaveBeenCalled();
      expect(createSignedUrls).not.toHaveBeenCalled();
    });

    it("handles per-item errors and null-path entries without failing valid items", async () => {
      const createSignedUrls = jest.fn().mockResolvedValue({
        data: [
          {
            error: null,
            path: "ok.jpg",
            signedUrl: "https://signed.example/ok.jpg",
          },
          {
            error: "Object not found",
            path: null,
            signedUrl: null,
          },
        ],
        error: null,
      });
      const { service } = createStorageService({ createSignedUrls });

      const result = await service.getSignedUrls(["ok.jpg", "missing.jpg"]);

      expect(result.get("ok.jpg")).toBe("https://signed.example/ok.jpg");
      expect(result.get("missing.jpg")).toBeNull();
    });

    it("returns null for storage keys while keeping external URLs when Supabase returns an error", async () => {
      const createSignedUrls = jest.fn().mockResolvedValue({
        data: null,
        error: { message: "rate limited" },
      });
      const { service } = createStorageService({ createSignedUrls });
      const externalUrl = "https://cdn.other.com/receipt.png";

      const result = await service.getSignedUrls(["a.jpg", externalUrl]);

      expect(result.get("a.jpg")).toBeNull();
      expect(result.get(externalUrl)).toBe(externalUrl);
    });

    it("returns null for storage keys while keeping external URLs when Supabase throws", async () => {
      const createSignedUrls = jest
        .fn()
        .mockRejectedValue(new Error("network failure"));
      const { service } = createStorageService({ createSignedUrls });
      const externalUrl = "https://cdn.other.com/receipt.png";

      const result = await service.getSignedUrls(["a.jpg", externalUrl]);

      expect(result.get("a.jpg")).toBeNull();
      expect(result.get(externalUrl)).toBe(externalUrl);
    });
  });
});
