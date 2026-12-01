import { z } from 'zod';

/** JWT secrets must be at least 256 bits (PRD section 10: "Minimum 256-bit random secret"). */
const secret = z
  .string()
  .min(32, 'must be at least 32 characters (256-bit). Generate one with: openssl rand -hex 32')
  .refine(
    (v) => !v.toLowerCase().includes('replace-with'),
    'still contains the .env.example placeholder',
  );

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection URL'),
    REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must be a redis:// or rediss:// URL'),
    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    /** pgcrypto key for clinical text at rest (SEC-014, EMR-012). Losing it makes those values unreadable. */
    EMR_ENCRYPTION_KEY: secret,
    CORS_ORIGINS: z
      .string()
      .min(1, 'must list at least one allowed origin')
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),
    SENTRY_DSN: z.string().default(''),
    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(1000),
    /** Auth endpoints: 100 requests per 15 minutes per IP (PRD SEC-005). */
    AUTH_THROTTLE_TTL_MS: z.coerce.number().int().positive().default(900_000),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
    /** Public URL of the web app, used in password-reset links. */
    WEB_APP_URL: z.url().default('http://localhost:3000'),
    /** Outgoing email. Development uses Mailpit on localhost:1025 (DEC-011). */
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    SMTP_USER: z.string().default(''),
    SMTP_PASS: z.string().default(''),
    MAIL_FROM: z.string().min(3).default('MedCore HMS <no-reply@medcore.local>'),
    /** Local file storage root (development; S3-compatible storage is configured at deployment). */
    FILE_STORAGE_DIR: z.string().min(1).default('var/storage'),
    /**
     * Where uploaded file bytes live: "disk" (FILE_STORAGE_DIR, the default) or "database" (the
     * stored_objects table), for hosts whose disk is wiped on every deploy.
     */
    FILE_STORAGE_DRIVER: z.enum(['disk', 'database']).default('disk'),
    /** SMS delivery: "dev-inbox" (local only, DEC-011) or "twilio". */
    SMS_PROVIDER: z.enum(['dev-inbox', 'twilio']).default('dev-inbox'),
    TWILIO_ACCOUNT_SID: z.string().default(''),
    TWILIO_AUTH_TOKEN: z.string().default(''),
    TWILIO_FROM_NUMBER: z.string().default(''),
    /** Online payments (DEC-054): fake = development test checkout (default outside production); none = cash only. */
    PAYMENT_PROVIDER: z.enum(['fake', 'stripe', 'razorpay', 'none']).optional(),
    /** Stripe (PAYMENT_PROVIDER=stripe): secret API key and the endpoint's webhook signing secret. */
    STRIPE_SECRET_KEY: z.string().default(''),
    STRIPE_WEBHOOK_SECRET: z.string().default(''),
    /** Razorpay (PAYMENT_PROVIDER=razorpay): API key id and secret, and the webhook secret. */
    RAZORPAY_KEY_ID: z.string().default(''),
    RAZORPAY_KEY_SECRET: z.string().default(''),
    RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
    /** Signs FakeProvider test webhooks. Optional in development; a visible development value is used when empty. */
    FAKE_PAYMENT_WEBHOOK_SECRET: z
      .string()
      .refine((v) => v === '' || v.length >= 32, 'must be at least 32 characters when set')
      .default(''),
    /**
     * Timed background jobs (the nightly expiry run). "on" or "off"; when unset they are on except
     * when NODE_ENV is "test". Integration tests always force "off" (test/load-env.ts) and call the
     * job explicitly for their own hospitals.
     */
    SCHEDULED_JOBS: z.enum(['on', 'off']).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must be different from JWT_ACCESS_SECRET',
      });
    }
    if (env.NODE_ENV === 'production') {
      // DEC-011: local delivery adapters can never be selected in production.
      if (env.SMS_PROVIDER === 'dev-inbox') {
        ctx.addIssue({
          code: 'custom',
          path: ['SMS_PROVIDER'],
          message: 'dev-inbox is for local development only; use twilio in production',
        });
      }
      if (['localhost', '127.0.0.1', 'mailpit'].includes(env.SMTP_HOST)) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_HOST'],
          message: 'must be a real mail server in production (Mailpit is development only)',
        });
      }
    }
    // The test checkout must never run where real customers pay (DEC-054).
    const paymentMode = env.PAYMENT_PROVIDER ?? (env.NODE_ENV === 'production' ? 'none' : 'fake');
    if (env.NODE_ENV === 'production' && paymentMode === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message:
          'fake is for development and tests only; use none until a real provider is configured',
      });
    }
    const providerKeys = {
      stripe: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
      razorpay: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
    } as const;
    if (paymentMode === 'stripe' || paymentMode === 'razorpay') {
      for (const key of providerKeys[paymentMode]) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `is required when PAYMENT_PROVIDER=${paymentMode}`,
          });
      }
    }
    if (env.SMS_PROVIDER === 'twilio') {
      for (const key of [
        'TWILIO_ACCOUNT_SID',
        'TWILIO_AUTH_TOKEN',
        'TWILIO_FROM_NUMBER',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when SMS_PROVIDER=twilio',
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Whether timed jobs may be scheduled and run in this process (read from process.env at boot). */
export function scheduledJobsEnabled(env: { NODE_ENV?: string; SCHEDULED_JOBS?: string }): boolean {
  if (env.SCHEDULED_JOBS === 'on') return true;
  if (env.SCHEDULED_JOBS === 'off') return false;
  return env.NODE_ENV !== 'test';
}

/**
 * Validates environment variables at startup and refuses to boot on any problem.
 * Error messages name the variable and the rule, never the value.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
