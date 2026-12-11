import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unpinnedImages, unpinnedPackages, unpinnedUses } from "./pins.ts";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const OTHER_SHA = "0c5077e51419868618aeaa5fe8019c62421857d6";
const DIGEST = `sha256:${"ab".repeat(32)}`;

const uses = (text: string) => unpinnedUses("ci.yml", text).map((problem) => problem.message);
const images = (path: string, text: string) =>
  unpinnedImages(path, text).map((problem) => problem.message);

describe("actions and reusable workflows", () => {
  it("fails on an action pinned by tag", () => {
    const problems = unpinnedUses(
      "ci.yml",
      "jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v7\n",
    );
    expect(problems).toEqual([
      { path: "ci.yml", line: 4, message: expect.stringContaining("actions/checkout@v7") },
    ]);
  });

  it("passes an action pinned by commit with its version behind it", () => {
    expect(uses(`      - uses: actions/checkout@${SHA} # v7.0.1\n`)).toEqual([]);
    expect(uses(`        uses: "docker/build-push-action@${SHA}" # v7.4.0\n`)).toEqual([]);
  });

  it.each([
    ["a branch", "actions/checkout@main"],
    ["a short commit", "actions/checkout@3d3c42e"],
    ["no ref at all", "actions/checkout"],
    ["a reusable workflow by tag", "firsttris/workflows/.github/workflows/github-release.yml@v1"],
    ["a container image by tag", "docker://alpine:3.20"],
  ])("fails on %s", (_, reference) => {
    expect(uses(`    uses: ${reference} # v1\n`)).toHaveLength(1);
  });

  // Renovate leaves a bare commit alone: it cannot tell which tag or branch it follows
  it("fails on a commit without the tag or branch behind it", () => {
    expect(uses(`      - uses: actions/checkout@${SHA}\n`)).toEqual([
      expect.stringContaining("# v"),
    ]);
  });

  it("passes a workflow of this repository and a container image by digest", () => {
    expect(uses("    uses: ./.github/workflows/ci.yml\n")).toEqual([]);
    expect(uses(`      - uses: docker://alpine:3.20@${DIGEST}\n`)).toEqual([]);
  });

  it("reads no `uses` out of a comment or a script", () => {
    expect(uses("      # uses: actions/checkout@v7\n      - run: echo 'uses: a/b@v1'\n")).toEqual(
      [],
    );
  });

  // The Werkbank's workflows check out their own tools at the input werkbank-ref (default main):
  // pinned only when it names the commit of the call
  describe("the Werkbank's tools", () => {
    const call = (ref: string) =>
      `jobs:\n  board:\n    uses: Speicherstadt/werkbank/.github/workflows/board.yml@${SHA} # main\n` +
      `    with:\n${ref}    secrets: inherit\n  other:\n    runs-on: ubuntu-latest\n`;

    it("fails without werkbank-ref", () => {
      expect(uses(call(""))).toEqual([expect.stringContaining("werkbank-ref")]);
    });

    it("fails on werkbank-ref at another commit or a branch", () => {
      expect(uses(call(`      werkbank-ref: ${OTHER_SHA} # main\n`))).toHaveLength(1);
      expect(uses(call("      werkbank-ref: main\n"))).toHaveLength(1);
    });

    it("passes werkbank-ref at the commit of the call", () => {
      expect(uses(call(`      werkbank-ref: ${SHA} # main\n`))).toEqual([]);
    });

    it("takes no werkbank-ref from the next job", () => {
      const text = `${call("")}    with:\n      werkbank-ref: ${SHA}\n`;
      expect(uses(text)).toHaveLength(1);
    });
  });
});

