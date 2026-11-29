import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";
import { Effect } from "effect";
import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { createAuth } from "@opendum/api/web/auth";
import { fullSchema, type Database } from "@opendum/database/client";
import { oauthClient } from "@opendum/database/schema/oauth";

const ISSUER = "http://localhost:4001";
const API = `${ISSUER}/api/auth`;
const WEB = "http://localhost:3000";
const CLIENT_ID = "https://opencode.ai/oauth/opencode/client.json";
const REDIRECT_URI = "http://127.0.0.1:36689/callback";
const RESOURCE = `${ISSUER}/mcp`;

const metadata = {
  client_id: CLIENT_ID,
  client_name: "opencode",
  client_uri: "https://opencode.ai",
  application_type: "native",
  redirect_uris: ["http://127.0.0.1/callback", REDIRECT_URI],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};

await mock.module("@better-auth/cimd/node", () => ({
  fetchClientMetadataResource: async () =>
    new Response(JSON.stringify(metadata), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    }),
}));

await mock.module("@opendum/api/web/services/points", () => ({
  ensureBalance: () => Effect.succeed(null),
}));

process.env.NODE_ENV = "development";
process.env.BETTER_AUTH_SECRET ??= "cimd-refresh-secret-0123456789abcdef";
process.env.BETTER_AUTH_URL = API;
process.env.WEB = WEB;
process.env.MAINTAINERS ??= "[]";
process.env.GITHUB_CLIENT_ID ??= "github-test-id";
process.env.GITHUB_CLIENT_SECRET ??= "github-test-secret";
process.env.GOOGLE_CLIENT_ID ??= "google-test-id";
process.env.GOOGLE_CLIENT_SECRET ??= "google-test-secret";

let client: PGlite;
let auth: ReturnType<typeof createAuth>;
let testDb: Database;

describe("CIMD client refresh", () => {
  beforeAll(async () => {
    client = new PGlite();
    await applyMigrations(client);
    testDb = drizzle(client, { schema: fullSchema }) as unknown as Database;
    await testDb.insert(oauthClient).values({
      clientId: CLIENT_ID,
      clientDiscoveryId: "cimd",
      name: "opencode",
      applicationType: "native",
      redirectUris: ["http://127.0.0.1/callback", REDIRECT_URI],
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      tokenEndpointAuthMethod: "none",
      dpopBoundAccessTokens: true,
      updatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    });
    auth = createAuth(testDb, { baseURL: API });
  });

  afterAll(async () => {
    await client?.close();
  });

  it("refreshes a stored CIMD client without a NOT NULL violation", async () => {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      code_challenge: challenge,
      code_challenge_method: "S256",
      redirect_uri: REDIRECT_URI,
      state: "cimd-refresh",
      scope: "opendum:mcp offline_access",
      resource: RESOURCE,
    });
    const response = await auth.handler(
      new Request(`${API}/oauth2/authorize?${query.toString()}`, {
        headers: { accept: "application/json" },
      })
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { redirect: boolean; url: string };
    expect(body.redirect).toBe(true);
    expect(new URL(body.url).pathname).toBe("/oauth-bridge");

    const [stored] = await testDb
      .select()
      .from(oauthClient)
      .where(eq(oauthClient.clientId, CLIENT_ID));
    expect(stored.dpopBoundAccessTokens).toBeNull();
  });
});

async function applyMigrations(database: PGlite): Promise<void> {
  const dir = join(import.meta.dir, "../../../packages/database/drizzle");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const file of files) {
    const content = await readFile(join(dir, file), "utf8");
    for (const statement of content.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();
      if (!trimmed || trimmed.startsWith("CREATE EXTENSION")) continue;
      await database.exec(trimmed);
    }
  }
}
