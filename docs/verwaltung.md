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
  Server mit `413` ab; mit `docker/Caddyfile` reicht schon Caddy nicht mehr weiter.
- **Einträge**: höchstens 1 MiB je Version eines Eintrags, gemessen an der Anfrage, wie sie
  übertragen wird; der verschlüsselte Inhalt selbst darf damit rund 780 KB haben. Dateien gehören
  nicht in einen Eintrag.
- **Audit-Ereignisse**, die ein Konto selbst unterschreibt (Export, Recovery, Schlüsselwechsel,
  Notfallzugriff): höchstens 1 000 je Konto in 24 Stunden.
- **Schlüssel erneuern**: Wer seine Konto-Schlüssel erneuert ([Schlüssel erneuern](konto.md#schlussel-erneuern)), schickt
  alle seine Tresor-Schlüssel in einer Anfrage, einen je Tresor und Schlüsselwechsel. In 2 MiB passen
  rund 1 200 davon.
- **Audit-Log lesen**: `GET /api/audit` antwortet in Seiten von höchstens 500 Ereignissen;
  `next` nennt die Folgenummer für `?from=`, `null` nach der letzten Seite.
- **Anmeldung**: Abgelaufene Anmelde-Anfragen und Fehlversuche, die für die Sperre nicht mehr zählen,
  löscht der Server beim Start und danach jede Stunde.

Einstellbar je Server, als Umgebungsvariable ([Installation](installation.md#einstellungen)):

| Grenze | Einstellung | Standard |
| --- | --- | --- |
| Tresore je Firma | `KENNWORT_LIMIT_VAULTS` | 1 000 |
| Tresore, die ein Konto angelegt hat | `KENNWORT_LIMIT_VAULTS_PER_ACCOUNT` | 200 |
| Versionen je Eintrag | `KENNWORT_LIMIT_VERSIONS` | 1 000 |
| Speicher für Einträge je Firma, in MiB | `KENNWORT_LIMIT_STORAGE_MB` | 1 024 |

Jede Grenze ist eine ganze Zahl ab 1. Der Speicher zählt die Chiffretexte und Unterschriften aller
Versionen aller Einträge der Firma. Der persönliche Tresor jedes Mitglieds zählt zu den Tresoren.

Ist eine Grenze erreicht, lehnt der Server ab, und die App sagt, welche es ist: beim Speichern
eines Eintrags (zu groß, zu viele Versionen, Speicher voll) und beim Anlegen eines Tresors. Bei vollem Speicher bleibt eine abgelehnte Änderung auf dem Gerät
und wird gespeichert, sobald wieder Platz ist. Der Server löscht von sich aus keine Version: Platz
entsteht erst, wenn du die Grenze anhebst und den Server neu startest. Ein Eintrag, der seine
höchste Zahl an Versionen erreicht hat, lässt sich nicht mehr ändern; lege ihn dann neu an.

Eine Ausnahme macht der Schlüsselwechsel: Verlässt jemand einen Tresor, schreibt Kennwort jeden
Eintrag unter dem neuen Schlüssel neu ([Team](team.md)). Diese eine neue Version je Eintrag nimmt
der Server auch über der Versions- und der Speicher-Grenze an und zählt sie mit, bis die Firma das
Doppelte ihrer Speicher-Grenze belegt. Sicherheit geht hier vor: Kein Eintrag bleibt wegen einer
vollen Grenze mit dem alten Schlüssel lesbar. Die Decke braucht es, weil sich ein Schlüssel
beliebig oft wechseln lässt; über ihr sagt die App „Speicher voll“, und der Eintrag bleibt mit dem
alten Schlüssel lesbar, bis du die Grenze anhebst.

Der Speicher gilt für die Firma als Ganzes: Ein einzelnes Mitglied mit Schreibrecht, oder wer
dessen Sitzung gestohlen hat, kann ihn ausschöpfen. Danach speichert in der Firma niemand mehr, bis
du die Grenze anhebst.

## Den Server betreiben

[Installation](installation.md), [Backups](backup.md) und [Updates](updates.md) beschreiben den
Betrieb. Erscheint ein neues Release, bekommen Inhaber und Admins eine Mitteilung in der App.
Wer Daten zu einer Person herausgeben oder löschen muss, findet das unter
[Datenschutz](datenschutz.md).

Der Server läuft als **ein Prozess mit einer Datenbank**: Die Live-Verbindungen der Geräte und die
Zähler der Anmelde-Limits liegen in seinem Speicher. Zwei Server auf derselben Datenbank oder
mehrere Instanzen hinter einem Lastverteiler sind nicht vorgesehen. Auf `docker stop`, `systemctl
stop` und Strg+C (SIGTERM, SIGINT) beendet er sich sofort und sauber: Er schließt die offenen
Verbindungen und schreibt alles in die Datenbank-Datei zurück.

### Die Betreiber-Auskunft { #betreiber-auskunft }

`/health` sagt nur, ob der Server antwortet. Mehr erfährt, wer ihn betreibt: Version, Stand des
Schemas, Größe der Datenbank, freien Platz daneben, Zeitpunkt des letzten
[Backups](backup.md) und die Zahl der Firmen. Dafür setzt du ein eigenes Token aus mindestens
32 zufälligen Zeichen (nicht das Sitzungsgeheimnis), etwa mit `openssl rand -base64 48`, und
startest neu:

```sh
KENNWORT_OPERATOR_TOKEN=…
```

Dann auf dem Server:

```sh
docker compose exec kennwort /app/kennwort-server status    # Podman: podman exec kennwort …
```

```json
{
  "version": "1.2.3",
  "startedAt": "2026-12-11T08:00:00.000Z",
  "schema": { "applied": 29, "known": 29 },
  "database": { "bytes": 1437696, "freeBytes": 62741278720 },
  "lastBackupAt": "2026-12-10T03:00:00.000Z",
  "companies": 2
}
```

Weicht `schema.applied` von `known` ab, passt die Datenbank nicht zur Version des Servers
([Updates](updates.md)); `lastBackupAt` ist `null`, solange nie ein `backup` lief. Der Befehl fragt
`GET /operator/status` auf dem Server selbst mit dem Token als `Authorization: Bearer …`; ein
Monitoring im selben Container-Netz kann das genauso.

- **Ohne Token keine Auskunft.** Ohne die Einstellung gibt es den Pfad nicht (404), mit falschem
  oder fehlendem Token antwortet er 401. Woher eine Anfrage zu kommen behauptet, zählt nicht: weder
  die Adresse der Gegenstelle noch `Host` oder ein `Forwarded`-Header.
- **Nicht von außen.** Das mitgelieferte Caddyfile reicht `/operator` nicht durch, und der Server
  beantwortet keine Anfrage, die ein Proxy weitergereicht hat (`Forwarded`, `X-Forwarded-*`,
  `X-Real-IP`, `Via`), auch nicht mit Token. `kennwort-server status` folgt keiner Weiterleitung und
  fragt gar nicht erst, wenn für den Container ein Proxy eingestellt ist (`HTTP_PROXY`,
  `ALL_PROXY`), der `127.0.0.1` nicht über `NO_PROXY` ausnimmt (sind `NO_PROXY` und `no_proxy`
  beide gesetzt, in beiden). Das Token verlässt den Server so nicht.
- **Keine Geheimnisse, keine Namen.** Die Antwort enthält nur die Felder oben; das Token steht
  in keinem Log.
