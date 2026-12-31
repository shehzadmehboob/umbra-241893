import { MigrationInterface, QueryRunner } from "typeorm";
import { current } from "../sky";
/** The starter's schema. IF NOT EXISTS lets an inherited database upgrade. */
export class Baseline1767139200000 implements MigrationInterface {
  name = "Baseline1767139200000";
  async up(q: QueryRunner) {
    await q.query(
      `CREATE TABLE IF NOT EXISTS campaign (id varchar PRIMARY KEY, state text NOT NULL)`,
    );
    await q.query(`CREATE TABLE IF NOT EXISTS decision (
      seq serial PRIMARY KEY, campaign varchar NOT NULL REFERENCES campaign(id),
      version integer NOT NULL, actor varchar NOT NULL, key varchar NOT NULL,
      command text NOT NULL, snapshot text NOT NULL, "at" varchar NOT NULL,
      UNIQUE(campaign,version), UNIQUE(campaign,key))`);
  }
  async down() {
    throw new Error("The baseline holds evidence and is never dropped");
  }
}
/** Frozen conditions, stored replies, request links and an append-only journal. */
export class Custody1767142800000 implements MigrationInterface {
  name = "Custody1767142800000";
  async up(q: QueryRunner) {
    await q.query(
      `CREATE TABLE conditions (id varchar PRIMARY KEY, catalogue text NOT NULL, model text NOT NULL)`,
    );
    await q.query(
      `ALTER TABLE campaign ADD COLUMN conditions varchar REFERENCES conditions(id)`,
    );
    await q.query(
      `ALTER TABLE decision ADD COLUMN conditions varchar REFERENCES conditions(id),
       ADD COLUMN request varchar, ADD COLUMN response text`,
    );
    // Inherited campaigns ran against the catalogue shipped with this release.
    const [{ n }] = await q.query(`SELECT count(*)::int AS n FROM campaign`);
    if (n) {
      await q.query(`INSERT INTO conditions VALUES ($1,$2,$3)`, [
        current.id,
        JSON.stringify(current.catalogue),
        JSON.stringify(current.model),
      ]);
      await q.query(`UPDATE campaign SET conditions=$1`, [current.id]);
      await q.query(`UPDATE decision SET conditions=$1`, [current.id]);
    }
    await q.query(`ALTER TABLE decision ADD CONSTRAINT decision_version_positive CHECK (version > 0),
      ADD CONSTRAINT decision_actor_known CHECK (actor IN ('director','observer'))`);
    await q.query(`ALTER TABLE campaign ADD CONSTRAINT campaign_name_valid
      CHECK (id ~ '^[a-z0-9-]{1,40}$')`);
    await q.query(`CREATE FUNCTION refuse_rewrite() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'historical evidence is append-only'; END $$`);
    for (const t of ["decision", "conditions"])
      await q.query(`CREATE TRIGGER ${t}_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
        ON ${t} FOR EACH STATEMENT EXECUTE FUNCTION refuse_rewrite()`);
  }
  async down(q: QueryRunner) {
    for (const t of ["decision", "conditions"])
      await q.query(`DROP TRIGGER ${t}_append_only ON ${t}`);
    await q.query(`DROP FUNCTION refuse_rewrite()`);
    await q.query(`ALTER TABLE campaign DROP CONSTRAINT campaign_name_valid`);
    await q.query(`ALTER TABLE decision DROP CONSTRAINT decision_actor_known,
      DROP CONSTRAINT decision_version_positive, DROP COLUMN conditions,
      DROP COLUMN request, DROP COLUMN response`);
    await q.query(`ALTER TABLE campaign DROP COLUMN conditions`);
    await q.query(`DROP TABLE conditions`);
  }
}
