import { ApiProperty } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString } from "class-validator";

export type AnalyticsPeriod = "month" | "year";

export class CategoryBreakdownQueryDto {
  @ApiProperty({
    description:
      'Aggregation period ("month" or "year"). Defaults to "month" if omitted.',
    example: "year",
    required: false,
    enum: ["month", "year"],
  })
  @IsOptional()
  @IsIn(["month", "year"])
  period?: AnalyticsPeriod;

  @ApiProperty({
    description:
      'Month number (1-12). Used when period is "month"; defaults to current month if omitted.',
    example: "6",
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  month?: string;

  @ApiProperty({
    description:
      "Year number (e.g. 2026). Defaults to current year if omitted.",
    example: "2026",
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  year?: string;

  @ApiProperty({
    description:
      "Transaction type filter (EXPENSE, INCOME, TRANSFER, ADJUSTMENT). Defaults to EXPENSE.",
    example: "EXPENSE",
    required: false,
    enum: ["EXPENSE", "INCOME", "TRANSFER", "ADJUSTMENT"],
  })
  @IsOptional()
  @IsString()
  type?: string;
}

export class MonthlyTrendsQueryDto {
  @ApiProperty({
    description:
      "Year number for monthly trends report. Defaults to current year.",
    example: "2026",
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  year?: string;
}

export class CategoryTransactionsQueryDto {
  @ApiProperty({
    description:
      'Aggregation period ("month" or "year"). Defaults to "month" if omitted.',
    example: "year",
    required: false,
    enum: ["month", "year"],
  })
  @IsOptional()
  @IsIn(["month", "year"])
  period?: AnalyticsPeriod;

  @ApiProperty({
    description:
      'Month number (1-12). Used when period is "month"; defaults to current month if omitted.',
    example: "6",
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  month?: string;

  @ApiProperty({
    description:
      "Year number (e.g. 2026). Defaults to current year if omitted.",
    example: "2026",
    required: false,
    type: String,
  })
  @IsOptional()
  @IsString()
  year?: string;
}
