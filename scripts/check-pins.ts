/** `bun run lint`: fails on an action, workflow or GitHub package not pinned by commit and an image not pinned by digest */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { unpinnedImages, unpinnedPackages, unpinnedUses } from "./pins.ts";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");
const scan = (pattern: string) => [...new Glob(pattern).scanSync({ cwd: root, dot: true })].sort();

const problems = [
  ...[".github/workflows/*.{yml,yaml}", ".github/actions/**/action.{yml,yaml}"]
    .flatMap(scan)
    .flatMap((path) => [...unpinnedUses(path, read(path)), ...unpinnedPackages(path, read(path))]),
  ...["docker/Dockerfile", "docker/compose.yaml", "docker/quadlet/*.container"]
    .flatMap(scan)
    .flatMap((path) => unpinnedImages(path, read(path))),
];
for (const { path, line, message } of problems) console.error(`${path}:${line}  ${message}`);
process.exit(problems.length > 0 ? 1 : 0);
