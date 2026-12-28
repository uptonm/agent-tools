import { ToolError } from "@agent-tools/internal";
import { parsePublishableKey } from "@clerk/shared/keys";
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
  /** Unused by the CLI since v30. Only kept so that nobody gets in as an agent with it. */
  CLERK_CLI_CLIENT_ID: z.string().optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  /** Clerk's own code reads it too. signInPage() below checks it. */
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: z.string().optional(),
  /** The host name this app is live on. Vercel sets it, unless that's turned off in the project. */
  VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),
  VERCEL_PROJECT_ID: z.string().optional(),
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
 * One value of a service's app, by the name that connect/saved.ts gives it, or
 * of the pair in notify/keys.ts. Not in the schema above, so a wrong one can't
 * take everything else down.
 */
export const appSetting = (name: string): string | undefined =>
  process.env[name]?.trim() || undefined;

/** Which `serve` this app was built with. Filled in by the build, and undefined under `next dev`. */
export const serveCodeId = process.env.NEXT_PUBLIC_SERVE_CODE_ID;

/**
 * TEMPORARY, until the app has moved to Clerk's production instance.
 * CLERK_SECRET_KEY already has that instance's key, and Vercel can't rename a
 * secret or show it again. So the development instance's key has a name of its
 * own, and the publishable key, which is no secret, says which one counts.
 *
 * After the move, only CLERK_SECRET_KEY is left, which Clerk's own code reads by
 * itself. Then giveClerkItsKey and auth/secret-key.ts can go.
 */
export function clerkApi() {
  const key = parsePublishableKey(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  );
  const secretKeyName =
    key?.instanceType === "production"
      ? "CLERK_SECRET_KEY"
      : "CLERK_DEVELOPMENT_SECRET_KEY";
  return {
    address: process.env.CLERK_API_URL || "https://api.clerk.com",
    secretKeyName,
    // Without what may be pasted along with it. A line break would keep it from being sent.
    secretKey: process.env[secretKeyName]?.trim(),
  };
}

/** Never the other one instead. Without its key, Clerk's code lets nobody in. */
export function giveClerkItsKey(): void {
  process.env.CLERK_SECRET_KEY = clerkApi().secretKey ?? "";
}

/** Migrations need Neon's direct connection, not the pooled one. */
export function migrationUrl(): string {
  return z.url().parse(process.env.DATABASE_URL_UNPOOLED);
}

/** No site key leaves the server for the connector. */
export function isSeparateClerkKey(candidate: string) {
  return (
    candidate !== process.env.CLERK_SECRET_KEY?.trim() &&
    candidate !== process.env.CLERK_DEVELOPMENT_SECRET_KEY?.trim()
  );
}
