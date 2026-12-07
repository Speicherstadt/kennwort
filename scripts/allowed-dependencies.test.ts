import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type Allowlist,
  crateViolations,
  lockViolations,
  manifestCrates,
  overrideViolations,
  violations,
} from "./allowed-dependencies.ts";

const allowlist: Allowlist = {
  packages: {
    "solid-js": { reason: "UI", workspaces: ["packages/ui"] },
    "@noble/ciphers": { reason: "AEAD", workspaces: ["packages/crypto"] },
    tldts: { reason: "", workspaces: ["apps/extension"] },
  },
};

describe("violations", () => {
  it("lets a listed package through in a listed workspace", () => {
    expect(
      violations(allowlist, [{ dir: "packages/ui", dependencies: { "solid-js": "2.0.3" } }]),
    ).toEqual([]);
  });

  it("fails a package that is not on the list", () => {
    expect(
      violations(allowlist, [{ dir: "packages/ui", dependencies: { "left-pad": "1.3.0" } }]),
    ).toEqual(["packages/ui: left-pad is not in allowed-dependencies.json"]);
  });

  it("fails a listed package in a workspace not named for it", () => {
    expect(
      violations(allowlist, [{ dir: "apps/web", dependencies: { "solid-js": "2.0.3" } }]),
    ).toEqual(["apps/web: solid-js is allowed only in packages/ui"]);
  });

  it("fails an entry without a reason", () => {
    expect(
      violations(allowlist, [{ dir: "apps/extension", dependencies: { tldts: "7.5.5" } }]),
    ).toEqual(["apps/extension: tldts has no reason in allowed-dependencies.json"]);
  });

  it("takes nothing but @noble/* in packages/crypto, even when listed", () => {
    const listed: Allowlist = {
      packages: {
        ...allowlist.packages,
        zod: { reason: "schemas", workspaces: ["packages/crypto"] },
      },
    };
    expect(
      violations(listed, [{ dir: "packages/crypto", dependencies: { zod: "4.6.7" } }]),
    ).toEqual([
      "packages/crypto: zod is not @noble/*, the only packages allowed in packages/crypto",
    ]);
    expect(
      violations(listed, [{ dir: "packages/crypto", dependencies: { "@noble/ciphers": "2.4.0" } }]),
    ).toEqual([]);
  });

  it.each([
    "npm:left-pad@1.3.0",
    "^2.0.3",
    "github:solidjs/solid",
    "file:../solid",
    "https://x.test/a.tgz",
  ])("fails a listed name whose version %s is not an exact registry version", (version) => {
    expect(
      violations(allowlist, [{ dir: "packages/ui", dependencies: { "solid-js": version } }]),
    ).toEqual([`packages/ui: solid-js@${version} is not an exact registry version`]);
  });

  it("fails a non-noble package aliased as @noble/* in packages/crypto", () => {
    expect(
      violations(allowlist, [
        { dir: "packages/crypto", dependencies: { "@noble/ciphers": "npm:evil@1.0.0" } },
      ]),
    ).not.toEqual([]);
  });

  it("needs no entry for a workspace package", () => {
    expect(
      violations(allowlist, [{ dir: "apps/web", dependencies: { "@kennwort/ui": "workspace:*" } }]),
    ).toEqual([]);
  });

  it("lets a pinned @speicherstadt/* release tarball from Speicherstadt/bausteine through", () => {
    const withBaustein: Allowlist = {
      packages: {
        ...allowlist.packages,
        "@speicherstadt/auth-security": { reason: "shared auth", workspaces: ["apps/server"] },
      },
    };
    const url =
      "https://github.com/Speicherstadt/bausteine/releases/download/auth-security-v0.2.11/auth-security.tgz";
    expect(
      violations(withBaustein, [
        { dir: "apps/server", dependencies: { "@speicherstadt/auth-security": url } },
      ]),
    ).toEqual([]);
  });

  it.each([
    "https://github.com/evil/bausteine/releases/download/auth-security-v0.2.11/auth-security.tgz",
    "https://github.com/Speicherstadt/bausteine/releases/download/other-v0.2.11/other.tgz",
    "https://github.com/Speicherstadt/bausteine/releases/download/auth-security-latest/auth-security.tgz",
    "https://github.com/Speicherstadt/bausteine/releases/download/auth-security-v0.2.11/other.tgz",
    "file:../bausteine/packages/auth-security",
  ])("attack: refuses unpinned or mismatched @speicherstadt/* source %s", (version) => {
    const withBaustein: Allowlist = {
      packages: {
        ...allowlist.packages,
        "@speicherstadt/auth-security": { reason: "shared auth", workspaces: ["apps/server"] },
      },
    };
    expect(
      violations(withBaustein, [
        { dir: "apps/server", dependencies: { "@speicherstadt/auth-security": version } },
      ]),
    ).toEqual([
      `apps/server: @speicherstadt/auth-security@${version} is not an exact registry version`,
    ]);
  });

  it("attack: refuses a bausteine tarball URL under a non-@speicherstadt package name", () => {
    const url =
      "https://github.com/Speicherstadt/bausteine/releases/download/auth-security-v0.2.11/auth-security.tgz";
    expect(
      violations(allowlist, [{ dir: "packages/ui", dependencies: { "solid-js": url } }]),
    ).toEqual([`packages/ui: solid-js@${url} is not an exact registry version`]);
  });
});

