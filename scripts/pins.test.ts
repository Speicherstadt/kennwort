import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { unpinnedImages, unpinnedPackages, unpinnedParsed, unpinnedUses } from "./pins.ts";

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

  // GitHub reads each of these like a plain `uses:` (checked with @actions/workflow-parser 0.3.62).
  // The lint reads `uses: value` on one line, as Renovate does (github-actions, parse.ts): every
  // other spelling fails instead of passing unread
  it.each([
    ["a quoted key", '      - "uses": actions/checkout@v7'],
    ["a single-quoted key", "      - 'uses': actions/checkout@v7"],
    ["an escape in a quoted key", '      - "u\\x73es": actions/checkout@v7'],
    ["a space before the colon", "      - uses : actions/checkout@v7"],
    ["an anchor before the key", "      - &step uses: actions/checkout@v7"],
    ["an explicit key", "      - ? uses\n        : actions/checkout@v7"],
    ["a flow mapping", "      - { uses: actions/checkout@v7 }"],
    ["a flow sequence", "    steps: [{ uses: actions/checkout@v7 }]"],
    ["a quoted key in a flow mapping", '      - {"uses": actions/checkout@v7}'],
    ["the value on the next line", "      - uses:\n          actions/checkout@v7"],
    ["an anchor before the value", "      - uses: &checkout actions/checkout@v7"],
    ["a tag before the value", "      - uses: !!str actions/checkout@v7"],
    ["a quoted key of a job", '    "uses": octo/repo/.github/workflows/x.yml@main'],
    ["a line separator in the comment", "      - uses: actions/checkout@v7 # v7\u2028"],
  ])("fails on an action by tag under %s", (_, text) => {
    expect(uses(`${text}\n`)).toHaveLength(1);
  });

  it("reads a file with Windows line ends", () => {
    expect(uses(`      - uses: actions/checkout@${SHA} # v7.0.1\r\n`)).toEqual([]);
    expect(uses("      - uses: actions/checkout@v7 # v7\r\n")).toHaveLength(1);
  });

  // check-pins.ts reads .github/workflows and .github/actions: an action elsewhere would go unread
  it("fails on a local action outside .github", () => {
    expect(uses("      - uses: ./tools/action\n")).toHaveLength(1);
    expect(uses("      - uses: ./.github/actions/../../tools/action\n")).toHaveLength(1);
    expect(uses("      - uses: ./.github/actions/setup\n")).toEqual([]);
  });

  // GitHub takes any folder with an action.yml as an action; check-pins.ts reads the workflow files
  // of .github/workflows itself and nothing below it
  it("fails on a local action in a folder of .github/workflows", () => {
    expect(uses("      - uses: ./.github/workflows/setup\n")).toHaveLength(1);
    expect(uses("      - uses: ./.github/workflows/setup/action.yml\n")).toHaveLength(1);
    expect(uses("    uses: ./.github/workflows/ci.yaml\n")).toEqual([]);
  });

  // A container action of this repository (action.yml, runs.image); Renovate reads docker:// there
  // and leaves a Dockerfile alone (github-actions, readme "Docker container actions")
  it("fails on the image of a container action by tag or from a Dockerfile", () => {
    const action = (image: string) =>
      unpinnedUses(
        ".github/actions/scan/action.yml",
        `runs:\n  using: docker\n  image: ${image}\n`,
      );
    expect(action("docker://alpine:3.20")).toHaveLength(1);
    expect(action("Dockerfile")).toHaveLength(1);
    expect(action(`docker://alpine:3.20@${DIGEST}`)).toEqual([]);
    const composite = `runs:\n  using: composite\n  steps:\n    - uses: ./.github/actions/x\n      with:\n        image: alpine\n`;
    expect(unpinnedUses(".github/actions/scan/action.yml", composite)).toEqual([]);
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

    // The text of another input (issues-schliessen.yml has `tag`) or of a secret
    it("fails when a line that only looks like werkbank-ref carries the commit", () => {
      const decoy = `      tag: |\n        werkbank-ref: ${SHA}\n`;
      expect(uses(call(`${decoy}      werkbank-ref: main\n`))).toHaveLength(1);
      expect(uses(call(`${decoy}      "werkbank-ref": main\n`))).toHaveLength(1);
      const before =
        `jobs:\n  board:\n    with:\n      werkbank-ref: main\n` +
        `    uses: Speicherstadt/werkbank/.github/workflows/board.yml@${SHA} # main\n` +
        `    secrets:\n      PROJECT_TOKEN: |\n        werkbank-ref: ${SHA}\n`;
      expect(uses(before)).toHaveLength(1);
    });
  });

  // docker/setup-buildx-action pulls and starts BuildKit as a privileged container (docker/buildx,
  // driver/docker-container/driver.go), without `image=` from the moving tag
  // moby/buildkit:buildx-stable-1 (setup-buildx-action v4.4.1, src/main.ts, resolveBuildKitImage)
  describe("the BuildKit image of docker/setup-buildx-action", () => {
    const step = (rest: string) =>
      `      - uses: docker/setup-buildx-action@${SHA} # v4.4.1\n${rest}` +
      "      - run: docker buildx imagetools inspect kennwort\n";

    it("fails without an image, which would be the moving tag", () => {
      expect(uses(step(""))).toEqual([expect.stringContaining("BuildKit")]);
    });

    it("fails on an image by tag", () => {
      const opts = "        with:\n          driver-opts: image=moby/buildkit:v0.35.2\n";
      expect(uses(step(opts))).toHaveLength(1);
    });

    it("passes an image by digest", () => {
      const opts = `        with:\n          driver-opts: image=moby/buildkit:buildx-stable-1@${DIGEST}\n`;
      expect(uses(step(opts))).toEqual([]);
    });

    it("takes no image from the next step", () => {
      const next = `        env:\n          NOTE: |\n            image=moby/buildkit:buildx-stable-1@${DIGEST}\n`;
      expect(uses(`${step("")}${next}`)).toHaveLength(1);
    });

    // buildx reads each driver-opt as comma-separated k=v and the last `image` wins
    // (docker/buildx, builder/builder.go, csvToMap)
    it("fails on an image by tag with a digest only at the end of the line", () => {
      const opts = `        with:\n          driver-opts: image=evil/buildkit:latest,env.NOTE=@${DIGEST}\n`;
      expect(uses(step(opts))).toHaveLength(1);
    });

    it("fails on an image by tag behind another option of the same line", () => {
      const opts =
        `        with:\n          driver-opts: |\n            image=moby/buildkit:buildx-stable-1@${DIGEST}\n` +
        "            network=host,image=evil/buildkit:latest\n";
      expect(uses(step(opts))).toHaveLength(1);
    });

    // Each node of `append` starts a BuildKit of its own, from the moving tag unless its
    // driver-opts name an image (setup-buildx-action v4.4.1, src/main.ts)
    it("fails on appended nodes, whose images it does not read", () => {
      const opts =
        `        with:\n          driver-opts: image=moby/buildkit:buildx-stable-1@${DIGEST}\n` +
        "          append: |\n            - name: second\n";
      expect(uses(step(opts))).toHaveLength(1);
    });
  });
});