// ci.yml installs the shared checks of firsttris/workflows straight from GitHub
describe("packages a workflow script takes from GitHub", () => {
  const packages = (text: string) =>
    unpinnedPackages("ci.yml", text).map((problem) => problem.message);

  it("fails on a tag, a branch and no ref", () => {
    expect(
      unpinnedPackages("ci.yml", 'a\n      - run: bun add "github:firsttris/workflows#v1"\n'),
    ).toEqual([
      {
        path: "ci.yml",
        line: 2,
        message: expect.stringContaining("github:firsttris/workflows#v1"),
      },
    ]);
    expect(packages("      - run: bun add github:firsttris/workflows#main\n")).toHaveLength(1);
    expect(packages("      - run: bunx github:firsttris/workflows checks\n")).toHaveLength(1);
  });

  it("passes a full commit", () => {
    expect(packages(`      - run: bun add "github:firsttris/workflows#${SHA}" # v1\n`)).toEqual([]);
  });
});

describe("images of the Dockerfile", () => {
  it("fails on a base image by tag", () => {
    expect(unpinnedImages("docker/Dockerfile", "FROM oven/bun:1.4.5 AS build\n")).toEqual([
      { path: "docker/Dockerfile", line: 1, message: expect.stringContaining("oven/bun:1.4.5") },
    ]);
  });

  it("passes a base image by digest", () => {
    expect(images("Dockerfile", `FROM oven/bun:1.4.5@${DIGEST} AS build\n`)).toEqual([]);
    expect(images("Dockerfile", `FROM --platform=linux/amd64 oven/bun@${DIGEST}\n`)).toEqual([]);
  });

  it("fails on a tag from a build argument, which a digest cannot follow", () => {
    const text = `ARG BUN_VERSION=1.4.5\nFROM oven/bun:${"$"}{BUN_VERSION} AS build\n`;
    expect(images("Dockerfile", text)).toHaveLength(1);
  });

  it("passes scratch and an earlier stage", () => {
    const text = `FROM oven/bun@${DIGEST} AS build\nFROM scratch AS web\nFROM build AS again\nCOPY --from=build /a /a\n`;
    expect(images("Dockerfile", text)).toEqual([]);
  });

  it("fails on an image a COPY or a mount takes files from", () => {
    expect(
      images("Dockerfile", "FROM scratch\nCOPY --from=caddy:2.11 /usr/bin/caddy /caddy\n"),
    ).toEqual([expect.stringContaining("caddy:2.11")]);
    expect(
      images(
        "Dockerfile",
        "FROM scratch\nRUN --mount=from=ghcr.io/astral-sh/uv:0.5,source=/uv,target=/uv uv\n",
      ),
    ).toHaveLength(1);
  });

  it("fails on a build frontend by tag", () => {
    expect(images("Dockerfile", "# syntax=docker/dockerfile:1\nFROM scratch\n")).toHaveLength(1);
    expect(
      images("Dockerfile", `# syntax=docker/dockerfile:1.29.0@${DIGEST}\nFROM scratch\n`),
    ).toEqual([]);
  });
});

describe("images of compose.yaml", () => {
  it("fails on an image by tag and passes one by digest", () => {
    expect(images("docker/compose.yaml", "services:\n  caddy:\n    image: caddy:2.11\n")).toEqual([
      expect.stringContaining("caddy:2.11"),
    ]);
    expect(images("compose.yaml", `    image: "caddy:2.11@${DIGEST}"\n`)).toEqual([]);
  });

  // The operator chooses the release in .env (docs/updates.md); a release is verified by its
  // provenance instead
  it("passes Kennwort's own image, whose version the operator sets", () => {
    const own = `    image: ghcr.io/speicherstadt/kennwort:${"$"}{KENNWORT_VERSION:-latest}\n`;
    expect(images("compose.yaml", own)).toEqual([]);
    expect(
      images(
        "compose.yaml",
        `    image: ghcr.io/other/kennwort:${"$"}{KENNWORT_VERSION:-latest}\n`,
      ),
    ).toHaveLength(1);
  });
});

