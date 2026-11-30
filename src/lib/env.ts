import "server-only";
import { z } from "zod";

const schema = z.object({
  // Cloudflare D1, reached over the Cloudflare HTTP API (token needs D1 edit permission).
  // Not named CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID: Wrangler reads those (from .env and from build
  // variables) and would deploy with this D1-only token, or to the D1 account instead of the Worker's.
  D1_ACCOUNT_ID: z.string().min(1, "D1_ACCOUNT_ID is required"),
  D1_API_TOKEN: z.string().min(1, "D1_API_TOKEN is required"),
  D1_DATABASE_ID: z.string().min(1, "D1_DATABASE_ID is required"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  SITE_URL: z.url().default("http://localhost:3233"),
  // Cloudflare R2 (S3 API). Images go to R2_BUCKET_NAME under media/, résumés under private/
  // in R2_PRIVATE_BUCKET_NAME (falls back to the media bucket; use a separate one if that bucket is public).
  R2_ACCOUNT_ID: z.string().min(1, "R2_ACCOUNT_ID is required"),
  R2_ACCESS_KEY_ID: z.string().min(1, "R2_ACCESS_KEY_ID is required"),
  R2_SECRET_ACCESS_KEY: z.string().min(1, "R2_SECRET_ACCESS_KEY is required"),
  R2_BUCKET_NAME: z.string().min(1, "R2_BUCKET_NAME is required"),
  R2_PRIVATE_BUCKET_NAME: z.string().optional(),
  R2_ENDPOINT: z.url().optional(),
  // Public bucket domain (custom domain or r2.dev). When unset, images are proxied through /media.
  R2_PUBLIC_URL: z.url().optional(),
  // Optional. With a key, team portraits are redrawn as pencil sketches by OpenAI's image model when saved;
  // without one (or if a call fails) the built-in pencil filter is used instead.
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_IMAGE_MODEL: z.string().min(1).default("gpt-image-1"),
  // Optional. "Fetch from links" screenshots a project's website (laptop and phone) with Microlink's free tier
  // (about 50 screenshots a day, no account). MICROLINK_API_KEY lifts that limit; or a Cloudflare API token with
  // the "Browser Run - Edit" permission uses Cloudflare instead (account defaults to D1_ACCOUNT_ID).
  MICROLINK_API_KEY: z.string().min(1).optional(),
  BROWSER_RUN_API_TOKEN: z.string().min(1).optional(),
  BROWSER_RUN_ACCOUNT_ID: z.string().min(1).optional(),
  // Optional SMTP. Without SMTP_HOST, sendMail() logs a warning and sends nothing.
  // Port 465 uses implicit TLS; other ports upgrade with STARTTLS.
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  SMTP_FROM: z.string().min(1).optional(),
  DEBUG_DB:z.enum(["0", "1"]).default("0"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated server environment. Parsed on first use so a missing value fails loudly, once. */
export function env(): Env {
  // Env files written before the rename still use the CLOUDFLARE_* names.
  if (!cached) {
    const legacy = { D1_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID, D1_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN };
    cached = schema.parse({ ...legacy, ...process.env });
  }
  return cached;
}
