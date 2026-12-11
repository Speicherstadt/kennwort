/**
 * The rule for a new passphrase (issue #185; DESIGN.md, Texte: a hint, not a strength meter): four
 * different words of at least three characters, or 16 characters, and nothing an attacker tries
 * first: a common password alone, repeated, strung together or padded with digits, one piece
 * repeated, or a row of the keyboard, the alphabet or the digits. It runs on the device; the
 * passphrase goes nowhere.
 */
import { COMMON_PASSWORDS } from "./common-passwords.ts";

export type PassphraseWeakness = "passphrase-short" | "passphrase-common";

const MIN_WORDS = 4;
const MIN_WORD_LENGTH = 3;
const MIN_LENGTH = 16;

/** Rows a finger or a memory runs along; each also counts backwards */
const ROWS = [
  "abcdefghijklmnopqrstuvwxyz",
  "01234567890",
  "qwertzuiopü",
  "qwertyuiop",
  "asdfghjklöä",
  "yxcvbnm",
  "zxcvbnm",
];

/** As compared: one form of each character (NFKC), lower case, only letters and digits */
const bare = (passphrase: string) =>
  passphrase
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

const words = (passphrase: string) =>
  new Set(
    passphrase
      .normalize("NFKC")
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => [...word].length >= MIN_WORD_LENGTH),
  );

const tooShort = (passphrase: string) =>
  words(passphrase).size < MIN_WORDS && [...passphrase.trim()].length < MIN_LENGTH;

// Longest first, so that "password" is not read as "pass" and a rest
const COMMON = new RegExp(
  `(?:${[...COMMON_PASSWORDS].sort((a, b) => b.length - a.length).join("|")})`,
  "g",
);

/** Only common passwords and digits, with at least one common password among them */
const onlyCommon = (text: string) => {
  const rest = text.replace(COMMON, "");
  return rest.length < text.length && /^\p{N}*$/u.test(rest);
};

/** One piece said again and again: "aaaa…", "abcabcabc", "rohrzangerohrzange" */
const repeated = (text: string) => /^(.+?)\1+$/u.test(text);

const neighbours = (a: string, b: string) =>
  a === b || ROWS.some((row) => row.includes(a + b) || row.includes(b + a));

/** A run along the rows, with a jump to the next row or back to the start every eight or so */
const row = (text: string) => {
  const chars = [...text];
  const jumps = chars.filter((char, i) => i > 0 && !neighbours(chars[i - 1] ?? "", char)).length;
  return chars.length > 1 && jumps <= Math.floor(chars.length / 8);
};

export const passphraseWeakness = (passphrase: string): PassphraseWeakness | undefined => {
  if (tooShort(passphrase)) return "passphrase-short";
  const text = bare(passphrase);
  return onlyCommon(text) || repeated(text) || row(text) ? "passphrase-common" : undefined;
};
