import {
  Column,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from "typeorm";
import type { Input, State, View } from "../domain/campaign";
import type { Model, Sky } from "../domain/types";
@Entity("campaign")
export class Campaign {
  @PrimaryColumn("varchar") id!: string;
  @Column("simple-json") state!: State;
  @Column("varchar", { nullable: true }) conditions!: string | null;
}
/** Catalogue and model exactly as they were when a campaign was opened. */
@Entity("conditions")
export class ConditionsRow {
  @PrimaryColumn("varchar") id!: string;
  @Column("simple-json") catalogue!: Sky;
  @Column("simple-json") model!: Model;
}
@Entity("decision")
@Index(["campaign", "version"], { unique: true })
@Index(["campaign", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column("varchar") campaign!: string;
  @Column("int") version!: number;
  @Column("varchar") actor!: string;
  @Column("varchar") key!: string;
  @Column("simple-json") command!: Input;
  @Column("simple-json") snapshot!: State;
  @Column("varchar") at!: string;
  @Column("varchar", { nullable: true }) conditions!: string | null;
  @Column("varchar", { nullable: true }) request!: string | null;
  @Column("simple-json", { nullable: true, select: false })
  response!: View | null;
}
