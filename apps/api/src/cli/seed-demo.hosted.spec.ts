import type { PrismaClient } from '@prisma/client';
import {
  DEMO_ACCOUNTS,
  DEMO_DOCTORS,
  DEMO_IDS,
  DEMO_PORTAL_PATIENTS,
  assertApiSeesDemoHospital,
  demoEmail,
  seedFoundation,
} from './seed-demo';

/**
 * A strict in-memory database: it answers only the reads and creates the foundation needs.
 * Any update, upsert or delete throws, so a test passing proves the seed never changes or removes
 * an existing row.
 */
function strictDb() {
  const rows = new Map<string, Record<string, unknown>[]>();
  const creates: string[] = [];
  const table = (m: string) => rows.get(m) ?? (rows.set(m, []), rows.get(m)!);
  const model = (m: string) =>
    new Proxy(
      {},
      {
        get: (_t, op: string) => {
          if (op === 'findUnique')
            return ({ where }: { where: Record<string, unknown> }) =>
              Promise.resolve(
                table(m).find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null,
              );
          if (op === 'create')
            return ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `${m}-${table(m).length + 1}`, ...data };
              table(m).push(row);
              creates.push(m);
              return Promise.resolve(row);
            };
          if (op === 'count')
            return ({ where }: { where: Record<string, unknown> }) =>
              Promise.resolve(
                table(m).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)).length,
              );
          throw new Error(`The demo seed must not call ${m}.${op}`);
        },
      },
    );
  const client: Record<string, unknown> = new Proxy(
    {},
    {
      get: (_t, name: string) =>
        name === '$transaction'
          ? (fn: (tx: unknown) => Promise<unknown>) => fn(client)
          : model(name),
    },
  );
  return { db: client as unknown as PrismaClient, rows, creates, table };
}

const PASSWORD = 'Demo-evaluator-2026';

describe('demo seed foundation (idempotent, never overwrites)', () => {
  jest.setTimeout(60_000);

  it('creates the hospital and every account once; a second run changes nothing', async () => {
    const { db, creates, table } = strictDb();
    const first = await seedFoundation(db, PASSWORD);
    const emails = [...DEMO_ACCOUNTS, ...DEMO_DOCTORS, ...DEMO_PORTAL_PATIENTS].map((a) => a.email);
    for (const e of emails) expect(first).toContain(e);
    expect(table('user').filter((u) => u.email === demoEmail('evaluator'))).toHaveLength(1);
    const evaluator = table('user').find((u) => u.email === demoEmail('evaluator'))!;
    expect(evaluator).toMatchObject({ role: 'HOSPITAL_ADMIN', hospitalId: DEMO_IDS.hospital });
    // A real bcrypt hash, never the password itself.
    expect(evaluator.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(JSON.stringify(table('user'))).not.toContain(PASSWORD);

    const before = creates.length;
    await expect(seedFoundation(db, PASSWORD)).resolves.toEqual([]);
    expect(creates.length).toBe(before);
  });

  it("keeps an evaluator's own changes (name, password) on a later run", async () => {
    const { db, table } = strictDb();
    await seedFoundation(db, PASSWORD);
    const evaluator = table('user').find((u) => u.email === demoEmail('evaluator'))!;
    evaluator.firstName = 'Prof.';
    evaluator.passwordHash = '$2b$12$changed-by-the-evaluator';
    await seedFoundation(db, 'A-different-password-9');
    expect(table('user').find((u) => u.email === demoEmail('evaluator'))).toMatchObject({
      firstName: 'Prof.',
      passwordHash: '$2b$12$changed-by-the-evaluator',
    });
  });

  it('refuses an e-mail that belongs to another hospital, without touching it', async () => {
    const { db, table } = strictDb();
    table('user').push({
      id: 'other',
      email: demoEmail('evaluator'),
      hospitalId: 'another-hospital',
      role: 'HOSPITAL_ADMIN',
    });
    await expect(seedFoundation(db, PASSWORD)).rejects.toThrow(
      /already belongs to another account/,
    );
    expect(table('user').filter((u) => u.email === demoEmail('evaluator'))).toEqual([
      {
        id: 'other',
        email: demoEmail('evaluator'),
        hospitalId: 'another-hospital',
        role: 'HOSPITAL_ADMIN',
      },
    ]);
  });
});

describe('hosted mode: the deployed API must use the seeded database', () => {
  const API = 'https://medcore-demo.example.com';
  afterEach(() => jest.restoreAllMocks());

  const stub = (hospitalId: string | null, loginStatus = 200) =>
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `${API}/api/auth/login`)
        return new Response(
          JSON.stringify(
            loginStatus === 200
              ? { success: true, data: { accessToken: 'access-token' } }
              : {
                  success: false,
                  error: { code: 'INVALID_CREDENTIALS', message: 'Wrong email or password.' },
                },
          ),
          { status: loginStatus },
        );
      if (url === `${API}/api/auth/me`) {
        expect((init?.headers as Record<string, string>).authorization).toBe('Bearer access-token');
        return new Response(JSON.stringify({ success: true, data: { user: { hospitalId } } }));
      }
      throw new Error(`unexpected request ${url}`);
    });

  it('passes when the demo admin signs in normally and belongs to the demo hospital', async () => {
    const f = stub(DEMO_IDS.hospital);
    await expect(assertApiSeesDemoHospital(API, PASSWORD)).resolves.toBeUndefined();
    const [, init] = f.mock.calls[0]!;
    const headers = init!.headers as Record<string, string>;
    // The normal sign-in: CSRF double-submit cookie and header, credentials in the JSON body.
    expect(headers['x-csrf-token']).toBeTruthy();
    expect(headers.cookie).toBe(`mc_csrf=${headers['x-csrf-token']}`);
    expect(JSON.parse(String(init!.body))).toEqual({
      email: demoEmail('admin'),
      password: PASSWORD,
    });
  });

  it('stops when the deployed API reads a different database', async () => {
    stub('a-hospital-in-another-database');
    await expect(assertApiSeesDemoHospital(API, PASSWORD)).rejects.toThrow(
      /does not see the demo hospital/,
    );
  });

  it('stops when sign-in fails, and never repeats the password in the error', async () => {
    stub(null, 401);
    await expect(assertApiSeesDemoHospital(API, PASSWORD)).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(PASSWORD) }),
    );
  });
});