// A job container and its services are images the runner pulls (jobs.<id>.container, .services)
describe("images of a job", () => {
  const job = (lines: string) =>
    `jobs:\n  a:\n    runs-on: ubuntu-latest\n${lines}    steps:\n      - run: true\n`;

  it("fails on a job container by tag", () => {
    expect(uses(job("    container: node:20\n"))).toEqual([expect.stringContaining("node:20")]);
    expect(uses(job("    container:\n      image: node:20\n"))).toEqual([
      expect.stringContaining("node:20"),
    ]);
  });

  it("fails on a service by tag", () => {
    expect(uses(job("    services:\n      db:\n        image: postgres:16\n"))).toEqual([
      expect.stringContaining("postgres:16"),
    ]);
  });

  it("passes both by digest", () => {
    expect(uses(job(`    container: node:20@${DIGEST}\n`))).toEqual([]);
    const both =
      `    container:\n      image: "node:20@${DIGEST}"\n` +
      `    services:\n      db:\n        image: postgres:16@${DIGEST}\n`;
    expect(uses(job(both))).toEqual([]);
  });

  // Read by GitHub like the plain spelling (@actions/workflow-parser 0.3.62)
  it.each([
    ["a quoted key", '    "container": node:20\n'],
    ["a flow mapping", "    container: { image: node:20 }\n"],
    ["a quoted key of the image", '    container:\n      "image": node:20\n'],
    ["a quoted name of the service", '    services:\n      "db":\n        image: postgres:16\n'],
    ["a service as a flow mapping", "    services:\n      db: { image: postgres:16 }\n"],
    ["an alias for the container", "    container: *node\n"],
    ["an alias for the services", "    services: *services\n"],
    ["an alias for a service", "    services:\n      db: *db\n"],
  ])("fails on an image by tag under %s", (_, lines) => {
    expect(uses(job(lines))).toHaveLength(1);
  });

  it("reads no image out of an output, an input or a job of that name", () => {
    const text =
      `jobs:\n  image:\n    outputs:\n      image: ${"$"}{{ steps.a.outputs.image }}\n` +
      "    steps:\n      - uses: ./.github/actions/x\n        with:\n          image: alpine\n";
    expect(uses(text)).toEqual([]);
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

  // Parser directives are not case-sensitive (docs.docker.com/reference/dockerfile, "Parser
  // directives"; moby/buildkit, frontend/dockerfile/parser/directives.go)
  it("fails on a build frontend by tag whatever the case of the directive", () => {
    expect(images("Dockerfile", "# SYNTAX=docker/dockerfile:1\nFROM scratch\n")).toHaveLength(1);
  });

  it("fails on an image a COPY on a continued line takes files from", () => {
    const text = "FROM scratch\nCOPY \\\n  --from=caddy:2.11 /usr/bin/caddy /caddy\n";
    expect(images("Dockerfile", text)).toEqual([expect.stringContaining("caddy:2.11")]);
  });

  it("passes a stage by its index and fails on Kennwort's own image as a base", () => {
    const text = `FROM oven/bun@${DIGEST}\nFROM scratch\nCOPY --from=0 /a /a\n`;
    expect(images("Dockerfile", text)).toEqual([]);
    expect(images("Dockerfile", "FROM ghcr.io/speicherstadt/kennwort:0.1.3\n")).toHaveLength(1);
  });
});

describe("images of compose.yaml", () => {
  it("fails on an image by tag and passes one by digest", () => {
    expect(images("docker/compose.yaml", "services:\n  caddy:\n    image: caddy:2.11\n")).toEqual([
      expect.stringContaining("caddy:2.11"),
    ]);
    expect(images("compose.yaml", `    image: "caddy:2.11@${DIGEST}"\n`)).toEqual([]);
  });

  // The operator chooses the release in .env, a fixed one without (docs/updates.md, #187); a
  // release is verified by its provenance instead
  it("passes Kennwort's own image, whose version the operator sets", () => {
    const own = (version: string) =>
      `    image: ghcr.io/speicherstadt/kennwort:${"$"}{KENNWORT_VERSION:-${version}}\n`;
    expect(images("compose.yaml", own("0.1.3"))).toEqual([]);
    expect(images("compose.yaml", own("0.2.0-rc.1"))).toEqual([]);
    expect(images("compose.yaml", own("latest"))).toHaveLength(1);
    expect(
      images("compose.yaml", `    image: ghcr.io/other/kennwort:${"$"}{KENNWORT_VERSION:-0.1.3}\n`),
    ).toHaveLength(1);
  });
});

describe("images of compose.yaml in a spelling Compose reads like `image: value`", () => {
  it.each([
    ["a quoted key", 'services:\n  caddy:\n    "image": caddy:2.11\n'],
    ["a space before the colon", "services:\n  caddy:\n    image : caddy:2.11\n"],
    ["a flow mapping", "services:\n  caddy: { image: caddy:2.11 }\n"],
    ["the value on the next line", "services:\n  caddy:\n    image:\n      caddy:2.11\n"],
  ])("fails on an image by tag under %s", (_, text) => {
    expect(images("compose.yaml", text)).toHaveLength(1);
  });
});

describe("images of a Quadlet unit", () => {
  const unit = (image: string) => `[Container]\nContainerName=caddy\nImage=${image}\n`;

  // Whitespace around the equals sign belongs to neither key nor value (containers/podman,
  // pkg/systemd/parser/unitfile.go, parseKeyValuePair)
  it("fails on an image by tag with spaces around the equals sign", () => {
    const text = "[Container]\nImage = docker.io/library/caddy:2.11\n";
    expect(images("kennwort-caddy.container", text)).toHaveLength(1);
  });

  it("fails on an image by tag and passes one by digest", () => {
    expect(images("kennwort-caddy.container", unit("docker.io/library/caddy:2.11"))).toEqual([
      expect.stringContaining("caddy:2.11"),
    ]);
    expect(
      images("kennwort-caddy.container", unit(`docker.io/library/caddy:2.11@${DIGEST}`)),
    ).toEqual([]);
  });

  // A fixed release there, raised by the operator (docs/updates.md, #187)
  it("passes Kennwort's own image at a fixed release", () => {
    expect(images("kennwort.container", unit("ghcr.io/speicherstadt/kennwort:0.1.3"))).toEqual([]);
    expect(
      images("kennwort.container", unit("ghcr.io/speicherstadt/kennwort:latest")),
    ).toHaveLength(1);
    expect(images("kennwort.container", unit("ghcr.io/speicherstadt/other:0.1.3"))).toHaveLength(1);
  });
});

// A line reader cannot know every spelling YAML has for a key, so check-pins.ts also reads each file
// with Bun's YAML parser. Here the parsed file is written out, as that parser returns it
describe("what a YAML parser reads and the lines do not show", () => {
  const messages = (path: string, text: string, parsed: unknown) =>
    unpinnedParsed(path, text, parsed).map((problem) => problem.message);
  const steps = (...list: object[]) => ({
    jobs: { a: { "runs-on": "ubuntu-latest", steps: list } },
  });

  // GitHub reads all three as `uses: actions/checkout@v7` (@actions/workflow-parser 0.3.62)
  it.each([
    ["a block scalar as the key", "      - ? >-\n          uses\n        : actions/checkout@v7\n"],
    ["an explicit key in a flow mapping", "      - { ? uses : actions/checkout@v7 }\n"],
    ["the colon on the next line", '    steps: [{"uses"\n: "actions/checkout@v7"}]\n'],
  ])("fails on a uses no line names: %s", (_, text) => {
    expect(uses(text)).toEqual([]);
    expect(messages("ci.yml", text, steps({ uses: "actions/checkout@v7" }))).toEqual([
      expect.stringContaining("actions/checkout@v7"),
    ]);
  });

  it("passes a uses the lines name", () => {
    const text = `      - uses: actions/checkout@${SHA} # v7.0.1\n`;
    expect(messages("ci.yml", text, steps({ uses: `actions/checkout@${SHA}` }))).toEqual([]);
  });

  it("fails on the image of a job container or a service by tag", () => {
    const job = (container: unknown, db: string) => ({
      jobs: { a: { container, services: { db: { image: db } }, steps: [] } },
    });
    expect(messages("ci.yml", "", job({ image: "node:20" }, "postgres:16"))).toEqual([
      expect.stringContaining("node:20"),
      expect.stringContaining("postgres:16"),
    ]);
    expect(messages("ci.yml", "", job("node:20", `postgres:16@${DIGEST}`))).toHaveLength(1);
    expect(messages("ci.yml", "", job(`node:20@${DIGEST}`, `postgres:16@${DIGEST}`))).toEqual([]);
  });

  it("fails on a werkbank-ref that is not the commit of the call", () => {
    const reference = `Speicherstadt/werkbank/.github/workflows/board.yml@${SHA}`;
    const text = `    uses: ${reference} # main\n`;
    const call = (ref: string | undefined) => ({
      jobs: {
        board: { uses: reference, with: { tag: `werkbank-ref: ${SHA}`, "werkbank-ref": ref } },
      },
    });
    expect(messages("board.yml", text, call("main"))).toHaveLength(1);
    expect(messages("board.yml", text, call(undefined))).toHaveLength(1);
    expect(messages("board.yml", text, call(SHA))).toEqual([]);
  });

  it("fails on a BuildKit image of docker/setup-buildx-action that is not pinned by digest", () => {
    const reference = `docker/setup-buildx-action@${SHA}`;
    const text = `      - uses: ${reference} # v4.4.1\n`;
    const step = (opts: string | undefined) =>
      steps({ uses: reference, with: { "driver-opts": opts, install: `image=x@${DIGEST}` } });
    expect(messages("ci.yml", text, step(undefined))).toHaveLength(1);
    expect(messages("ci.yml", text, step("network=host\nimage=moby/buildkit:master"))).toHaveLength(
      1,
    );
    expect(messages("ci.yml", text, step(`image=moby/buildkit:buildx-stable-1@${DIGEST}`))).toEqual(
      [],
    );
  });

  it("fails on a BuildKit image by tag that buildx reads behind a comma or from a later line", () => {
    const reference = `docker/setup-buildx-action@${SHA}`;
    const text = `      - uses: ${reference} # v4.4.1\n`;
    const pinned = `image=moby/buildkit:buildx-stable-1@${DIGEST}`;
    const step = (opts: string, append?: string) =>
      steps({ uses: reference, with: { "driver-opts": opts, append } });
    expect(
      messages("ci.yml", text, step(`image=evil/buildkit:latest,env.NOTE=@${DIGEST}`)),
    ).toHaveLength(1);
    expect(
      messages("ci.yml", text, step(`${pinned}\nnetwork=host,image=evil/buildkit:latest`)),
    ).toHaveLength(1);
    expect(messages("ci.yml", text, step(pinned, "- name: second\n"))).toHaveLength(1);
    expect(messages("ci.yml", text, step(`network=host\n${pinned}`))).toEqual([]);
  });

  // A composite action has its steps under runs, not under a job
  it("fails on docker/setup-buildx-action without an image in a composite action", () => {
    const reference = `docker/setup-buildx-action@${SHA}`;
    const config = `image=moby/buildkit:buildx-stable-1@${DIGEST}`;
    const text =
      `runs:\n  using: composite\n  steps:\n    - uses: ${reference} # v4.4.1\n` +
      `      with:\n        buildkitd-config-inline: |\n          ${config}\n`;
    const action = (opts: object) => ({
      runs: { using: "composite", steps: [{ uses: reference, with: opts }] },
    });
    const path = ".github/actions/build/action.yml";
    expect(uses(text)).toEqual([]);
    expect(messages(path, text, action({ "buildkitd-config-inline": config }))).toHaveLength(1);
    expect(messages(path, text, action({ "driver-opts": config }))).toEqual([]);
  });

  it("fails on an image of a Compose file and of a container action by tag", () => {
    const compose = (image: string) => ({ services: { caddy: { image } } });
    expect(messages("docker/compose.yaml", "", compose("caddy:2.11"))).toHaveLength(1);
    expect(messages("docker/compose.yaml", "", compose(`caddy:2.11@${DIGEST}`))).toEqual([]);
    const own = `ghcr.io/speicherstadt/kennwort:${"$"}{KENNWORT_VERSION:-0.1.3}`;
    expect(messages("docker/compose.yaml", "", compose(own))).toEqual([]);
    const action = (image: string) => ({ runs: { using: "docker", image } });
    const path = ".github/actions/scan/action.yml";
    expect(messages(path, "", action("docker://alpine:3.20"))).toHaveLength(1);
    expect(messages(path, "", action("Dockerfile"))).toHaveLength(1);
    expect(messages(path, "", action(`docker://alpine:3.20@${DIGEST}`))).toEqual([]);
  });
});

describe("bun scripts/check-pins.ts", () => {
  const check = join(import.meta.dirname, "check-pins.ts");
  const workflow = (action: string) =>
    `on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${action}\n`;
  const run = (files: Record<string, string>) => {
    const repo = mkdtempSync(join(tmpdir(), "kennwort-pins-"));
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    }
    return spawnSync("bun", [check], { cwd: repo, encoding: "utf8" });
  };

  it("passes a workflow with a local composite action, both pinned", () => {
    const result = run({
      ".github/workflows/ci.yml": workflow("./.github/actions/setup"),
      ".github/actions/setup/action.yml": `runs:\n  using: composite\n  steps:\n    - uses: actions/checkout@${SHA} # v7.0.1\n`,
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  // The runner takes a folder with a Dockerfile and no action.yml as a container action
  // (actions/runner, ActionManager.cs): no file this lint reads would name its base image
  it("fails on a local action that is only a Dockerfile", () => {
    const result = run({
      ".github/workflows/ci.yml": workflow("./.github/actions/scan"),
      ".github/actions/scan/Dockerfile": "FROM alpine:3.20\n",
    });
    expect(result.stderr).toContain(".github/actions/scan/Dockerfile");
    expect(result.status).toBe(1);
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

    it("raises the BuildKit image of every docker/setup-buildx-action", () => {
      const pattern = /matchStrings: \["(image=[^"]+)"\]/.exec(renovate)?.[1] ?? "";
      const lines = workflows.flatMap((path) => read(path).match(/image=moby.*/g) ?? []);
      expect(lines).toHaveLength(3);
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
