import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
  Param,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from "@nestjs/swagger";
import { AnalyticsService } from "../services/analytics.service";
import {
  type AnalyticsPeriod,
  CategoryBreakdownQueryDto,
  MonthlyTrendsQueryDto,
  CategoryTransactionsQueryDto,
} from "../dto/analytics-query.dto";
import {
  CategoryBreakdownResponseDto,
  MonthlyTrendsResponseDto,
  AssetDistributionResponseDto,
  CategoryTransactionsResponseDto,
} from "../dto/analytics-response.dto";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import type { Request } from "express";

function parsePeriodParam(period?: string): AnalyticsPeriod {
  if (!period || period === "month") return "month";
  if (period === "year") return "year";
  throw new BadRequestException("Invalid period parameter");
}

function parseMonthParam(month?: string): number {
  if (month === undefined) return new Date().getMonth() + 1;
  if (!/^\d{1,2}$/.test(month)) {
    throw new BadRequestException("Invalid month parameter");
  }
  const parsed = Number.parseInt(month, 10);
  if (parsed < 1 || parsed > 12) {
    throw new BadRequestException("Month must be between 1 and 12");
  }
  return parsed;
}

function parseYearParam(year?: string): number {
  if (year === undefined) return new Date().getFullYear();
  if (!/^\d{4}$/.test(year)) {
    throw new BadRequestException("Invalid year parameter");
  }
  const parsed = Number.parseInt(year, 10);
  if (parsed < 1900 || parsed > 2100) {
    throw new BadRequestException("Year must be between 1900 and 2100");
  }
  return parsed;
}

@ApiTags("Analytics")
@ApiBearerAuth()
@Controller("analytics")
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get("categories")
  @ApiOperation({
    summary: "Get category breakdown report",
    description:
      "Calculates financial breakdown by category for a given month or full year (defaults to monthly report for current month and year).",
  })
  @ApiResponse({
    status: 200,
    description: "Category breakdown retrieved successfully.",
    type: CategoryBreakdownResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid query parameters.",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized access.",
  })
  async getCategoryBreakdown(
    @Req() req: Request,
    @Query() query: CategoryBreakdownQueryDto,
  ): Promise<CategoryBreakdownResponseDto> {
    const userId = (req.user as { id: string }).id;
    const period = parsePeriodParam(query.period);
    const m =
      period === "year" && query.month === undefined
        ? 1
        : parseMonthParam(query.month);
    const y = parseYearParam(query.year);
    const t = ["INCOME", "TRANSFER", "ADJUSTMENT"].includes(
      query.type as string,
    )
      ? (query.type as "INCOME" | "TRANSFER" | "ADJUSTMENT")
      : "EXPENSE";
    return this.analyticsService.getCategoryBreakdown(userId, m, y, t, period);
  }

  @Get("trends")
  @ApiOperation({
    summary: "Get 12-month financial trends",
    description:
      "Retrieves 12-month income, expense, transfer, adjustment, and net cash flow trends for a specific year.",
  })
  @ApiResponse({
    status: 200,
    description: "Monthly trends retrieved successfully.",
    type: MonthlyTrendsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid year parameter.",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized access.",
  })
  async getMonthlyTrends(
    @Req() req: Request,
    @Query() query: MonthlyTrendsQueryDto,
  ): Promise<MonthlyTrendsResponseDto> {
    const userId = (req.user as { id: string }).id;
    const y = parseYearParam(query.year);
    return this.analyticsService.getMonthlyTrends(userId, y);
  }

  @Get("assets")
  @ApiOperation({
    summary: "Get asset distribution report",
    description:
      "Calculates asset distribution percentage grouped by asset type (e.g. Bank, Cash, Investment).",
  })
  @ApiResponse({
    status: 200,
    description: "Asset distribution report retrieved successfully.",
    type: AssetDistributionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized access.",
  })
  async getAssetDistribution(
    @Req() req: Request,
  ): Promise<AssetDistributionResponseDto> {
    const userId = (req.user as { id: string }).id;
    return this.analyticsService.getAssetDistribution(userId);
  }

  @Get("categories/:id/transactions")
  @ApiOperation({
    summary: "Get category drill-down transactions",
    description:
      "Fetches detailed transactions under a specific category for a given month (MoM) or full year (YoY).",
  })
  @ApiParam({
    name: "id",
    description: "Unique category ID (UUID)",
    example: "c1d2e3f4-5678-90ab-cdef-1234567890ab",
  })
  @ApiResponse({
    status: 200,
    description: "Category drill-down details retrieved successfully.",
    type: CategoryTransactionsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid query parameters.",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized access.",
  })
  @ApiResponse({
    status: 404,
    description: "Category not found.",
  })
  async getCategoryTransactions(
    @Req() req: Request,
    @Param("id") categoryId: string,
    @Query() query: CategoryTransactionsQueryDto,
  ): Promise<CategoryTransactionsResponseDto> {
    const userId = (req.user as { id: string }).id;
    const period = parsePeriodParam(query.period);
    const m =
      period === "year" && query.month === undefined
        ? 1
        : parseMonthParam(query.month);
    const y = parseYearParam(query.year);
    return this.analyticsService.getCategoryTransactions(
      userId,
      categoryId,
      m,
      y,
      period,
    );
  }
}
