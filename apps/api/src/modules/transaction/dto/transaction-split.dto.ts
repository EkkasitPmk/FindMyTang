import { ApiProperty } from "@nestjs/swagger";
import { plainToInstance, Transform, Type } from "class-transformer";
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from "class-validator";

export const MAX_TRANSACTION_SPLITS = 50;

export class CreateTransactionSplitDto {
  @ApiProperty({
    description: "Expense category ID for this split item",
    example: "c1d2e3f4-5678-90ab-cdef-1234567890ab",
    required: true,
    type: String,
  })
  @IsString()
  @IsNotEmpty()
  categoryId!: string;

  @ApiProperty({
    description: "Split item amount (must be strictly greater than 0)",
    example: 250.5,
    required: true,
    type: Number,
  })
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null) return value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed === "" ? Number.NaN : Number(trimmed);
    }
    return typeof value === "number" ? value : Number(value);
  })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({
    description: "Optional note or item name for this split (max 255 chars)",
    example: "Bento box",
    required: false,
    maxLength: 255,
    type: String,
  })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  note?: string;

  @ApiProperty({
    description: "Optional zero-based display order for this split item",
    example: 0,
    required: false,
    type: Number,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  displayOrder?: number;
}

function toSplitDtoInstances(items: unknown[]): unknown[] {
  return items.map((item) => {
    if (item instanceof CreateTransactionSplitDto) return item;
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      return plainToInstance(CreateTransactionSplitDto, item);
    }
    return item;
  });
}

export function transformTransactionSplits(value: unknown): unknown {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? toSplitDtoInstances(parsed) : parsed;
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) {
    return toSplitDtoInstances(value);
  }
  return value;
}
