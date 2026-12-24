---
title: FAQ
description: >-
  Häufige Fragen zu Kennwort: Kosten, Selbsthosten, Sicherheit bei einem gehackten Server,
  vergessene Passphrase, Umzug von anderen Passwortmanagern und Anmeldedienste.
---

# FAQ { #faq }

## Was kostet Kennwort? { #was-kostet-kennwort }

Nichts pro Benutzer. Kennwort ist Open Source (AGPL-3.0); du bezahlst nur den Server, auf dem es
läuft.

## Gibt es Kennwort als Cloud-Dienst? { #gibt-es-kennwort-als-cloud-dienst }

Nein. Kennwort betreibst du selbst, auf einem kleinen Server, einem NAS oder einer VM, oder dein
IT-Dienstleister tut es für dich ([Installation](installation.md)).

## Was passiert, wenn der Server gehackt wird? { #was-passiert-wenn-der-server-gehackt-wird }

Einträge und Tresore speichert der Server nur verschlüsselt; die Namen von Firma und Mitgliedern
kann er lesen ([Datenschutz](datenschutz.md)). Jede Mitgliedschaft ist
unterschrieben und jeder verschlüsselte Inhalt an seinen Eintrag gebunden; dein Gerät prüft beides. So kann
auch ein gehackter Server weder deine Einträge lesen noch jemandem Zugriff geben. Alle 27 Angriffe der
ETH-Studie zu Passwortmanagern mit bösartigem Server laufen als Tests
([Sicherheitsdesign](sicherheitsdesign.md)).

## Welche Verschlüsselung nutzt Kennwort? { #welche-verschlusselung-nutzt-kennwort }

XChaCha20-Poly1305 für die Daten, X-Wing (X25519 und ML-KEM-768) gegen künftige Quantenrechner,
Ed25519 für Unterschriften und Argon2id mit einem Geräteschlüssel (Secret Key) für die Passphrase, alles aus den
`@noble`-Bibliotheken. Was das bringt und wo die Grenzen liegen, steht unter
[Kryptografie](kryptografie.md).

## Ich habe meine Passphrase vergessen. { #ich-habe-meine-passphrase-vergessen }

Mit dem Notfall-Blatt (Recovery Kit) setzt du eine neue ([Passphrase vergessen](konto.md#passphrase-vergessen)).
Hat deine Firma die Wiederherstellung durch die Firma eingeschaltet, hilft auch ein Inhaber
([Wiederherstellung durch die Firma](konto.md#firmen-recovery)). Sonst kann sie niemand zurücksetzen, auch der
Betreiber nicht.

## Kann ich von Bitwarden, LastPass oder 1Password umziehen? { #kann-ich-von-bitwarden-lastpass-oder-1password-umziehen }

Ja, auch von KeePass, Team Password Manager, Passbolt und den Browsern. Der Export wird auf deinem
Gerät gelesen und nie hochgeladen ([Import und Export](import-export.md)).

## Brauche ich einen Anmeldedienst wie Keycloak? { #brauche-ich-einen-anmeldedienst-wie-keycloak }

Nein. OpenID Connect ist ein Zusatz für Firmen, die schon einen haben; entsperrt wird weiter mit
deiner Passphrase ([Anmeldedienst](anmeldedienst.md)).

## Füllt die Extension Passwörter von selbst aus? { #fullt-die-extension-passworter-von-selbst-aus }

Nein, erst nach deinem Klick, nur auf dem exakten Host und nie in fremde iFrames
([Browser-Extension](extension.md)).

## Gibt es eine App fürs Handy? { #gibt-es-eine-app-furs-handy }

Die Web-App lässt sich heute schon installieren. Die App für Android verbindet sich mit deinem
Server, synchronisiert live und füllt in anderen Apps aus, ist aber noch auf keinem Gerät
erprobt; der Code für iOS liegt bereit und wird auf einem Mac gebaut ([Handy und App](handy.md)).

## Kann ich Kennwort ausprobieren, ohne etwas zu installieren? { #kann-ich-kennwort-ausprobieren-ohne-etwas-zu-installieren }

Ja, in der <a href="/demo/">Demo</a> mit den Testdaten von „Weber Haustechnik“. Sie läuft nur im
Browser; gib dort keine echten Passwörter ein.
