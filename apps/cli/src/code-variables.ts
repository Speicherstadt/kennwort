/**
 * Variables whose value a program or the dynamic linker runs as code, or takes as the place to load
 * code from (docs/sicherheitsdesign.md, P-03, kennwort run). Whoever may edit an entry would decide
 * what runs on this computer, so `kennwort run` takes no reference in them. The list covers the
 * linker, shells, common runtimes, Git and helper programs; it cannot be complete, as any program
 * may treat a variable of its own this way.
 */
const NAMES = new Set([
  // Shells and what they start
  ...["PATH", "SHELL", "ENV", "BASH_ENV", "SHELLOPTS", "BASHOPTS", "PS4", "PROMPT_COMMAND"],
  ...["IFS", "ZDOTDIR", "HOME", "XDG_CONFIG_HOME", "EDITOR", "VISUAL", "PAGER", "MANPAGER"],
  ...["BROWSER", "LESSOPEN", "LESSCLOSE", "GCONV_PATH", "MAKEFLAGS"],
  // Runtimes
  ...["NODE_OPTIONS", "NODE_PATH", "BUN_OPTIONS", "NPM_CONFIG_SCRIPT_SHELL"],
  ...["NPM_CONFIG_NODE_OPTIONS", "PYTHONPATH", "PYTHONHOME", "PYTHONSTARTUP", "PYTHONWARNINGS"],
  ...["PYTHONBREAKPOINT", "PERL5OPT", "PERL5LIB", "PERLLIB", "PERL5DB", "RUBYOPT", "RUBYLIB"],
  ...["JAVA_TOOL_OPTIONS", "_JAVA_OPTIONS", "JDK_JAVA_OPTIONS", "CLASSPATH", "PHPRC"],
  ...["PHP_INI_SCAN_DIR", "LUA_INIT", "LUA_PATH", "LUA_CPATH", "DOTNET_STARTUP_HOOKS"],
  ...["RUSTC_WRAPPER", "GOFLAGS", "OPENSSL_CONF", "OPENSSL_MODULES", "OPENSSL_ENGINES"],
  // Git and SSH
  ...["GIT_SSH", "GIT_SSH_COMMAND", "GIT_EXTERNAL_DIFF", "GIT_PAGER", "GIT_EDITOR"],
  ...["GIT_SEQUENCE_EDITOR", "GIT_ASKPASS", "SSH_ASKPASS", "GIT_PROXY_COMMAND", "GIT_EXEC_PATH"],
  ...["GIT_TEMPLATE_DIR", "GIT_CONFIG", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM"],
  "GIT_CONFIG_PARAMETERS",
]);

/** The dynamic linkers of Linux and macOS, functions bash imports, and the settings Git runs */
const PREFIXES = ["LD_", "DYLD_", "BASH_FUNC_", "GIT_CONFIG_KEY_"];

/** Compared in capitals: npm reads its variables in either case */
export const runsCode = (name: string) => {
  const upper = name.toUpperCase();
  return NAMES.has(upper) || PREFIXES.some((prefix) => upper.startsWith(prefix));
};
