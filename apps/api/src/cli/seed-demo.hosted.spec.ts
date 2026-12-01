import type { PrismaClient } from '@prisma/client';
import {
  DEMO_ACCOUNTS,
  DEMO_DOCTORS,
  DEMO_IDS,
  DEMO_PORTAL_PATIENTS,
  DEMO_ACCESS_FILE,
  DEMO_CREDENTIALS_FILE,
  PARTNER_HOSPITALS,
  assertApiSeesDemoHospital,
  demoEmail,
  partnerEmail,
  renderAccessGuide,
  resolveDemoPassword,
  seedFoundation,
  seedPartnerHospitals,
  writeAccessGuide,
} from './seed-demo';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPassword } from '@medcore/types';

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
          if (op === 'findMany')
            return ({ where }: { where: Record<string, unknown> }) =>
              Promise.resolve(
                table(m).filter((r) =>
                  Object.entries(where).every(([k, v]) => {
                    if (v && typeof v === 'object' && 'in' in v)
                      return (v as { in: unknown[] }).in.includes(r[k]);
                    if (v && typeof v === 'object' && 'endsWith' in v)
                      return String(r[k]).endsWith((v as { endsWith: string }).endsWith);
                    return r[k] === v;
                  }),
                ),
              );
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

describe('partner demo hospitals (Greenfield, CityCare)', () => {
  jest.setTimeout(60_000);

  it('creates each hospital once, verified, with its own code, staff and doctor; a rerun changes nothing', async () => {
    const { db, creates, table } = strictDb();
    await seedFoundation(db, PASSWORD);
    await seedPartnerHospitals(db, PASSWORD);
    const codes = table('hospital').map((h) => h.code);
    expect(codes.sort()).toEqual(['DEMOCITY', 'DEMOGREEN', 'DEMOSUN']);
    for (const h of PARTNER_HOSPITALS) {
      expect(table('hospital').find((x) => x.id === h.id)).toMatchObject({
        code: h.code,
        status: 'VERIFIED',
      });
      const staff = table('user').filter((u) => u.hospitalId === h.id);
      expect(staff.map((u) => u.role).sort()).toEqual([
        'ACCOUNTANT',
        'DOCTOR',
        'HOSPITAL_ADMIN',
        'LAB_TECHNICIAN',
        'NURSE',
        'PHARMACIST',
        'RECEPTIONIST',
      ]);
      expect(staff.find((u) => u.role === 'HOSPITAL_ADMIN')!.email).toBe(
        partnerEmail('admin', h.key),
      );
      // A doctor needs a schedule to be bookable: one row per weekday.
      expect(table('doctorSchedule').filter((x) => x.hospitalId === h.id)).toHaveLength(7);
    }
    const emails = table('user').map((u) => u.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(JSON.stringify(table('user'))).not.toContain(PASSWORD);

    const before = creates.length;
    await expect(seedPartnerHospitals(db, PASSWORD)).resolves.toEqual([]);
    expect(creates.length).toBe(before);
  });

  it('refuses a demo code already used by another hospital, changing nothing', async () => {
    const { db, table } = strictDb();
    table('hospital').push({ id: 'real-hospital', code: 'DEMOGREEN', name: 'A real hospital' });
    await expect(seedPartnerHospitals(db, PASSWORD)).rejects.toThrow(/DEMOGREEN already belongs/);
    expect(table('hospital')).toHaveLength(1);
    expect(table('user')).toHaveLength(0);
  });
});

describe('demo password and access guide', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'medcore-demo-'));

  it('uses DEMO_PASSWORD when set and writes nothing', () => {
    const d = dir();
    expect(resolveDemoPassword({ DEMO_PASSWORD: PASSWORD }, d)).toEqual({
      password: PASSWORD,
      source: 'env',
    });
    expect(() => statSync(join(d, DEMO_CREDENTIALS_FILE))).toThrow();
  });

  it('otherwise generates a valid password once, saves it owner-only, and reuses it', () => {
    const d = dir();
    const first = resolveDemoPassword({}, d);
    expect(first.source).toBe('generated');
    expect(checkPassword(first.password, demoEmail('admin'))).toBeNull();
    expect(statSync(join(d, DEMO_CREDENTIALS_FILE)).mode & 0o777).toBe(0o600);
    expect(resolveDemoPassword({}, d)).toEqual({ password: first.password, source: 'file' });
  });

  it('refuses a credentials file without a password line instead of guessing', () => {
    const d = dir();
    writeFileSync(join(d, DEMO_CREDENTIALS_FILE), 'nothing here\n');
    expect(() => resolveDemoPassword({}, d)).toThrow(/no "password:" line/);
  });

  it('writes the guide from the database: real codes, accounts and roles', async () => {
    const { db } = strictDb();
    await seedFoundation(db, PASSWORD);
    await seedPartnerHospitals(db, PASSWORD);
    const d = dir();
    const file = await writeAccessGuide(db, 'https://medcore-demo.example.com', PASSWORD, d);
    expect(file).toBe(join(d, DEMO_ACCESS_FILE));
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const guide = readFileSync(file, 'utf8');
    for (const code of ['DEMOSUN', 'DEMOGREEN', 'DEMOCITY']) expect(guide).toContain(`\`${code}\``);
    for (const e of [
      demoEmail('evaluator'),
      demoEmail('ananya'),
      partnerEmail('admin', 'citycare'),
    ])
      expect(guide).toContain(e);
    expect(guide).toContain('https://medcore-demo.example.com/login');
  });

  it('renders nothing it was not given', () => {
    expect(renderAccessGuide('https://x.example', 'pw-1234567890', [])).not.toMatch(/DEMO[A-Z]+/);
  });
});
