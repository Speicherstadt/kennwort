---
title: "Dokumentation: selbst gehosteter Passwortmanager"
description: >-
  Alle Anleitungen zu Kennwort nach Aufgabe: Server installieren und sichern, Team verwalten, Apps
  und Extension nutzen und die Sicherheit prüfen.
---

# Kennwort – die Dokumentation { #kennwort-alle-funktionen-im-detail }

Alles über den selbst gehosteten, Ende-zu-Ende-verschlüsselten Passwortmanager für kleine Betriebe, nach Aufgabe sortiert. Neu hier? [Installiere Kennwort](../installation.md) oder <a href="/demo/">probiere die Demo aus</a>.

Die verlinkten Anleitungen gibt es zurzeit nur auf Englisch.

!!! warning "Beta: zum Ausprobieren, noch nicht extern geprüft"
    Kennwort fehlt noch ein externes Audit. Die Android-App ist eine Alpha ohne Release und auf keinem Gerät erprobt; der Code für iOS liegt bereit, eine iOS-App gibt es aber noch nicht.

    Bitte verlass dich noch nicht für echte Passwörter darauf; wenn du es schon tust, behalte eine zweite Kopie.

## Einrichten und betreiben { #installation }

<div class="grid cards" markdown>

- **[Installieren](../installation.md)**

    ---

    Ein Container mit Caddy davor für TLS, mit Docker Compose oder Podman Quadlet.

    [Updates](../updates.md) · [Single Sign-on](../anmeldedienst.md)

- **[Sichern und überwachen](../backup.md)**

    ---

    Automatische Backups, Wiederherstellung und Warnungen bei Angriffen auf die Anmeldung.

    [Wiederherstellen](../restore.md) · [Status und Sicherheitsprotokoll](../monitoring.md)

- **[Team verwalten](../team.md)**

    ---

    Leute einladen, Rollen vergeben, Leute wieder entfernen.

    [Verwaltung](../verwaltung.md) · [Protokoll](../audit-log.md)

</div>

## Kennwort im Alltag { #was-kennwort-kann }

<div class="grid cards" markdown>

- **[Konto und Geräte](../konto.md)**

    ---

    Eine Firma anlegen oder eine Einladung annehmen, entsperren, Geräte verbinden.

    [Geräte und Sperren](../devices.md) · [Passphrase und Wiederherstellung](../passphrase.md) · [Notfallzugriff](../emergency-access.md)

- **[Tresore und Einträge](../eintraege.md)**

    ---

    Logins, Notizen, WLAN, Karten, Schlüssel, Einmal-Codes, Passkeys und Dateien.

    [Tresore](../tresore.md) · [Arten von Einträgen](../entry-contents.md) · [Teilen und wiederherstellen](../entry-sharing.md) · [Passwörter verbessern](../passwords.md)

- **[Browser-Extension](../extension.md)**

    ---

    Auf Klick ausfüllen, neue Logins speichern, vor Phishing gewarnt werden.

    [Speichern und Passkeys](../extension-saving.md) · [Gespeicherte Daten](../extension-security.md)

- **[Handy und Kommandozeile](../handy.md)**

    ---

    Die Web-App auf dem Handy, die Android-App (noch ohne Release), `kennwort` im Terminal.

    [Kommandozeile](../cli.md) · [Geheimnisse für Programme](../cli-run.md)

- **[Umziehen und exportieren](../import-export.md)**

    ---

    Aus anderen Passwortmanagern importieren, einen Tresor exportieren.

    [Formate](../import-formats.md) · [KeePass und Bitwarden](../import-files.md)

- **[Weitergeben und im Blick behalten](../einmal-links.md)**

    ---

    Einmal-Links für Externe, Sicherheits-Übersicht, Mitteilungen.

    [Sicherheits-Übersicht](../sicherheit.md) · [Mitteilungen](../mitteilungen.md) · [Handwerk und IT-Dienstleister](../handwerk.md)

</div>

## Die Sicherheit prüfen { #was-kennwort-verspricht }

