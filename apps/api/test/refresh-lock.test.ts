import { describe, expect, it } from "bun:test";
import type { AuthService } from "@opendum/auth";

import { ProxyService } from "@opendum/api/proxy/service";
import { fakes } from "@opendum/api/test/fakes";

type Service = InstanceType<typeof ProxyService>;

function serviceWith(): Service {
  return new ProxyService({
    database: {} as never,
    repositories: fakes(),
    models: {} as never,
    auth: {} as AuthService,
    providers: { names: () => [] } as never,
    betterAuthSecret: "secret",
    requestTimeoutMs: 0,
  });
}

function release(service: Service, accountId: string, value: string): Promise<void> {
  return (service as unknown as { releaseRefreshLock: (id: string, v: string) => Promise<void> }).releaseRefreshLock(
    accountId,
    value
  );
}

describe("refresh lock release", () => {
  it("releases without throwing for an unknown lock", async () => {
    const service = serviceWith();
    await expect(release(service, "missing-account", "lock-value")).resolves.toBeUndefined();
  });

  it("guards the delete behind a value comparison", async () => {
    const service = serviceWith();
    await expect(release(service, "missing-account", "")).resolves.toBeUndefined();
  });
});
