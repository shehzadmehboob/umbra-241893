import { DataSource } from "typeorm";
import { Campaign, ConditionsRow, Decision } from "./entities";
import { Baseline1767139200000, Custody1767142800000 } from "./migrations";
export const url = process.env.DATABASE_URL;
const entities = [Campaign, Decision, ConditionsRow];
/** PostgreSQL is the system of record; SQL.js is a single-process laptop aid. */
export const db = new DataSource(
  url
    ? {
        type: "postgres",
        url,
        entities,
        migrations: [Baseline1767139200000, Custody1767142800000],
        extra: {
          max: Number(process.env.DB_POOL || 10),
          connectionTimeoutMillis: 3000,
          statement_timeout: 8000,
        },
      }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "umbra.sqlite",
        autoSave: true,
        entities,
        synchronize: true,
      },
);