Kennwort ist für den Fall gebaut, dass der Server selbst angegriffen wird. Das gilt, solange auf deinem Gerät echter Kennwort-Code läuft; die Web-App selbst kommt vom Server ([Grenzen](../kryptografie.md#grenzen)).

- **Der Server kann deine Einträge nicht lesen.** Verschlüsselt wird auf deinem Gerät, mit XChaCha20-Poly1305, X25519 und ML-KEM-768 gegen künftige Quantencomputer, Ed25519 und Argon2id.
- **Die Schlüssel bleiben bei dir.** Passphrase und Schlüssel verlassen das Gerät nie. Was der Server lesen kann, steht unter [Datenschutz](../datenschutz.md).
- **Niemand bekommt heimlich Zugriff.** Jede Mitgliedschaft ist unterschrieben, und jeder verschlüsselte Inhalt ist an seinen Eintrag, Tresor und seine Version gebunden; dein Gerät prüft beides.
- **Angriffe laufen als Tests.** Alle 27 Angriffe eines Katalogs, der auf der ETH-Studie zu Passwortmanagern mit bösartigem Server beruht, laufen als Tests.
- **Updates nur signiert.** Die installierte Web-App nimmt nur signierte Updates an. Ein bösartiger Server kann trotzdem den Service Worker austauschen, der sie prüft ([Grenzen](../kryptografie.md#grenzen)).
- **Ausfüllen nur nach einem Klick**, nur auf dem exakten Host und nie in fremde iFrames.
- **Offen und prüfbar.** Quellcode unter AGPL-3.0, reproduzierbare Builds, eine Handvoll Abhängigkeiten im Client.

<div class="grid cards" markdown>

- **[Sicherheitsdesign](../sicherheitsdesign.md)**

    ---

    Bedrohungsmodell, Schlüsselhierarchie, jedes Format und Protokoll.

    [Kryptografie](../kryptografie.md) · [Für Prüfer](../pruefung.md) · [Datenschutz](../datenschutz.md)

- **[Entwickeln](../entwicklung.md)**

    ---

    Aufbau, Code-Stil und wie man mitmacht.

    [Mitwirken](../mitwirken.md) · [Extension](../extension-development.md) · [Handy-App](../handy-development.md) · [Lasttest](../lasttest.md)

</div>

## Sich zurechtfinden { #rundgang }

Am Rechner zeigt die Web-App Liste und Eintrag nebeneinander. Den Tresor wählst du in der Seitenleiste (zuerst dein
persönlicher, dann die geteilten mit der Zahl ihrer Personen) oder, in schmaleren Fenstern, über der Liste. Am
Handy siehst du einen Bildschirm nach dem anderen, mit der Tab-Leiste unten.

Die Navigation hat fünf Punkte: Einträge, Generator, Einmal-Links, Team (Mitglieder und Tresore auf einer eigenen
Seite) und Einstellungen. Die Glocke öffnet die Mitteilungen. Am Rechner stehen **Sperren** (Strg+L) und dein Konto
unten am Rand, am Handy ist das Schloss oben rechts ([Handy und App](../handy.md)).

Die Extension öffnet ein Popup mit den Treffern für die Seite und legt ein Menü unter Login-Felder. Am schnellsten
siehst du das in der <a href="/demo/">Demo</a>.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/screenshots/de/entry-desktop-dark.webp">
  <img src="../assets/screenshots/de/entry-desktop-light.webp" alt="Weber Haustechnik in Kennwort: Liste der Einträge, daneben der Eintrag Sparkasse" width="800">
</picture>

??? tip "Über die Demo"
    Die [Demo](https://kennwort.app/demo/) zeigt die Web-App mit der Beispielfirma „Weber Haustechnik“ (Jonas,
    Anna, Sandra, Max, Tim und Lea). Sie läuft ganz in deinem Browser: Ein Ersatz für den Server hält die
    verschlüsselten Daten nur im Speicher des Tabs, beim Neuladen beginnt alles von vorn, und die Seite darf keinen
    Server erreichen (CSP `connect-src 'none'`).

    Die Verschlüsselung ist dieselbe wie in der echten App, auch Argon2id mit den festen Parametern; deshalb dauert
    das Entsperren ein, zwei Sekunden. Die Passphrase steht oben auf der Seite und ist absichtlich schwach.

    Entsperren kann nur Jonas; Anna, Sandra, Max und Tim sind bestätigte Mitglieder, Lea wartet auf die
    Bestätigung, und ihre Passphrasen kennt niemand. Gib dort keine echten Passwörter ein.

## Fragen { #fragen }

Kosten, Umzug, eine vergessene Passphrase: Die Antworten stehen in der [FAQ](../faq.md).
