import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { cookies } from "next/headers";
import {
  getAssetDistributionServer,
  getCategoryBreakdownServer,
  getDrilldownServer,
  getMonthlyTrendsServer,
} from "./analytics.server";

const mockCookies = vi.mocked(cookies);
const categoryBreakdown = {
  summary: { income: 0, expense: 25, transfer: 0, adjust: 0, net: -25 },
  breakdown: [],
};

describe("analytics.server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("does not read cloud analytics without an access token", async () => {
    mockCookies.mockResolvedValue({ has: () => false } as never);

    await expect(
      getCategoryBreakdownServer(8, 2026, "EXPENSE"),
    ).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("forwards request cookies, disables cache, and validates responses", async () => {
    mockCookies.mockResolvedValue({
      has: () => true,
      toString: () => "access_token=token",
    } as never);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => categoryBreakdown,
    } as Response);

    await expect(
      getCategoryBreakdownServer(7, 2026, "INCOME"),
    ).resolves.toEqual(categoryBreakdown);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        "/analytics/categories?month=7&year=2026&type=INCOME",
      ),
      expect.objectContaining({
        cache: "no-store",
        headers: { cookie: "access_token=token" },
      }),
    );
  });

  it("returns null when an authenticated drilldown request fails", async () => {
    mockCookies.mockResolvedValue({
      has: () => true,
      toString: () => "access_token=token",
    } as never);
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);

    await expect(getDrilldownServer("category-1", 8, 2026)).resolves.toBeNull();
  });

  it("returns null when an authenticated response fails schema validation", async () => {
    mockCookies.mockResolvedValue({
      has: () => true,
      toString: () => "access_token=token",
    } as never);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ months: "invalid" }),
    } as Response);

    await expect(getMonthlyTrendsServer(2030)).resolves.toBeNull();
  });

  it("fetches asset distribution when authenticated", async () => {
    mockCookies.mockResolvedValue({
      has: () => true,
      toString: () => "access_token=token",
    } as never);
    const assetDistribution = {
      totalAssets: 1000,
      distribution: [],
    };
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => assetDistribution,
    } as Response);

    await expect(getAssetDistributionServer()).resolves.toEqual(
      assetDistribution,
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/analytics/assets"),
      expect.objectContaining({
        cache: "no-store",
        headers: { cookie: "access_token=token" },
      }),
    );
  });

  it("requests yearly category breakdown and yearly drilldown with period=year", async () => {
    mockCookies.mockResolvedValue({
      has: () => true,
      toString: () => "access_token=token",
    } as never);
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => categoryBreakdown,
    } as Response);

    await expect(
      getCategoryBreakdownServer(12, 2026, "EXPENSE", "year"),
    ).resolves.toEqual(categoryBreakdown);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        "/analytics/categories?period=year&year=2026&type=EXPENSE",
      ),
      expect.objectContaining({ cache: "no-store" }),
    );

    const drilldownPayload = {
      category: {
        id: "category-1",
        name: "Food",
        color: "#FF5733",
        icon: null,
      },
      summary: {
        currentMonth: 1200,
        previousMonth: 1000,
        percentageChange: 20,
        percentageOfTotal: 50,
      },
      transactions: [],
    };
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => drilldownPayload,
    } as Response);

    await expect(
      getDrilldownServer("category-1", 12, 2026, "year"),
    ).resolves.toEqual(drilldownPayload);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        "/analytics/categories/category-1/transactions?period=year&year=2026",
      ),
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});
