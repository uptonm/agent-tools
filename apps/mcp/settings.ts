import { z } from "zod";

const settingsSchema = z.object({
  DATABASE_URL: z.url(),
  KEY_ENCRYPTION_KEY: z
    .base64()
    .transform((value) => Buffer.from(value, "base64"))
    .refine((key) => key.length === 32, "Must be 32 bytes, in base64."),
  OWNER_USER_ID: z.string().startsWith("user_"),
  CLERK_CLI_CLIENT_ID: z.string().min(1),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  /** The host name this app is live on. Vercel sets it, unless that's turned off in the project. */
  VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),
});

let cached: z.output<typeof settingsSchema> | undefined;

/**
 * The only file that reads the hosted app's environment. Read on first use, so
 * a build doesn't need secrets. Connector keys aren't here: they are in Neon.
 */
export function settings() {
  cached ??= settingsSchema.parse(process.env);
  return cached;
}

/** Which `serve` this app was built with. Filled in by the build, and undefined under `next dev`. */
export const serveCodeId = process.env.NEXT_PUBLIC_SERVE_CODE_ID;

/** Migrations need Neon's direct connection, not the pooled one. */
export function migrationUrl(): string {
  return z.url().parse(process.env.DATABASE_URL_UNPOOLED);
}