describe("crateViolations", () => {
  const crates: Allowlist = {
    packages: {},
    crates: {
      tauri: { reason: "shell", workspaces: ["apps/mobile"] },
      bare: { reason: " ", workspaces: ["apps/mobile"] },
    },
  };
  const check = (dependencies: Record<string, unknown>, dir = "apps/mobile") =>
    crateViolations(crates, [{ dir, dependencies }]);

  it("lets a listed crate through, pinned exactly, as a string or a table", () => {
    expect(check({ tauri: "=3.0.0-alpha.6" })).toEqual([]);
    expect(check({ tauri: { version: "=3.0.0-alpha.6", features: [] } })).toEqual([]);
  });

  it("fails a crate that is not on the list or has no reason", () => {
    expect(check({ serde: "=1.0.0", bare: "=1.0.0" })).toEqual([
      "apps/mobile: crate serde is not in allowed-dependencies.json",
      "apps/mobile: crate bare has no reason in allowed-dependencies.json",
    ]);
  });

  it("fails a listed crate in a workspace not named for it", () => {
    expect(check({ tauri: "=3.0.0-alpha.6" }, "apps/cli")).toEqual([
      "apps/cli: crate tauri is allowed only in apps/mobile",
    ]);
  });

  it.each([
    ["3.0.0-alpha.6"],
    ["^3"],
    [{ git: "https://example.test/tauri", version: "=3.0.0" }],
    [{ path: "../tauri" }],
    [{ version: "=3.0.0", registry: "other" }],
    [{ version: "=3.0.0", package: "not-tauri" }],
  ])("fails a crate that is not pinned to crates.io: %j", (spec) => {
    expect(check({ tauri: spec })).toEqual([
      'apps/mobile: crate tauri is not pinned to an exact crates.io version ("=x.y.z")',
    ]);
  });
});

describe("manifestCrates", () => {
  it("reads [dependencies] and every [target.*.dependencies], not [build-dependencies]", () => {
    // Cargo.toml as Bun.TOML.parse reads it
    const manifest = {
      dependencies: { tauri: "=3.0.0" },
      "build-dependencies": { "tauri-build": "=3.0.0" },
      target: { 'cfg(target_os = "android")': { dependencies: { tauri: "3", jni: "=0.21.1" } } },
    };
    expect(manifestCrates(manifest)).toEqual([
      ["tauri", "=3.0.0"],
      ["tauri", "3"],
      ["jni", "=0.21.1"],
    ]);
  });
});

