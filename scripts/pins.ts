/**
 * The supply chain rule of `bun run lint` (issue 198): what a workflow or an image build takes from
 * elsewhere is named by content, not by a tag someone else can move. An action or a reusable workflow
 * by its full commit, an image by its digest. Renovate raises both (.github/renovate.json5); for a
 * commit it needs the tag or branch in a comment behind it (Renovate, manager github-actions,
 * readme "Digest pinning and updating": a bare commit is left alone).
 *
 * The files are read line by line, not parsed. A key this lint looks for counts as `key: value` on
 * one line, which is also all Renovate's github-actions manager reads (parse.ts, usesLineRegex).
 * Every other spelling YAML allows and GitHub reads the same way (a quoted key, a flow mapping, an
 * anchor, the value on the next line; checked with @actions/workflow-parser) fails instead of
 * passing unread. A line reader cannot know every spelling, so check-pins.ts also reads each file
 * with Bun's YAML parser, and unpinnedParsed checks what that finds.
 */
export type PinProblem = { path: string; line: number; message: string };

const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /@sha256:[0-9a-f]{64}$/;
// Kennwort's own image where it is run, at a fixed release the operator raises: in .env for Compose,
// in the unit for Quadlet (docs/updates.md); never latest (#187)
const RELEASE = String.raw`\d+\.\d+\.\d+(?:-[\w.]+)?`;
const OWN_IMAGE = new RegExp(
  String.raw`^ghcr\.io/speicherstadt/kennwort:(?:\$\{KENNWORT_VERSION:-${RELEASE}\}|${RELEASE})$`,
);
// These check out their own tools at the input werkbank-ref, main unless the caller names a commit
const WERKBANK = /^Speicherstadt\/werkbank\/\.github\/workflows\//i;
// Pulls and starts BuildKit as a privileged container (docker/buildx, driver/docker-container), from
// the moving tag moby/buildkit:buildx-stable-1 unless driver-opts names an image
// (docker/setup-buildx-action, src/main.ts, resolveBuildKitImage)
const BUILDX = /^docker\/setup-buildx-action@/i;

type Scalar = { value: string; comment?: string | undefined };
type Key = { name: string; plain: RegExp; any: RegExp };

