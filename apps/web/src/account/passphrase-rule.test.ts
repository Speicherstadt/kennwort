// Issue #185: the rule for a new passphrase, at setup, after recovery and when changing it
import { describe, expect, it } from "vitest";
import { passphraseProblem } from "./form.tsx";
import { passphraseWeakness } from "./passphrase-rule.ts";

describe("passphraseWeakness", () => {
  it("takes four different words of three characters or more, or 16 characters", () => {
    for (const good of [
      "Pumpe Kessel Rohr Ventil",
      "Heizung-Wasser-Licht-Kupfer",
      "Tor Rad Hut Bus",
      "x9$Lq2!vBn7#Tz4k",
      "Ölwanne Maß Tür Größe",
      "63920175846203917452",
    ])
      expect([good, passphraseWeakness(good)]).toEqual([good, undefined]);
  });

  it("refuses „a b c d“: letters are not words", () => {
    expect(passphraseWeakness("a b c d")).toBe("passphrase-short");
    expect(passphraseWeakness("ab cd ef gh")).toBe("passphrase-short");
    expect(passphraseWeakness("a b c d e f g")).toBe("passphrase-short");
  });

  it("refuses what is neither four words nor 16 characters", () => {
    for (const short of [
      "",
      "kurz",
      "drei kurze Wort",
      "fünfzehnZeichen",
      "Tor Tor Tor Rad",
      "der Bus kam an",
    ])
      expect([short, passphraseWeakness(short)]).toEqual([short, "passphrase-short"]);
    // Spaces around it do not make it longer, and three words stay three
    expect(passphraseWeakness("   Rohr Zange Tür   ")).toBe("passphrase-short");
    expect(passphraseWeakness("fünfzehnZeichen1")).toBeUndefined();
  });

  it("refuses common passwords, alone, repeated, put together or with digits", () => {
    for (const common of [
      "correct horse battery staple",
      "Correct-Horse-Battery-Staple",
      "passwordpassword",
      "Passwort Passwort Passwort Passwort",
      "password qwerty letmein dragon",
      "hallo schatz sommer geheim",
      "password1234567890",
      "ichliebedich123456",
      "ＰＡＳＳＷＯＲＤ password 123",
      // Words of the list „Zum Ändern“ uses (entries/common-passwords.json), strung together
      "jordan hunter ranger thomas",
      "liverpool chelsea arsenal football",
    ])
      expect([common, passphraseWeakness(common)]).toEqual([common, "passphrase-common"]);
  });

  it("refuses one piece repeated and rows of the keyboard, the alphabet and the digits", () => {
    for (const pattern of [
      "aaaaaaaaaaaaaaaa",
      "abcabcabcabcabcabc",
      "eins eins eins eins",
      "Rohr Zange Rohr Zange Rohr Zange",
      "1234567890123456",
      "abcdefghijklmnop",
      "qwertzuiopasdfghjkl",
      "QWERTYUIOPASDFGH",
      "zyxwvutsrqponmlk",
      "9876543210987654",
    ])
      expect([pattern, passphraseWeakness(pattern)]).toEqual([pattern, "passphrase-common"]);
  });

  // Review of #185: the German layout's rows end in ü and in ö, ä; a run along them is a row too
  it("refuses the rows of the German keyboard run to their end, umlauts and all", () => {
    for (const pattern of [
      "qwertzuiopüasdfghjklöä",
      "QWERTZUIOPÜASDFGHJKLÖÄ",
      "qwertzuiopü asdfghjklöä",
      "üpoiuztrewqäölkjhgfdsa",
      "asdfghjklöäyxcvbnm",
    ])
      expect([pattern, passphraseWeakness(pattern)]).toEqual([pattern, "passphrase-common"]);
    // Umlauts alone make no row: words with them stay a passphrase
    expect(passphraseWeakness("Tür Öl Äpfel Übung Löwe Bär")).toBeUndefined();
  });

  // Review of #185: a piece repeated stays one when it is made of signs, which no letter rule sees
  it("refuses one piece of signs repeated", () => {
    for (const pattern of [
      "!!!!!!!!!!!!!!!!",
      "????????????????",
      "- - - - - - - - -",
      "?!?!?!?!?!?!?!?!",
      "+-*/+-*/+-*/+-*/",
      "a-b-a-b-a-b-a-b-",
    ])
      expect([pattern, passphraseWeakness(pattern)]).toEqual([pattern, "passphrase-common"]);
    // Signs between words or in a random password are no repetition
    for (const good of ["x9$Lq2!vBn7#Tz4k", "Kupfer!Zange?Licht#Rohr", "Tor + Rad = Hut & Bus"])
      expect([good, passphraseWeakness(good)]).toEqual([good, undefined]);
  });

  // Follow-up to #185: one sign said again and again stays a repetition with a letter or digit
  // beside it, as "aaaaaaaaaaaaaaab" does; so does a space between two of them
  it("refuses one character repeated with a single other one", () => {
    for (const pattern of [
      "!!!!!!!!!!!!!!!a",
      "a!!!!!!!!!!!!!!!",
      "???????????????1",
      "!!!!!!!a!!!!!!!!",
      "--------------ab",
      "a              7",
      "!!!!!!!! !!!!!!!a",
    ])
      expect([pattern, passphraseWeakness(pattern)]).toEqual([pattern, "passphrase-common"]);
    // Signs in moderation, between words or doubled for a stress, are no repetition
    for (const good of [
      "Kupfer!! Zange?? Licht Rohr",
      "Pumpe - Kessel - Rohr - Ventil",
      "Wasser...Licht...Kupfer...Rad",
      "Tor!Rad?Hut#Bus+Weg",
      "Sommer!!!Kessel7Rohr",
      "x9$$Lq2!!vBn7##Tz4k",
    ])
      expect([good, passphraseWeakness(good)]).toEqual([good, undefined]);
  });

  it("does not take a real passphrase for a pattern because it holds a common word", () => {
    for (const good of [
      "mein passwort ist ziemlich lang",
      "Sommer Kessel Rohr Ventil",
      "hello-Kupfer-Zange-Licht",
      "abcdefgh-Kupfer-Zange",
    ])
      expect([good, passphraseWeakness(good)]).toEqual([good, undefined]);
  });
});

describe("passphraseProblem", () => {
  it("names the weakness first, then a repetition that differs", () => {
    expect(passphraseProblem("a b c d", "a b c d")).toBe("passphrase-short");
    expect(passphraseProblem("passwordpassword", "passwordpassword")).toBe("passphrase-common");
    expect(passphraseProblem("Pumpe Kessel Rohr Ventil", "Pumpe Kessel Rohr Ventile")).toBe(
      "passphrase-mismatch",
    );
    expect(
      passphraseProblem("Pumpe Kessel Rohr Ventil", "Pumpe Kessel Rohr Ventil"),
    ).toBeUndefined();
  });
});
