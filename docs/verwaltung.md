---
title: Verwaltung
description: >-
  Kennwort für Inhaber und Admins: Mitglieder, Rollen, Firmen-Richtlinien, Tresore, Audit-Log,
  Sicherheitsbericht, die Grenzen des Servers und sein Betrieb.
---

# Verwaltung

Diese Seite ist der Überblick für Inhaber und Admins: was es zu verwalten gibt und wo es steht.
Jede Änderung an Mitgliedschaften unterschreibt ein Gerät; der Server speichert sie nur und kann
niemandem heimlich Zugriff geben.

## Mitglieder und Rollen

| Aufgabe | Wer | Wo |
| --- | --- | --- |
| Jemanden einladen und bestätigen | Inhaber, Admin | [Mitglieder einladen](konto.md#mitglieder-einladen) |
| Rolle ändern (Inhaber, Admin, Mitarbeiter) | Inhaber | [Rollen](konto.md#rollen) |
| Jemanden aus der Firma entfernen | Inhaber, Admin | [Austritt aus der Firma](konto.md#austritt-aus-der-firma) |
| Neuen Firmenschlüssel anlegen | Inhaber, Admin | [Neuer Firmenschlüssel](konto.md#neuer-firmenschlussel) |
| Neue Personen über den Anmeldedienst aufnehmen | Inhaber, Admin | [Anmeldedienst](anmeldedienst.md#neue-personen-aufnehmen) |

## Firmen-Richtlinien

Unter **Team → Mitglieder → Firmen-Richtlinien** legt ein Inhaber fest, was für alle gilt:
die Zeit bis zum automatischen Sperren ([Automatisch sperren](konto.md#automatisch-sperren)) und
die Firmen-Recovery ([Firmen-Recovery](konto.md#firmen-recovery)). Die Richtlinien sind mit dem
Firmenschlüssel unterschrieben; der Server kann sie nicht ändern.

## Tresore

Tresore ordnen die Zugänge. Wer einen Tresor verwaltet, gibt Personen direkt Zugriff – auch
mehreren auf einmal oder auf Zeit –, beantwortet Zugriffsanfragen und nimmt Personen wieder heraus;
danach wechselt Kennwort den Tresor-Schlüssel und setzt alles, was die Person lesen konnte, auf
„Zum Ändern“. Mehr unter [Tresore](tresore.md) und [Team](team.md).

## Nachvollziehen und prüfen

- **Audit-Log**: wer wann was getan hat, als Hash-Kette, die sich nicht stellenweise ändern lässt;
  Exporte, Einmal-Links und Wiederherstellungen stehen darin.
- **Sicherheits-Übersicht und Monatsbericht**: schwache, mehrfach verwendete und geleakte
  Passwörter, für Inhaber und Admins jeden Monat als Bericht ([Sicherheits-Übersicht](sicherheit.md)).
- **Export**: Inhaber und Admins exportieren Tresore verschlüsselt, als KeePass-Datei oder CSV
  ([Import und Export](import-export.md)).

## Grenzen

Der Server nimmt und speichert nicht beliebig viel. So kann ein einzelnes Konto, oder wer eine
Sitzung gestohlen hat, weder den Arbeitsspeicher noch die Platte für alle Firmen des Servers füllen.

Fest sind:

- **Anfragen**: höchstens 2 MiB je Anfrage, auf jeder Route und auch ohne Anmeldung. Mehr lehnt der
  Server mit `413` ab, ohne es zu lesen; `docker/Caddyfile` lehnt dasselbe schon davor ab.
- **Einträge**: höchstens 1 MiB je Version eines Eintrags, so wie sie übertragen wird. Dateien
  gehören nicht in einen Eintrag.
- **Schlüssel erneuern**: Wer seine Konto-Schlüssel erneuert ([Schlüssel erneuern](konto.md#schlussel-erneuern)), schickt
  alle seine Tresor-Schlüssel in einer Anfrage, einen je Tresor und Schlüsselwechsel. In 2 MiB passen
  rund 1 200 davon.
- **Audit-Log lesen**: `GET /api/audit` antwortet in Seiten von höchstens 500 Ereignissen;
  `next` nennt die Folgenummer für `?after=`, `null` nach der letzten Seite.
- **Anmeldung**: Abgelaufene Anmelde-Anfragen und Fehlversuche, die für die Sperre nicht mehr zählen,
  löscht der Server beim Start und danach jede Stunde.

Einstellbar je Server, als Umgebungsvariable ([Installation](installation.md#einstellungen)):

| Grenze | Einstellung | Standard |
| --- | --- | --- |
| Tresore je Firma | `KENNWORT_LIMIT_VAULTS` | 1 000 |
| Tresore, die ein Konto angelegt hat | `KENNWORT_LIMIT_VAULTS_PER_ACCOUNT` | 200 |
| Versionen je Eintrag | `KENNWORT_LIMIT_VERSIONS` | 1 000 |
| Speicher für Einträge je Firma, in MiB | `KENNWORT_LIMIT_STORAGE_MB` | 1 024 |
| Audit-Ereignisse, die ein Konto selbst unterschreibt, je 24 Stunden | `KENNWORT_LIMIT_AUDIT_EVENTS` | 1 000 |

Jede Grenze ist eine ganze Zahl ab 1. Der Speicher zählt die Chiffretexte und Unterschriften aller
Versionen aller Einträge der Firma. Der persönliche Tresor jedes Mitglieds zählt zu den Tresoren.

Ist eine Grenze erreicht, lehnt der Server ab, und die App sagt, welche es ist: beim Speichern
eines Eintrags (zu groß, zu viele Versionen, Speicher voll) und beim Anlegen eines Tresors. Ein
abgelehnter Eintrag bleibt auf dem Gerät und wird gespeichert, sobald wieder Platz ist. Der Server
löscht von sich aus keine Version: Platz entsteht erst, wenn du die Grenze anhebst und den Server
neu startest. Ein Eintrag, der seine höchste Zahl an Versionen erreicht hat, lässt sich nicht mehr
ändern; lege ihn dann neu an.

## Den Server betreiben

[Installation](installation.md), [Backups](backup.md) und [Updates](updates.md) beschreiben den
Betrieb. Erscheint ein neues Release, bekommen Inhaber und Admins eine Mitteilung in der App.
Wer Daten zu einer Person herausgeben oder löschen muss, findet das unter
[Datenschutz](datenschutz.md).