// A scalar and the comment behind it
const SCALAR = /^(["']?)([^"'\s#]+)\1\s*(?:#\s*(\S.*))?$/;

/** A key written plainly, and anywhere else YAML lets it stand */
const key = (name: string): Key => {
  // Quoted (with an escape it could be any key), behind an anchor or a tag
  const spelled = String.raw`(?:[&!]\S*\s+)*(?:${name}|'${name}'|"${name}"|"[^"]*\\[^"]*")`;
  return {
    name,
    plain: new RegExp(String.raw`^\s*(?:-\s+)?${name}:(?:\s+(.*?))?\s*$`),
    // At the start of a line or in a flow collection, also with a space before the colon; or as
    // an explicit key (`? key`)
    any: new RegExp(
      String.raw`(?:^\s*(?:[-?]\s+)*|[{,[]\s*)${spelled}\s*:(?:\s|$)|^\s*(?:-\s+)*\?\s+${spelled}\s*(?:#.*)?$`,
    ),
  };
};

const USES = key("uses");
const IMAGE = key("image");
// A job's container and services (jobs.<id>.container, .services), and `runs` of an action file
const CONTAINER = key("container");
const SERVICES = key("services");
const RUNS = key("runs");
const WERKBANK_REF = key("werkbank-ref");
const APPEND = key("append");

/**
 * What a line says for a key: its scalar ("" when nothing follows the colon), `false` when the key
 * stands there in a spelling this lint cannot read, nothing when the line has no such key
 */
const read = ({ plain, any }: Key, line: string): Scalar | false | undefined => {
  if (/^\s*#/.test(line)) return undefined;
  const found = plain.exec(line);
  if (!found) return any.test(line) ? false : undefined;
  const rest = found[1] ?? "";
  if (rest === "" || rest.startsWith("#")) return { value: "" };
  const scalar = SCALAR.exec(rest);
  return scalar?.[2] ? { value: scalar[2], comment: scalar[3] } : false;
};

const unreadable = ({ name }: Key, value = "value"): string =>
  `${name}: write it as \`${name}: ${value}\` on one line, or neither this lint nor Renovate reads it`;

const untagged = (image: string): string => `${image}: pin the image by digest (name:tag@sha256:…)`;

// The image of a container action (runs.image): Renovate reads docker:// there; a Dockerfile it
// leaves alone, and so does this lint
const containerAction = (image: string): boolean =>
  image.startsWith("docker://") && DIGEST.test(image);
const UNPINNED_ACTION =
  "image: pin the image of a container action by digest (docker://name:tag@sha256:…)";

const usesProblem = (reference: string, comment: string | undefined): string | undefined => {
  // check-pins.ts reads the workflow files of .github/workflows and the actions under
  // .github/actions, nothing else; GitHub would take any folder with an action.yml
  if (reference.startsWith("./"))
    return /^\.\/\.github\/(?:workflows\/[^/]+\.ya?ml$|actions\/)/.test(reference) &&
      !reference.includes("..")
      ? undefined
      : `${reference}: keep a local action under .github/actions, where this lint reads it`;
  if (reference.startsWith("docker://"))
    return DIGEST.test(reference) ? undefined : `${reference}: pin the image by digest (@sha256:…)`;
  const ref = reference.split("@")[1] ?? "";
  if (!COMMIT.test(ref))
    return `${reference}: pin by the full commit, with the tag behind it (@<40 hex> # v1.2.3)`;
  if (!comment) return `${reference}: name the tag or branch behind the commit (# v1.2.3)`;
  return undefined;
};

/** The lines of the job a line belongs to: from its key to the next job or top-level key */
const jobOf = (lines: string[], index: number): string[] => {
  const outside = (line: string) => /^ {0,2}\S/.test(line) && !/^\s*#/.test(line);
  const start = lines.slice(0, index).findLastIndex(outside);
  const end = lines.findIndex((line, at) => at > index && outside(line));
  return lines.slice(start + 1, end === -1 ? undefined : end);
};

// Every werkbank-ref of the job has to name the commit: the first one alone could be the text of
// another input, with the input itself on a branch
const werkbankProblem = (reference: string, given: unknown[]): string | undefined => {
  const commit = reference.split("@")[1] ?? "";
  const other = text(given.find((value) => value !== commit)) || "main";
  return given.length > 0 && given.every((value) => value === commit)
    ? undefined
    : `${reference}: pass werkbank-ref: ${commit}, or its tools come from ${other}`;
};

/** Each werkbank-ref the lines of a job name */
const werkbankRefs = (job: string[]): string[] =>
  job.flatMap((line) => {
    const ref = read(WERKBANK_REF, line);
    return ref ? [ref.value] : [];
  });

/** The lines of a step behind its `uses:`: those indented as deep as its keys */
const restOfStep = (lines: string[], index: number): string[] => {
  const keys = (lines[index] ?? "").indexOf("uses");
  const rest = lines.slice(index + 1);
  const end = rest.findIndex((line) => {
    const indent = line.search(/\S/);
    return indent >= 0 && indent < keys;
  });
  return end === -1 ? rest : rest.slice(0, end);
};

// buildx reads each driver-opt as comma-separated `k=v`, and the last `image` wins (docker/buildx,
// builder/builder.go, csvToMap): every one counts, wherever it stands on its line
const BUILDKIT_IMAGE = /image=([^,\s]*)/g;

/**
 * What is wrong with the BuildKit a docker/setup-buildx-action starts: `opts` are the lines that
 * may name its image, `append` says whether the step appends nodes. Each node starts a BuildKit of
 * its own, from the moving tag unless its own driver-opts name an image (setup-buildx-action,
 * src/main.ts); this lint does not read them.
 */
const buildkitProblem = (
  reference: string,
  opts: string[],
  append: boolean,
): string | undefined => {
  if (append) return `${reference}: start no further nodes with append, their images go unread`;
  const images = opts.flatMap((line) =>
    [...line.matchAll(BUILDKIT_IMAGE)].map((match) => match[1]),
  );
  return images.length > 0 && images.every((image) => DIGEST.test(image ?? ""))
    ? undefined
    : `${reference}: pin the BuildKit image it starts (driver-opts: image=moby/buildkit:…@sha256:…)`;
};

const buildkitOfStep = (reference: string, step: string[]): string | undefined =>
  buildkitProblem(
    reference,
    step,
    step.some((line) => read(APPEND, line) !== undefined),
  );

/** What is wrong with the `uses:` of a line, if it has one */
const usesOf = (lines: string[], index: number): string | undefined => {
  const uses = read(USES, lines[index] ?? "");
  if (uses === undefined) return undefined;
  if (!uses || uses.value === "") return unreadable(USES);
  return (
    usesProblem(uses.value, uses.comment) ??
    (WERKBANK.test(uses.value)
      ? werkbankProblem(uses.value, werkbankRefs(jobOf(lines, index)))
      : undefined) ??
    (BUILDX.test(uses.value) ? buildkitOfStep(uses.value, restOfStep(lines, index)) : undefined)
  );
};

/** The plain keys a line of block-style YAML sits under by its indentation, the nearest first */
const ancestors = (lines: string[], index: number): string[] =>
  lines.slice(0, index).reduceRight(
    (above, line) => {
      const indent = line.search(/\S/);
      if (indent < 0 || indent >= above.indent || line[indent] === "#") return above;
      const name = /^\s*(?:-\s+)*([\w-]+):/.exec(line)?.[1];
      return { indent, keys: name ? [...above.keys, name] : above.keys };
    },
    { indent: (lines[index] ?? "").search(/\S/), keys: [] as string[] },
  ).keys;

/**
 * What is wrong with the image of a job (container, services) or of a container action (runs.image)
 * on a line. `container`, `services` and `runs` have to stand plainly, their images below them in
 * block style; an alias there would bring an image from elsewhere in the file. A job that is itself
 * called `container` or `services` is read as one.
 */
const imageOf = (path: string, lines: string[], index: number): string | undefined => {
  const line = lines[index] ?? "";
  if (read(WERKBANK_REF, line) === false) return unreadable(WERKBANK_REF);
  const container = read(CONTAINER, line);
  if (container === false) return unreadable(CONTAINER);
  if (container?.value) return DIGEST.test(container.value) ? undefined : untagged(container.value);
  const block = [SERVICES, RUNS].find((name) => {
    const found = read(name, line);
    return found === false || (found !== undefined && found.value !== "");
  });
  if (block) return unreadable(block);

  const above = ancestors(lines, index);
  const image = read(IMAGE, line);
  if (/(?:^|\/)action\.ya?ml$/.test(path)) {
    if (image === undefined || above[0] !== "runs") return undefined;
    return containerAction(image ? image.value : "") ? undefined : UNPINNED_ACTION;
  }
  if (!above.includes("container") && !above.includes("services")) return undefined;
  if (/(?::|-)\s+\*\S/.test(line)) return `${line.trim()}: write the image here, not as an alias`;
  if (image === undefined) return undefined;
  if (!image || image.value === "") return unreadable(IMAGE);
  return DIGEST.test(image.value) ? undefined : untagged(image.value);
};

/**
 * Everything a workflow or an action file takes from elsewhere that is not pinned: every `uses:`
 * by commit, every image of a job or a container action by digest
 */
export const unpinnedUses = (path: string, text: string): PinProblem[] => {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((_, index) => {
    const message = usesOf(lines, index) ?? imageOf(path, lines, index);
    return message ? [{ path, line: index + 1, message }] : [];
  });
};

const record = (node: unknown): Record<string, unknown> =>
  node !== null && typeof node === "object" && !Array.isArray(node)
    ? (node as Record<string, unknown>)
    : {};
const text = (node: unknown): string => (typeof node === "string" ? node : "");

/** Every value under the key `name` of a parsed file, at any depth */
const valuesOf = (name: string, node: unknown): unknown[] =>
  Array.isArray(node)
    ? node.flatMap((item) => valuesOf(name, item))
    : Object.entries(record(node)).flatMap(([at, value]) => [
        ...(at === name ? [value] : []),
        ...valuesOf(name, value),
      ]);

/** What is wrong in a parsed workflow: a `uses` no plain line names, and what its jobs are given */
const workflowProblems = (source: string, file: unknown): string[] => {
  const named = source.split(/\r?\n/).flatMap((line) => {
    const uses = read(USES, line);
    return uses ? [uses.value] : [];
  });
  const jobs = Object.values(record(record(file).jobs)).map(record);
  const images = jobs.flatMap(({ container, services }) => [
    ...(container === undefined ? [] : [text(container) || record(container).image]),
    ...Object.values(record(services)).map((service) => record(service).image),
  ]);
  // The steps of a job, or of a composite action (runs.steps)
  const setups = [...jobs, record(record(file).runs)]
    .flatMap((job) => (Array.isArray(job.steps) ? job.steps : []))
    .map(record)
    .filter((step) => BUILDX.test(text(step.uses)));
  return [
    ...valuesOf("uses", file)
      .filter((value) => !named.includes(text(value)))
      .map((value) => unreadable(USES, JSON.stringify(value))),
    ...images.filter((image) => !DIGEST.test(text(image))).map((image) => untagged(text(image))),
    ...jobs
      .filter((job) => WERKBANK.test(text(job.uses)))
      .flatMap((job) => werkbankProblem(text(job.uses), [record(job.with)["werkbank-ref"]]) ?? []),
    ...setups.flatMap(({ uses, with: inputs }) => {
      const { "driver-opts": opts, append } = record(inputs);
      return buildkitProblem(text(uses), text(opts).split("\n"), append !== undefined) ?? [];
    }),
  ];
};

/**
 * The same rules on a file as a YAML parser reads it (check-pins.ts: Bun's): nothing of a workflow,
 * an action file or a Compose file passes because the lines above do not show it
 */
export const unpinnedParsed = (path: string, source: string, file: unknown): PinProblem[] => {
  const docs = Array.isArray(file) ? file : [file];
  const messages = docs.flatMap((doc) => {
    if (/compose[^/]*\.ya?ml$/.test(path))
      return Object.values(record(record(doc).services))
        .map((service) => text(record(service).image))
        .filter((image) => !DIGEST.test(image) && !OWN_IMAGE.test(image))
        .map(untagged);
    if (!/(?:^|\/)action\.ya?ml$/.test(path)) return workflowProblems(source, doc);
    const { image } = record(record(doc).runs);
    return [
      ...workflowProblems(source, doc),
      ...(image === undefined || containerAction(text(image)) ? [] : [UNPINNED_ACTION]),
    ];
  });
  return messages.map((message) => ({ path, line: 1, message }));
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
// The key of a parser directive is not case-sensitive (docs.docker.com/reference/dockerfile,
// "Parser directives")
const SYNTAX = /^#\s*syntax\s*=\s*(\S+)/i;
// Of a COPY, on whichever of its lines the flag stands
const COPY_FROM = /(?:^|\s)--from=(\S+)/;
const MOUNT_FROM = /--mount=[^\s]*?\bfrom=([^,\s]+)/g;
// `Image=` of a Quadlet unit; whitespace around the equals sign belongs to neither side
// (containers/podman, pkg/systemd/parser/unitfile.go)
const UNIT_IMAGE = /^\s*Image\s*=\s*(\S+)/;

/** The images one line of a Dockerfile takes from a registry; `stages` are the stages named so far */
const dockerfileImages = (line: string, stages: Set<string>): string[] => {
  const from = FROM.exec(line);
  if (from?.[1]) {
    const image = from[1];
    const known = image === "scratch" || stages.has(image.toLowerCase());
    if (from[2]) stages.add(from[2].toLowerCase());
    return known ? [] : [image];
  }
  const sources = (
    /^\s*#/.test(line)
      ? [SYNTAX.exec(line)?.[1]]
      : [COPY_FROM.exec(line)?.[1], ...[...line.matchAll(MOUNT_FROM)].map((match) => match[1])]
  ).filter((image) => image !== undefined);
  // A number is a stage by its index
  return sources.filter((image) => !stages.has(image.toLowerCase()) && !/^\d+$/.test(image));
};

/** What is wrong with the image a Compose file (`image:`) or a Quadlet unit runs on a line */
const runProblem = (path: string, line: string): string | undefined => {
  const unit = UNIT_IMAGE.exec(line)?.[1];
  const image = path.endsWith(".container") ? unit && { value: unit } : read(IMAGE, line);
  if (image === undefined) return undefined;
  if (!image || image.value === "") return unreadable(IMAGE);
  return DIGEST.test(image.value) || OWN_IMAGE.test(image.value)
    ? undefined
    : untagged(image.value);
};

/** Every image of a Dockerfile, a Compose file or a Quadlet unit that is not pinned by digest */
export const unpinnedImages = (path: string, text: string): PinProblem[] => {
  const runs = /\.(?:ya?ml|container)$/.test(path);
  const stages = new Set<string>();
  return text.split(/\r?\n/).flatMap((line, index) => {
    const messages = runs
      ? [runProblem(path, line)].filter((message) => message !== undefined)
      : dockerfileImages(line, stages)
          .filter((image) => !DIGEST.test(image))
          .map(untagged);
    return messages.map((message) => ({ path, line: index + 1, message }));
  });
};