describe("overrideViolations", () => {
  it("passes exact versions and fails aliases, ranges and nested overrides", () => {
    expect(overrideViolations({ overrides: { a: "1.2.3" }, resolutions: { b: "4.5.6" } })).toEqual(
      [],
    );
    expect(
      overrideViolations({
        overrides: { a: "npm:x@1.0.0", c: { d: "1.0.0" } },
        resolutions: { b: "^1.0.0" },
      }),
    ).toEqual([
      'package.json: overrides a@"npm:x@1.0.0" is not an exact registry version',
      'package.json: overrides c@{"d":"1.0.0"} is not an exact registry version',
      'package.json: resolutions b@"^1.0.0" is not an exact registry version',
    ]);
  });
});

describe("bun run lint", () => {
  const root = join(import.meta.dirname, "..");
  const check = join(root, "scripts/check-dependencies.ts");
  const run = (cwd: string) => spawnSync("bun", [check], { cwd, encoding: "utf8" });

  it("passes on the repository as it is", () => {
    expect(run(root).status).toBe(0);
  });

  const lintIn = (manifest: object, rootManifest: object = { name: "kennwort" }) => {
    const repo = mkdtempSync(join(tmpdir(), "kennwort-deps-"));
    cpSync(join(root, "allowed-dependencies.json"), join(repo, "allowed-dependencies.json"));
    writeFileSync(join(repo, "package.json"), JSON.stringify(rootManifest));
    mkdirSync(join(repo, "apps/web"), { recursive: true });
    writeFileSync(
      join(repo, "apps/web/package.json"),
      JSON.stringify({ name: "@kennwort/web", ...manifest }),
    );
    return run(repo);
  };

  it.each(["dependencies", "optionalDependencies", "peerDependencies"])(
    "fails when a client workspace takes a package that is not on the list in %s",
    (field) => {
      const result = lintIn({ [field]: { "left-pad": "1.3.0" } });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("apps/web: left-pad is not in allowed-dependencies.json");
    },
  );

  it("fails an alias in dependencies even when peerDependencies names the same package exactly", () => {
    const result = lintIn({
      dependencies: { "solid-js": "npm:left-pad@1.3.0" },
      peerDependencies: { "solid-js": "2.0.3" },
    });
    expect(result.status).toBe(1);
  });

  it("fails a root override that swaps an allowed name for another package", () => {
    const result = lintIn(
      { dependencies: { "solid-js": "2.0.3" } },
      { name: "kennwort", overrides: { "solid-js": "npm:left-pad@1.3.0" } },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("overrides solid-js");
  });

  it("is part of the lint script", () => {
    const scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts;
    expect(scripts.lint).toContain("bun scripts/check-dependencies.ts");
  });
});

describe("lockViolations (K-802)", () => {
  const listed: Allowlist = {
    packages: {},
    lockedCrates: { reason: "tauri's tree", names: ["serde"] },
  };
  const CRATES_IO = "registry+https://github.com/rust-lang/crates.io-index";

  it("lets a listed crate from crates.io and the workspace's own crate through", () => {
    expect(
      lockViolations(listed, "apps/mobile", [
        { name: "serde", source: CRATES_IO },
        { name: "kennwort-mobile" },
      ]),
    ).toEqual([]);
  });

  it("fails an indirect crate that is not listed", () => {
    expect(lockViolations(listed, "apps/mobile", [{ name: "openssl", source: CRATES_IO }])).toEqual(
      [
        "apps/mobile: crate openssl in Cargo.lock is not in lockedCrates of allowed-dependencies.json",
      ],
    );
  });

  it("fails a listed name from another source", () => {
    expect(
      lockViolations(listed, "apps/mobile", [
        { name: "serde", source: "git+https://github.com/evil/serde#abc" },
      ]),
    ).toEqual(["apps/mobile: crate serde in Cargo.lock does not come from crates.io"]);
  });
});
