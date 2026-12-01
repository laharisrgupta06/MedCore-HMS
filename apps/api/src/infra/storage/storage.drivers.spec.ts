import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import type { PrismaService } from '../prisma/prisma.service';
import { StorageService } from './storage.service';

/** An in-memory stored_objects table with the database's primary-key rule. */
function fakePrisma() {
  const rows = new Map<string, { key: string; data: Uint8Array; sizeBytes: number }>();
  const storedObject = {
    create: jest.fn(({ data }: { data: { key: string; data: Uint8Array; sizeBytes: number } }) => {
      if (rows.has(data.key)) return Promise.reject(new Error('Unique constraint failed on key'));
      rows.set(data.key, data);
      return Promise.resolve(data);
    }),
    findUnique: jest.fn(({ where }: { where: { key: string } }) =>
      Promise.resolve(rows.get(where.key) ?? null),
    ),
    deleteMany: jest.fn(({ where }: { where: { key: string } }) =>
      Promise.resolve({ count: rows.delete(where.key) ? 1 : 0 }),
    ),
  };
  return { rows, prisma: { storedObject } as unknown as PrismaService, storedObject };
}

const config = (driver: 'disk' | 'database', dir: string) =>
  ({
    get: (k: keyof Env) => (k === 'FILE_STORAGE_DIR' ? dir : driver),
  }) as unknown as ConfigService<Env, true>;

describe('StorageService', () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);

  for (const driver of ['disk', 'database'] as const) {
    describe(`${driver} driver`, () => {
      const setup = () => {
        const f = fakePrisma();
        const dir = mkdtempSync(join(tmpdir(), 'medcore-storage-'));
        return { ...f, storage: new StorageService(config(driver, dir), f.prisma) };
      };

      it('returns exactly the bytes that were stored', async () => {
        const { storage } = setup();
        await storage.put('h1/signatures/a.png', bytes);
        await expect(storage.get('h1/signatures/a.png')).resolves.toEqual(bytes);
      });

      it('writes a key once: storing the same key again is an error', async () => {
        const { storage } = setup();
        await storage.put('h1/x/once.pdf', bytes);
        await expect(storage.put('h1/x/once.pdf', Buffer.from('other'))).rejects.toThrow();
        await expect(storage.get('h1/x/once.pdf')).resolves.toEqual(bytes);
      });

      it('reading a missing key is an error; removing a missing key is not', async () => {
        const { storage } = setup();
        await expect(storage.get('h1/x/missing.pdf')).rejects.toThrow();
        await expect(storage.remove('h1/x/missing.pdf')).resolves.toBeUndefined();
        await storage.put('h1/x/gone.pdf', bytes);
        await storage.remove('h1/x/gone.pdf');
        await expect(storage.get('h1/x/gone.pdf')).rejects.toThrow();
      });

      it('refuses a key that escapes the storage root', async () => {
        const { storage } = setup();
        await expect(storage.put('../outside.txt', bytes)).rejects.toThrow(/Invalid storage key/);
      });
    });
  }

  it('database driver keeps the bytes in the database, never on disk', async () => {
    const f = fakePrisma();
    const dir = mkdtempSync(join(tmpdir(), 'medcore-storage-'));
    const storage = new StorageService(config('database', dir), f.prisma);
    await storage.put('h1/reports/r.pdf', bytes);
    expect(f.storedObject.create).toHaveBeenCalledWith({
      data: { key: 'h1/reports/r.pdf', data: new Uint8Array(bytes), sizeBytes: bytes.length },
    });
    const disk = new StorageService(config('disk', dir), fakePrisma().prisma);
    await expect(disk.get('h1/reports/r.pdf')).rejects.toThrow();
  });

  it('disk driver never touches the database', async () => {
    const f = fakePrisma();
    const storage = new StorageService(
      config('disk', mkdtempSync(join(tmpdir(), 'medcore-storage-'))),
      f.prisma,
    );
    await storage.put('h1/a.bin', bytes);
    await storage.get('h1/a.bin');
    await storage.remove('h1/a.bin');
    expect(f.storedObject.create).not.toHaveBeenCalled();
    expect(f.storedObject.findUnique).not.toHaveBeenCalled();
    expect(f.storedObject.deleteMany).not.toHaveBeenCalled();
  });
});
