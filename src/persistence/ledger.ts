import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { EntityManager } from "typeorm";
import {
  authorise,
  Input,
  meaning,
  normalise,
  opening,
  present,
  transition,
  View,
} from "../domain/campaign";
import { conditions as seal } from "../domain/catalogue";
import { account, statement } from "../domain/publication";
import { Conditions } from "../domain/types";
import { remember } from "../platform/cache";
import { commits, replays } from "../platform/metrics";
import { instance, release } from "../platform/runtime";
import { current } from "../sky";
import { db, url } from "./database";
import { Campaign, ConditionsRow, Decision } from "./entities";
export type Outcome = { state: View; replayed: boolean };
@Injectable()
export class Ledger {
  private tail: Promise<unknown> = Promise.resolve();
  private known = new Map<string, Conditions>([[current.id, current]]);
  /** SQL.js has one connection, so local work is queued; PostgreSQL is not. */
  private queue<T>(work: () => Promise<T>): Promise<T> {
    if (url) return work();
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async frozen(id: string | null | undefined, m: EntityManager) {
    if (!id) return current;
    const hit = this.known.get(id);
    if (hit) return hit;
    const row = await m.findOneByOrFail(ConditionsRow, { id });
    const value = { ...seal(row.catalogue, row.model), id };
    this.known.set(id, value);
    return value;
  }
  async head(id: string) {
    const row = await db.manager.findOne(Decision, {
      where: { campaign: id },
      order: { version: "DESC" },
      select: { seq: true, version: true, conditions: true },
    });
    return { version: row?.version ?? 0, conditions: row?.conditions };
  }
  /** Conditions of a named campaign, or the service's own when unopened. */
  conditions(id?: string) {
    if (!id) return Promise.resolve(current);
    return this.queue(async () =>
      this.frozen((await this.head(id)).conditions, db.manager),
    );
  }
  events(id: string, upto?: number) {
    return this.queue(async () => {
      const rows = await db.manager.find(Decision, {
        where: { campaign: id },
        order: { version: "ASC" },
      });
      if (upto !== undefined && upto > rows.length)
        throw new BadRequestException("Unknown version");
      return upto === undefined ? rows : rows.slice(0, upto);
    });
  }
  read(id: string, cut?: number) {
    return this.queue(async () => {
      // The authoritative version always comes from the journal's index.
      const head = await this.head(id);
      const at = cut ?? head.version;
      if (at > head.version)
        throw new BadRequestException(
          `Unknown version: ${id} has ${head.version} decisions`,
        );
      if (at === 0)
        return {
          value: present(
            opening(),
            await this.frozen(head.conditions, db.manager),
          ),
          source: "opening",
        };
      return remember(`umbra:${release}:view:${id}:v${at}`, async () => {
        const row = await db.manager.findOneByOrFail(Decision, {
          campaign: id,
          version: at,
        });
        return present(
          row.snapshot,
          await this.frozen(row.conditions, db.manager),
        );
      });
    });
  }
  async apply(
    id: string,
    raw: Input,
    actor: string,
    request: string,
  ): Promise<Outcome> {
    authorise(raw.action, actor);
    const c = normalise(raw);
    const outcome = await this.queue(() =>
      db.transaction(async (m) => {
        if (url) {
          // Order: campaign advisory lock, then its row. The advisory lock also
          // covers a campaign that has no row yet. Other names never wait here.
          await m.query("SET LOCAL lock_timeout = '4s'");
          await m.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            [id],
          );
        }
        const prev = await m.findOne(Decision, {
          where: { campaign: id, key: c.key },
          select: {
            seq: true,
            actor: true,
            command: true,
            snapshot: true,
            conditions: true,
            response: true,
          },
        });
        if (prev) {
          if (prev.actor !== actor || meaning(prev.command) !== meaning(c))
            throw new ConflictException(
              "Key taken: it already names a different command",
            );
          return {
            state:
              prev.response ??
              present(prev.snapshot, await this.frozen(prev.conditions, m)),
            replayed: true,
          };
        }
        let night = await m.findOne(Campaign, {
          where: { id },
          ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
        });
        const world = await this.frozen(night?.conditions, m);
        const next = transition(night?.state ?? opening(), c, actor, world);
        await m
          .createQueryBuilder()
          .insert()
          .into(ConditionsRow)
          .values({
            id: world.id,
            catalogue: world.catalogue as never,
            model: world.model as never,
          })
          .orIgnore()
          .execute();
        night ??= m.create(Campaign, { id });
        night.state = next;
        night.conditions = world.id;
        await m.save(night);
        const state = present(next, world);
        await m.insert(Decision, {
          campaign: id,
          version: next.version,
          key: c.key,
          actor,
          command: c,
          snapshot: next,
          at: new Date().toISOString(),
          conditions: world.id,
          request,
          response: state,
        } as never);
        return { state, replayed: false };
      }),
    );
    if (outcome.replayed) replays.inc();
    else commits.inc({ action: c.action });
    return outcome;
  }
  /** Self-contained package: enough to replay without this service. */
  async dossier(id: string, cut?: number) {
    const { value: view } = await this.read(id, cut);
    const world = await this.conditions(id);
    const journal = await this.events(id, view.version);
    return {
      format: "umbra-evidence/1",
      campaign: id,
      version: view.version,
      release: { id: release, instance },
      conditions: {
        id: world.id,
        catalogueId: world.catalogueId,
        modelId: world.modelId,
        catalogue: world.catalogue,
        model: world.model,
      },
      journal,
      result: {
        phase: view.phase,
        sites: view.sites,
        reports: view.reports,
        verdict: view.verdict,
        supported: view.supported,
        clear: view.clear,
        distribution: view.posterior.map(({ id, p }) => ({ id, p })),
      },
      statement: statement(id, view),
      account: account(view, world.catalogue),
    };
  }
}
