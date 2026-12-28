---
title: "Pass secrets to programs with kennwort run"
description: >-
  Start programs with passwords from Kennwort in their environment instead of plain text in files, and
  know what that does not protect.
---

# Start programs with secrets: kennwort run { #cli-run }

`kennwort run` fetches values from your entries and starts a program with them in its environment.

## Start a program { #run }

Instead of a password in plain text, a file or a variable holds a reference to a field. `kennwort run`
fetches the values and starts the program with them:

```console
$ cat app.env
PGHOST=db.weber-haustechnik.de
PGPASSWORD="kennwort://Office/Customer database/password"

$ kennwort run --env-file app.env -- psql -U anna customers
Passphrase:
/usr/bin/psql -U anna customers gets from Kennwort (values: 1):
  PGPASSWORD: “Password” of “Customer database” in “Office”
    kennwort://q83…/Jd8…/password
Start it? [y/N] y
```

Before `--` come only options of `kennwort`, after it the program and its arguments. It starts without a shell: for
variables or pipes in the command, start one yourself with single quotes, such as `-- sh -c 'curl -u "anna:$TOKEN"
…'`. References among the arguments are not replaced, because everyone on the computer can read arguments in the
process list.

The overview before the question shows the program with its full path and its arguments, cut after 300 characters;
a secret you type there yourself ends up in it too.

### References { #verweise }

`kennwort://<vault>/<entry>/<field>` names each part by its ID or its whole name, as with `get`. In a
name, write `/` as `%2F` and `%` as `%25`; you may percent-encode other characters. A field with
one-time codes gives the code of the moment the program starts. Attached files are not fields.

A variable is replaced only if its whole value is a reference. If one is written wrongly, leads
nowhere or fits two vaults, entries or fields, nothing starts. If there is no reference at all, `run` stops too.

**Prefer IDs.** Whoever may edit an entry or manage a vault can rename it and give its name to another one; a
reference by name then leads there. The overview before the question shows every reference with IDs, ready to copy.

With `--yes`, use only IDs. A vault or entry part written like an ID (22 characters) counts only as an ID, never as
a name: if you lose access or the entry is deleted, nothing starts. The ID of an entry is in the output of
`search`, that of a vault in its address in the web app (`/vaults/<ID>`).

The names of the usual fields depend on the [language](cli.md#sprache): `Password` in English is `Passwort` in
German. Their IDs (`password`, `username`, `totp`, …) are the same everywhere.

### Env files { #env-dateien }

- One `NAME=value` per line, in UTF-8. The name consists of letters, digits and `_`, does not start with a digit and is
  followed directly by `=`.
- Empty lines and lines starting with `#` do not count. After a value there is no comment: `#` belongs to the value.
- Spaces around the value are dropped, then one pair of `"…"` or `'…'` around the whole value.
- Everything else is taken literally: no variables (`$HOME`), no commands, no escapes such as `\n`, no
  values over several lines, no `export`.

Order: the program gets the environment `kennwort` was started in; a file replaces variables of the same
name, a later file those of an earlier one, a later line those of an earlier one. A reference that was replaced is not
looked up.

The file must belong to you or root, and only its owner may write it (`chmod go-w`), as with the
configuration of ssh: whoever writes it decides what the program gets.

### What the program gets { #programm }

- **stdin, stdout, stderr and the terminal** directly. With `--passphrase-stdin`, `kennwort` reads exactly the first line; the
  program reads everything after it. What you type before the question is answered may be lost.
- **Signals and exit code** without a detour, because the program takes the place of `kennwort`: it has the same
    process ID, and `kennwort` is gone.

    If a signal ends it, your shell reports 128 plus its number, such as 143 for SIGTERM.

- **No further open files:** descriptors from 3 on are closed, so `<(…)` of the shell does not work as an argument; use a file, or
  start the shell itself through `run`.
- **Text in UTF-8:** bytes that are not UTF-8, in arguments or in the inherited environment, arrive as `�`.
- **A higher limit for open files:** the soft limit (`ulimit -Sn`) is raised to the hard one.
- **Values as they are stored**, including line breaks. A value with a NUL character stops the command,
  because no variable can hold it.

On Windows, `run` does not work: a program cannot take another one's place there. In WSL, use `kennwort` for Linux.

### What this protects and what not { #run-schutz }

It protects against secrets in plain text in files, in the shell history and in the process list. The session is signed out and the memory
with your passphrase and keys discarded before the program starts.

It does not protect against the program itself. **The program, everything it starts and every other process of the same
user can read the values** as long as it runs, on Linux for example in `/proc/<pid>/environ`. The
program can also print or log them; `kennwort` does not mask its output.

Variables whose content programs run as code, such as `PATH`, `LD_PRELOAD`, `NODE_OPTIONS`, `BASH_ENV` or
`GIT_SSH_COMMAND`, may not hold a reference: otherwise whoever may edit the entry could run something on your
computer. The [list](https://github.com/Speicherstadt/kennwort/blob/main/apps/cli/src/code-variables.ts) cannot be
complete.

Do not refer to an entry others may edit where a program expects a command, an option or an address that you want
to decide yourself.

With `--yes`, nobody looks at the overview: whoever may change the env file, for example in a shared
repository, then decides which of your fields the program gets.

