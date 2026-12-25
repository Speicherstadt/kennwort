import { describe, expect, it } from "vitest";
import { runsCode } from "./code-variables.ts";

describe("variables whose value is run as code", () => {
  it.each([
    "PATH",
    "LD_PRELOAD",
    "LD_LIBRARY_PATH",
    "DYLD_INSERT_LIBRARIES",
    "NODE_OPTIONS",
    "BUN_OPTIONS",
    "BASH_ENV",
    "ENV",
    "BASH_FUNC_ls%%",
    "PYTHONPATH",
    "PERL5OPT",
    "RUBYOPT",
    "JAVA_TOOL_OPTIONS",
    "GIT_SSH_COMMAND",
    "GIT_CONFIG_KEY_0",
    "EDITOR",
    "npm_config_script_shell",
  ])("include %s", (name) => {
    expect(runsCode(name)).toBe(true);
  });

  it.each([
    "DATABASE_PASSWORD",
    "PGPASSWORD",
    "NODE_AUTH_TOKEN",
    "GIT_CONFIG_VALUE_0",
    "LDAP_PASSWORD",
    "ENVIRONMENT",
    "npm_config__auth",
  ])("do not include %s", (name) => {
    expect(runsCode(name)).toBe(false);
  });
});