describe("images of a Quadlet unit", () => {
  const unit = (image: string) => `[Container]\nContainerName=caddy\nImage=${image}\n`;

  it("fails on an image by tag and passes one by digest", () => {
    expect(images("kennwort-caddy.container", unit("docker.io/library/caddy:2.11"))).toEqual([
      expect.stringContaining("caddy:2.11"),
    ]);
    expect(
      images("kennwort-caddy.container", unit(`docker.io/library/caddy:2.11@${DIGEST}`)),
    ).toEqual([]);
  });

  // podman auto-update follows :latest there (docs/installation.md)
  it("passes Kennwort's own image", () => {
    expect(images("kennwort.container", unit("ghcr.io/speicherstadt/kennwort:latest"))).toEqual([]);
    expect(images("kennwort.container", unit("ghcr.io/speicherstadt/other:latest"))).toHaveLength(
      1,
    );
  });
});

describe("this repository", () => {
  const root = join(import.meta.dirname, "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const workflows = readdirSync(join(root, ".github/workflows")).map(
    (name) => `.github/workflows/${name}`,
  );

  it.each(workflows)("%s pins every action and workflow by commit", (path) => {
    expect(unpinnedUses(path, read(path))).toEqual([]);
    expect(unpinnedPackages(path, read(path))).toEqual([]);
  });

  it.each([
    "docker/Dockerfile",
    "docker/compose.yaml",
    "docker/quadlet/kennwort.container",
    "docker/quadlet/kennwort-caddy.container",
  ])("%s pins every image by digest", (path) => {
    expect(unpinnedImages(path, read(path))).toEqual([]);
  });

  it("runs the same Caddy with Compose and with Quadlet", () => {
    const caddy = (path: string) => /caddy:[\w.]+@sha256:[0-9a-f]{64}/.exec(read(path))?.[0];
    expect(caddy("docker/compose.yaml")).toBeDefined();
    expect(caddy("docker/quadlet/kennwort-caddy.container")).toBe(caddy("docker/compose.yaml"));
  });

  // An image a workflow script would start by tag is not seen by the checks above
  it("starts no image by name in a workflow script", () => {
    for (const path of workflows)
      expect(read(path)).not.toMatch(/docker run [^\n]*\s[\w./-]+:\d[\w.-]*\s/);
  });

  // Signing the provenance needs the OIDC token; only the job that publishes the image gets it
  it("gives the OIDC token for signing to the job merge of release.yml only", () => {
    const release = read(".github/workflows/release.yml");
    const jobs = release.slice(release.indexOf("\njobs:")).split(/\n(?= {2}[\w-]+:\n)/);
    const withToken = jobs
      .filter((job) => /^\s+id-token: write/m.test(job))
      .map((job) => /^ {2}([\w-]+):/.exec(job)?.[1]);
    expect(withToken).toEqual(["merge"]);
  });

  // Renovate's validator does not run in the agents' sandbox: at least the two rules this
  // repository relies on are held here
  describe("Renovate", () => {
    const renovate = read(".github/renovate.json5");

    it("never merges an update to a workflow by itself", () => {
      expect(renovate).toMatch(
        /matchFileNames: \["\.github\/workflows\/\*\*"\],\s+automerge: false,/,
      );
    });

    it("raises the commit of the shared checks ci.yml installs", () => {
      const pattern = /matchStrings: \['(github:firsttris[^']+)'\]/.exec(renovate)?.[1] ?? "";
      const lines = workflows.flatMap((path) => read(path).match(/github:firsttris.*/g) ?? []);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(new RegExp(`^${pattern}$`));
    });

    it("raises every werkbank-ref together with the commit of the call", () => {
      const pattern = /matchStrings: \["(werkbank-ref: [^"]+)"\]/.exec(renovate)?.[1] ?? "";
      const lines = workflows.flatMap((path) => read(path).match(/werkbank-ref: .*/g) ?? []);
      expect(lines).toHaveLength(5);
      for (const line of lines) expect(line).toMatch(new RegExp(`^${pattern}$`));
    });
  });

  // board.yml moves cards for pull requests from forks too; it runs the pinned Werkbank only, never
  // code of the pull request. No other workflow gets secrets on a pull request
  it("runs on pull_request_target in board.yml only", () => {
    const withTarget = workflows.filter((path) => /^\s+pull_request_target:/m.test(read(path)));
    expect(withTarget).toEqual([".github/workflows/board.yml"]);
  });
});
