/** `bun run lint`: fails on an action, workflow or GitHub package not pinned by commit and an image not pinned by digest */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob, YAML } from "bun";
import {
  type PinProblem,
  unpinnedImages,
  unpinnedPackages,
  unpinnedParsed,
  unpinnedUses,
} from "./pins.ts";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");
const scan = (pattern: string) => [...new Glob(pattern).scanSync({ cwd: root, dot: true })].sort();

// The file as a YAML parser reads it: what the line reader of pins.ts does not see still counts
const parsed = (path: string): PinProblem[] => {
  try {
    return unpinnedParsed(path, read(path), YAML.parse(read(path)));
  } catch (error) {
    return [{ path, line: 1, message: `not readable as YAML: ${String(error)}` }];
  }
};

const problems = [
  ...[".github/workflows/*.{yml,yaml}", ".github/actions/**/action.{yml,yaml}"]
    .flatMap(scan)
    .flatMap((path) => [
      ...unpinnedUses(path, read(path)),
      ...unpinnedPackages(path, read(path)),
      ...parsed(path),
    ]),
  // The runner takes a folder with a Dockerfile and no action.yml as a container action
  // (actions/runner, ActionManager.cs); with an action.yml, pins.ts fails on `image: Dockerfile`
  ...scan(".github/actions/**/{Dockerfile,dockerfile}").map((path) => ({
    path,
    line: 1,
    message: "name the image of a container action in its action.yml (docker://name:tag@sha256:…)",
  })),
  ...["docker/Dockerfile", "docker/compose.yaml", "docker/quadlet/*.container"]
    .flatMap(scan)
    .flatMap((path) => [
      ...unpinnedImages(path, read(path)),
      ...(path.endsWith(".yaml") ? parsed(path) : []),
    ]),
];
for (const { path, line, message } of problems) console.error(`${path}:${line}  ${message}`);
process.exit(problems.length > 0 ? 1 : 0);
