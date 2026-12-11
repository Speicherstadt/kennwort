/**
 * The supply chain rule of `bun run lint` (issue 198): what a workflow or an image build takes from
 * elsewhere is named by content, not by a tag someone else can move. An action or a reusable workflow
 * by its full commit, an image by its digest. Renovate raises both (.github/renovate.json5); for a
 * commit it needs the tag or branch in a comment behind it (Renovate, manager github-actions,
 * readme "Digest pinning and updating": a bare commit is left alone).
 */
export type PinProblem = { path: string; line: number; message: string };

const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /@sha256:[0-9a-f]{64}$/;
// Kennwort's own image where it is run: the operator sets the release in .env for Compose, and
// podman auto-update follows latest for Quadlet (docs/updates.md)
const OWN_IMAGE = /^ghcr\.io\/speicherstadt\/kennwort:(?:\$\{KENNWORT_VERSION:-latest\}|latest)$/;
// These check out their own tools at the input werkbank-ref, main unless the caller names a commit
const WERKBANK = /^Speicherstadt\/werkbank\/\.github\/workflows\//i;

const USES = /^\s*(?:-\s+)?uses:\s*(["']?)([^"'\s#]+)\1\s*(?:#\s*(\S.*))?$/;

const usesProblem = (reference: string, comment: string | undefined): string | undefined => {
  if (reference.startsWith("./")) return undefined;
  if (reference.startsWith("docker://"))
    return DIGEST.test(reference) ? undefined : `${reference}: pin the image by digest (@sha256:…)`;
  const ref = reference.split("@")[1] ?? "";
  if (!COMMIT.test(ref))
    return `${reference}: pin by the full commit, with the tag behind it (@<40 hex> # v1.2.3)`;
  if (!comment) return `${reference}: name the tag or branch behind the commit (# v1.2.3)`;
  return undefined;
};

/** The lines of the job a `uses:` on line `index` belongs to, up to the next job or top-level key */
const restOfJob = (lines: string[], index: number): string[] => {
  const rest = lines.slice(index + 1);
  const end = rest.findIndex((line) => /^ {0,2}\S/.test(line) && !/^\s*#/.test(line));
  return end === -1 ? rest : rest.slice(0, end);
};

const werkbankProblem = (reference: string, job: string[]): string | undefined => {
  const commit = reference.split("@")[1] ?? "";
  const given = job
    .map((line) => /^\s+werkbank-ref:\s*(["']?)([^"'\s#]+)\1/.exec(line)?.[2])
    .find((value) => value !== undefined);
  return given === commit
    ? undefined
    : `${reference}: pass werkbank-ref: ${commit}, or its tools come from ${given ?? "main"}`;
};

/** Every `uses:` of a workflow or action file that is not pinned by commit (an image: by digest) */
export const unpinnedUses = (path: string, text: string): PinProblem[] => {
  const lines = text.split("\n");
  return lines.flatMap((line, index) => {
    const match = USES.exec(line);
    const reference = match?.[2];
    if (!reference) return [];
    const message =
      usesProblem(reference, match[3]) ??
      (WERKBANK.test(reference) ? werkbankProblem(reference, restOfJob(lines, index)) : undefined);
    return message ? [{ path, line: index + 1, message }] : [];
  });
};

const GITHUB_PACKAGE = /\bgithub:[\w.-]+\/[\w.-]+(?:#([\w./-]+))?/g;

/** Every package a workflow script installs straight from GitHub (`github:owner/repo#ref`) by tag or branch */
export const unpinnedPackages = (path: string, text: string): PinProblem[] =>
  text.split("\n").flatMap((line, index) =>
    [...line.matchAll(GITHUB_PACKAGE)]
      .filter((match) => !COMMIT.test(match[1] ?? ""))
      .map((match) => ({
        path,
        line: index + 1,
        message: `${match[0]}: pin by the full commit, with the tag behind it (#<40 hex>" # v1)`,
      })),
  );

const FROM = /^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i;
const SYNTAX = /^#\s*syntax\s*=\s*(\S+)/;
const COPY_FROM = /^\s*COPY\s[^\n]*?--from=(\S+)/i;
const MOUNT_FROM = /--mount=[^\s]*?\bfrom=([^,\s]+)/g;
// `image:` of a Compose file and `Image=` of a Quadlet unit
const RUN_IMAGE = /^\s*(?:image:\s*|Image=)(["']?)([^"'\s#]+)\1/;

/** The images one line of a Dockerfile takes from a registry; `stages` are the stages named so far */
const dockerfileImages = (line: string, stages: Set<string>): string[] => {
  const from = FROM.exec(line);
  if (from?.[1]) {
    const image = from[1];
    const known = image === "scratch" || stages.has(image.toLowerCase());
    if (from[2]) stages.add(from[2].toLowerCase());
    return known ? [] : [image];
  }
  const sources = [
    SYNTAX.exec(line)?.[1],
    COPY_FROM.exec(line)?.[1],
    ...[...line.matchAll(MOUNT_FROM)].map((match) => match[1]),
  ].filter((image) => image !== undefined);
  // A number is a stage by its index
  return sources.filter((image) => !stages.has(image.toLowerCase()) && !/^\d+$/.test(image));
};

/** Every image of a Dockerfile, a Compose file or a Quadlet unit that is not pinned by digest */
export const unpinnedImages = (path: string, text: string): PinProblem[] => {
  const runs = /\.(?:ya?ml|container)$/.test(path);
  const stages = new Set<string>();
  return text.split("\n").flatMap((line, index) => {
    const images = runs
      ? [RUN_IMAGE.exec(line)?.[2]].filter((image) => image !== undefined)
      : dockerfileImages(line, stages);
    return images
      .filter((image) => !DIGEST.test(image) && !(runs && OWN_IMAGE.test(image)))
      .map((image) => ({
        path,
        line: index + 1,
        message: `${image}: pin the image by digest (name:tag@sha256:…)`,
      }));
  });
};
