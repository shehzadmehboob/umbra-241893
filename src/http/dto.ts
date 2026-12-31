import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from "class-validator";
import type { Report } from "../domain/types";
export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) version!: number;
  @IsIn(["plan", "lock", "report", "seal"]) action!: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(18)
  @IsString({ each: true })
  sites?: string[];
  @IsOptional() @IsString() @Length(1, 40) station?: string;
  @IsOptional() @IsIn(["HIT", "MISS", "CLOUD"]) kind?: Report["kind"];
  @IsOptional() @IsInt() @Min(1) revision?: number;
  @IsOptional() @IsInt() @Min(-60000) @Max(60000) start?: number;
  @IsOptional() @IsInt() @Min(-60000) @Max(60000) end?: number;
}
export class Login {
  @IsIn(["director", "observer", "analyst"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
