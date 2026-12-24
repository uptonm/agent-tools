import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

const settingsSchema = z.object({
  DATABASE_URL: z.url(),
  KEY_ENCRYPTION_KEY: z
    .base64()
    .transform((value) => Buffer.from(value, "base64"))
    .refine((key) => key.length === 32, "Must be 32 bytes, in base64."),
  /** The name that everything of the owner's is saved and encrypted under. It never changes. */
  OWNER_USER_ID: z.string().startsWith("user_"),
  /** Who the owner is at Clerk's production instance. auth/clerk.ts says when it counts. */
  CLERK_OWNER_ID: z.string().trim().optional(),
  CLERK_CLI_CLIENT_ID: z.string().min(1),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  /** Clerk's own code reads it too. signInPage() below checks it. */
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: z.string().optional(),
  /** The host name this app is live on. Vercel sets it, unless that's turned off in the project. */
  VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),
});

let cached: z.output<typeof settingsSchema> | undefined;

/**
 * The only file that reads the hosted app's environment. Read on first use, so
 * a build doesn't need secrets. What users save isn't here: that's in Neon.
 */
export function settings() {
  cached ??= settingsSchema.parse(process.env);
  return cached;
}

/** The page where the owner signs in, if it's on a site of its own instead of Clerk's. */
export function signInPage(): URL | undefined {
  const page = settings().NEXT_PUBLIC_CLERK_SIGN_IN_URL;
  if (!page) return undefined;
  const address = URL.parse(page);
  if (address?.protocol === "https:") return address;
  throw new ToolError(
    "internal",
    "NEXT_PUBLIC_CLERK_SIGN_IN_URL isn't an address that starts with https://. Correct it in the Vercel project's settings, then deploy again.",
  );
}

/**
 * One value of a service's app, by the name that connect/saved.ts gives it. Not
 * in the schema above, so a wrong one can't take the other services down.
 */
export const appSetting = (name: string): string | undefined =>
  process.env[name]?.trim() || undefined;

/** Which `serve` this app was built with. Filled in by the build, and undefined under `next dev`. */
export const serveCodeId = process.env.NEXT_PUBLIC_SERVE_CODE_ID;

/** For check-clerk.ts. In the app, Clerk's own code reads these itself. */
export const clerkApi = () => ({
  address: process.env.CLERK_API_URL || "https://api.clerk.com",
  secretKey: process.env.CLERK_SECRET_KEY,
});

/** Migrations need Neon's direct connection, not the pooled one. */
export function migrationUrl(): string {
  return z.url().parse(process.env.DATABASE_URL_UNPOOLED);
}
