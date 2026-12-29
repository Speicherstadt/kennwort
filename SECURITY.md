# Sicherheit

## Unterstützte Versionen

Sicherheitsfixes gibt es nur für das neueste Release. Bitte vor einer Meldung auf die neueste Version aktualisieren.

| Version | Unterstützt |
| --- | --- |
| [neuestes Release](https://github.com/Speicherstadt/kennwort/releases/latest) | ja |
| ältere Releases | nein |

## Eine Lücke melden

Der Weg hängt davon ab, wie schwer die Lücke ist. Bitte nie als öffentliches Issue.

- **Schwere Lücken bitte privat melden:**
  [Security › Report a vulnerability](https://github.com/Speicherstadt/kennwort/security/advisories/new).
  Schwer heißt: die Lücke ist ohne Anmeldung ausnutzbar, öffnet, ändert oder löscht fremde
  Daten, öffnet Geheimnisse oder Rechte, die man nicht hat, führt fremden Code aus (auch im Browser anderer) oder leitet
  Geld um.
  Am meisten hilft ein fertiger Fix mit Test, etwa als Patch in der Meldung.
- **Alles andere bitte gleich beheben:** als gewöhnlicher Pull Request mit Test und Fix. Titel und Beschreibung sagen,
  was jetzt gilt, nicht wie der Angriff geht.
- **Unsicher, oder du kannst es nicht selbst beheben?** Dann privat melden, wir klären den Weg.

Eine gute private Meldung nennt die Version, den betroffenen Teil (Server, Web-App, Extension, App, CLI), wie sich das
Problem nachstellen lässt und was ein Angreifer damit erreicht. Keine echten Passwörter, Exportdateien oder Schlüssel
mitschicken. Wir bestätigen die Meldung und veröffentlichen das Security Advisory mit dem Release, das die Lücke
behebt.

Kennwort ist dafür gebaut, auch einem bösartigen Server standzuhalten. Besonders wichtig sind deshalb:

- alles, womit der Server oder ein Angreifer im Netz Klartext, Schlüssel oder Passphrasen erfährt;
- Wege, jemandem ohne gültige Signatur eines Verwalters Zugriff auf einen Tresor zu verschaffen;
- vertauschte, alte oder unterschobene verschlüsselte Daten und Schlüssel, die der Client nicht erkennt;
- Ausfüllen durch die Extension auf einer fremden Seite, in einem fremden Frame oder ohne Klick;
- Lücken in Anmeldung, Rechten, Wiederherstellung und Notfallzugriff.

Probleme in Bun, Caddy, den `@noble`-Bibliotheken oder anderen eingebundenen Programmen gehören zu diesen
Projekten; macht erst die Art, wie Kennwort sie einsetzt, sie ausnutzbar, bitte hier melden.

## Abhängigkeiten aktuell halten

Die Abhängigkeiten hält [Renovate](https://github.com/apps/renovate) aktuell, mit den gemeinsamen Einstellungen aus
[firsttris/workflows](https://github.com/firsttris/workflows/blob/main/renovate/default.json5). Jedes Update kommt
als Pull Request und läuft durch die ganze CI. Ein neues Release übernimmt Renovate erst nach einigen Tagen; CI und
Images installieren mit `bun install --frozen-lockfile` genau die Versionen aus `bun.lock`. Neue
Laufzeit-Abhängigkeiten im Client brauchen einen Eintrag mit Begründung in der Liste erlaubter Pakete.

Die Workflows nennen jede Action und jeden wiederverwendeten Workflow mit dem vollen Commit, Dockerfile, Compose und
Quadlet jedes fremde Image mit seinem Digest; `bun run lint` scheitert an einem Tag. Updates an den Workflows mergt
Renovate nie selbst. Release-Images nach 0.2.0-rc.1 tragen eine signierte Build-Provenance und eine Stückliste
(SBOM), siehe [Ein Release prüfen](https://kennwort.app/updates.html#ein-release-pruefen).
