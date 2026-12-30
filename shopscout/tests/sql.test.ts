import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real migration on an in-process Postgres (PGlite) with a minimal
 * stand-in for Supabase's auth schema, then checks RLS, the usage guard and
 * duplicate protection as the `authenticated` role.
 */
const MIGRATIONS_DIR = path.join(__dirname, "../supabase/migrations");
const MIGRATIONS = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));
const ME = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

const SUPABASE_STANDIN = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  insert into auth.users values ('${ME}'), ('${OTHER}');
`;
const GRANTS = `
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on all tables in schema public to authenticated;
`;

let db: PGlite;

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ""]);
  await db.exec(`set role authenticated`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}

const consume = (limit: number, service = "places_text_search") =>
  db.query<{ allowed: boolean; used: number }>(`select * from consume_api_usage($1, $2, $3)`, [
    service,
    ["places_text_search", "places_details"],
    limit,
  ]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STANDIN);
  for (const m of MIGRATIONS) await db.exec(m);
  await db.exec(GRANTS);
});

describe("migration", () => {
  it("enables row level security on every table", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relname in ('leads','previews','outreach','api_usage') order by relname`,
    );
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });
});

describe("leads", () => {
  it("saving the same place_id twice keeps one row", async () => {
    await as(ME, async () => {
      const ins = `insert into leads (owner_id, place_id, niche, city, website_state)
                   values ($1, 'ChIJ_dup', 'dentist', 'Dhaka', 'none')
                   on conflict (owner_id, place_id) do nothing returning id`;
      expect((await db.query(ins, [ME])).rows).toHaveLength(1);
      expect((await db.query(ins, [ME])).rows).toHaveLength(0);
      const { rows } = await db.query(`select count(*)::int as n from leads where place_id = 'ChIJ_dup'`);
      expect(rows[0]).toEqual({ n: 1 });
    });
  });

  it("another account cannot see or write my leads", async () => {
    await as(OTHER, async () => {
      const { rows } = await db.query(`select * from leads`);
      expect(rows).toHaveLength(0);
      await expect(
        db.query(`insert into leads (owner_id, place_id, niche, city, website_state) values ($1, 'x', 'a', 'b', 'none')`, [ME]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("signed-out requests see nothing", async () => {
    await as(null, async () => {
      expect((await db.query(`select * from leads`)).rows).toHaveLength(0);
    });
  });
});

describe("consume_api_usage", () => {
  it("counts each request and blocks at the limit", async () => {
    await as(ME, async () => {
      expect((await consume(2)).rows[0]).toEqual({ allowed: true, used: 1 });
      expect((await consume(2, "places_details")).rows[0]).toEqual({ allowed: true, used: 2 });
      expect((await consume(2)).rows[0]).toEqual({ allowed: false, used: 2 });
      const { rows } = await db.query<{ service: string; request_count: number }>(
        `select service, request_count from api_usage order by service`,
      );
      expect(rows).toEqual([
        { service: "places_details", request_count: 1 },
        { service: "places_text_search", request_count: 1 },
      ]);
    });
  });

  it("with limit 1 a fresh account gets exactly one request", async () => {
    await as(OTHER, async () => {
      expect((await consume(1)).rows[0]).toEqual({ allowed: true, used: 1 });
      expect((await consume(1)).rows[0]).toEqual({ allowed: false, used: 1 });
    });
  });

  it("refuses when signed out", async () => {
    await as(null, async () => {
      await expect(consume(10)).rejects.toThrow(/not signed in/);
    });
  });

  it("anon role cannot call it", async () => {
    await db.exec(`set role anon`);
    try {
      await expect(consume(10)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe("milestone 2 migration", () => {
  it("adds stage dates to leads and created_at to outreach", async () => {
    const { rows } = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where (table_name = 'leads' and column_name in ('contacted_at','replied_at','won_at'))
          or (table_name = 'outreach' and column_name = 'created_at') order by 1, 2`,
    );
    expect(rows.map((r) => `${r.table_name}.${r.column_name}`)).toEqual([
      "leads.contacted_at",
      "leads.replied_at",
      "leads.won_at",
      "outreach.created_at",
    ]);
  });

  it("rejects negative deals and bad currency codes", async () => {
    await as(ME, async () => {
      const { rows } = await db.query<{ id: string }>(
        `insert into leads (owner_id, place_id, niche, city, website_state) values ($1, 'ChIJ_m2', 'a', 'b', 'none') returning id`,
        [ME],
      );
      const id = rows[0].id;
      await expect(db.query(`update leads set deal_upfront = -1 where id = $1`, [id])).rejects.toThrow(/deal_upfront_nonneg/);
      await expect(db.query(`update leads set currency = 'taka' where id = $1`, [id])).rejects.toThrow(/currency_code/);
      await db.query(`update leads set deal_upfront = 25000, currency = 'BDT', status = 'won' where id = $1`, [id]);
    });
  });

  it("outreach is owner-only too", async () => {
    const leadId = await as(ME, async () => {
      const { rows } = await db.query<{ id: string }>(`select id from leads where place_id = 'ChIJ_m2'`);
      await db.query(`insert into outreach (owner_id, lead_id, channel, draft) values ($1, $2, 'whatsapp', 'hello')`, [ME, rows[0].id]);
      return rows[0].id;
    });
    await as(OTHER, async () => {
      expect((await db.query(`select * from outreach`)).rows).toHaveLength(0);
      await expect(
        db.query(`insert into outreach (owner_id, lead_id, channel, draft) values ($1, $2, 'call', 'x')`, [ME, leadId]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("updated_at moves on update", async () => {
    await as(ME, async () => {
      const before = (await db.query<{ updated_at: Date }>(`select updated_at from leads where place_id = 'ChIJ_m2'`)).rows[0].updated_at;
      await db.exec(`select pg_sleep(0.01)`);
      await db.query(`update leads set notes = 'x' where place_id = 'ChIJ_m2'`);
      const after = (await db.query<{ updated_at: Date }>(`select updated_at from leads where place_id = 'ChIJ_m2'`)).rows[0].updated_at;
      expect(new Date(after).getTime()).toBeGreaterThan(new Date(before).getTime());
    });
  });
});
