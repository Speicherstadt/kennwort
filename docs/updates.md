---
title: Updates
description: >-
  Kennwort aktualisieren und zurück auf die alte Version: feste Versionen des Images auf ghcr.io,
  die Kopie vor jeder Migration, der Update-Hinweis für Inhaber und Admins und wie ein Release
  entsteht.
---

# Updates { #updates }

## Aktualisieren { #aktualisieren }

Die Beispiele nennen eine feste Version des Images, nie `latest`: Ein Update geschieht, wenn du die
Version anhebst, nicht von selbst.

1. Die Notizen des [Releases](https://github.com/Speicherstadt/kennwort/releases) lesen.
2. Ein [Backup](backup.md) machen und vom Server holen.
3. Die neue Version eintragen und starten:

    ```sh
    # Docker Compose: KENNWORT_VERSION=1.2.3 in .env, dann
    docker compose pull && docker compose up -d

    # Podman Quadlet: Image=ghcr.io/speicherstadt/kennwort:1.2.3 in
    # /etc/containers/systemd/kennwort.container, dann
    systemctl daemon-reload && systemctl restart kennwort
    ```

4. Prüfen, dass der Server läuft: `docker compose ps` oder `podman ps` zeigt `healthy`.

Der Server migriert die Datenbank beim Start. Bringt die neue Version Migrationen mit, schreibt er
vorher (ab 0.2.0) selbst eine Kopie des alten Stands neben die Datenbank,
`/data/kennwort.db.before-migration-<zeit>`, so geprüft wie ein Backup und nur für den Besitzer
lesbar; die letzten drei bleiben liegen. Den Namen nennt das Log in der Zeile
`database copied before migrating`. Lässt sich die Kopie nicht schreiben, etwa weil der Platz
fehlt, migriert er nicht und beendet sich mit einer Meldung; die Datenbank bleibt, wie sie war. Das
Volume braucht also freien Platz in der Größe der Datenbank, auf Dauer für bis zu drei Kopien. Die
Kopie liegt im selben Volume und ersetzt deshalb das Backup aus Schritt 2 nicht.

Die Web-App aktualisiert sich danach von selbst, aber nur über das signierte Release-Manifest: Der
Service Worker nimmt eine neue Version nur mit gültiger Signatur, passenden Hashes und höherer
Folgenummer an ([Sicherheitsdesign](sicherheitsdesign.md#p-16-ausgelieferter-code)). Ein
Server kann so keine ältere, signierte Version mit einer bekannten Lücke zurückspielen.

## Zurück auf die alte Version { #zuruck-auf-die-alte-version }

Eine ältere Version (ab 0.2.0) startet nicht auf einer Datenbank, die eine neuere migriert hat: Sie
beendet sich mit `the database was migrated by a newer Kennwort` und nennt die Version, die die
Datenbank braucht. Zurück geht es deshalb nur mit dem Stand von vor dem Update. Was seit dem Update
gespeichert wurde, ist danach weg ([was die Geräte dann zeigen](backup.md#wiederherstellen)).

1. Den Server stoppen: `docker compose stop kennwort` oder `systemctl stop kennwort-caddy kennwort`.
2. Die alte Version wieder eintragen (`KENNWORT_VERSION` in `.env` oder `Image=` in der Unit, dann
   `systemctl daemon-reload`).
3. Den alten Stand zurückspielen, mit der alten Version; `<zeit>` steht im Log des Updates:

    ```sh
    # Docker Compose
    docker compose logs kennwort | grep "copied before migrating"
    docker compose run --rm kennwort restore /data/kennwort.db.before-migration-<zeit>

    # Podman Quadlet
    journalctl -u kennwort | grep "copied before migrating"
    podman run --rm -v kennwort-data:/data ghcr.io/speicherstadt/kennwort:1.2.2 \
      restore /data/kennwort.db.before-migration-<zeit>
    ```

    Gab es beim Update keine Migration, gibt es keine Kopie und nichts zurückzuspielen: Die alte
    Version startet dann wieder. Statt der Kopie geht auch das Backup aus Schritt 2
    ([Wiederherstellen](backup.md#wiederherstellen)).

4. Starten: `docker compose up -d` oder `systemctl start kennwort-caddy`.

`restore` legt die neuere Datenbank als `kennwort.db.replaced-<zeit>` daneben, statt sie zu
löschen, und nimmt selbst kein Backup einer neueren Version an.

## Tags des Images { #tags-des-images }

| Tag | Inhalt |
| --- | --- |
| `x.y.z` | genau dieses Release |
| `x.y` | das neueste Release von x.y, also mit Fehlerbehebungen |
| `latest` | das neueste Release |
| `x.y.z-rc.N`, `next` | Vorabversionen; `latest` bleibt dabei |

## Der Update-Hinweis { #der-update-hinweis }

Erscheint ein neueres Release, bekommen Inhaber und Admins jeder Firma auf dem Server einmal die
Mitteilung „Eine neuere Version von Kennwort ist erschienen“, in der Glocke und, wo eingeschaltet,
als Push ([Mitteilungen](mitteilungen.md)). Mitglieder bekommen sie nicht.

Dafür fragt der Server zehn Minuten nach dem Start und dann einmal am Tag:

```text
GET https://api.github.com/repos/Speicherstadt/kennwort/releases/latest
Accept: application/vnd.github+json
User-Agent: Kennwort
```

- **Nichts weiter**: kein Cookie, kein Token, keine Version, kein Hostname, keine Zahl von Firmen
  oder Konten. GitHub sieht die Adresse des Servers und dass dort Kennwort läuft, nicht die der
  Personen: Die Browser fragen nie selbst, die CSP bleibt bei `connect-src 'self'`.
- **Fester Host**: Die Adresse steht im Code, und der Server folgt keiner Weiterleitung; eine Antwort
  kommt von `api.github.com` oder gar nicht. Gelesen wird nur `tag_name` als `vX.Y.Z`, höchstens
  256 KiB, nach 10 Sekunden ist Schluss. Vorabversionen und Entwürfe liefert GitHub hier nicht.
- **Nur ein Hinweis**: Installiert wird nichts. Wer die Antwort fälscht, erreicht höchstens eine
  überflüssige Mitteilung; ein Update der Web-App muss trotzdem signiert sein.
- **Einmal je Release**: Die zuletzt gemeldete Version steht in der Datenbank; ein Neustart meldet
  nichts doppelt.

Abschalten, etwa wenn der Server keine Verbindung nach außen haben soll:

```sh
KENNWORT_UPDATE_CHECK=false
```

Dann fragt der Server nie; Releases findest du unter
[GitHub Releases](https://github.com/Speicherstadt/kennwort/releases), dort gibt es auch einen
Atom-Feed.

## Wie ein Release entsteht { #wie-ein-release-entsteht }

Ein Release startest du unter **Actions → Bump version → Run workflow** mit `patch`, `minor` oder
`major` (Release Candidates mit `preminor` und danach `prerelease`). Der Workflow hebt die Version in
`package.json`, setzt das Tag `vX.Y.Z` mit dem Deploy Key und startet damit
`.github/workflows/release.yml` (nach dem Muster von firsttris/workflows); Server und Extension lesen
ihre Version aus derselben `package.json`:

1. CI läuft noch einmal vollständig; das Tag muss zur Version in `package.json` passen.
2. Aus der Geschichte des Commits kommt die Folgenummer des Releases (deshalb holt der Workflow die
   ganze Geschichte), und alles wird damit gebaut: die Web-App mit `release.json` und `release.sig`,
   zweimal gebaut und verglichen, der Server für Linux x64 und arm64, die
   [Kommandozeile](cli.md) für Linux, macOS und Windows, dazu `SHA256SUMS`.
3. Das Image entsteht je Plattform auf einem eigenen Runner (arm64 nativ) und geht nach
   `ghcr.io/speicherstadt/kennwort`. Vorher baut der Workflow die Web-App im Image und vergleicht
   `release.json` und `release.sig` Byte für Byte mit den Release-Dateien. Jedes Plattform-Image
   bekommt beim Bauen eine Stückliste (SBOM).
4. Die Plattform-Images werden zu einem Manifest verbunden, das auch nach Docker Hub
   (`tristanteu/kennwort`) geht. Für dessen Digest stellt der Workflow eine signierte
   Build-Provenance aus: [Ein Release prüfen](#ein-release-pruefen).
5. Das GitHub-Release bekommt alle Dateien und die Notizen seit dem letzten Release.
6. Nach einer fertigen Version (kein Release Candidate) hebt ein Pull Request die Version an, die
   die Beispiele installieren: in `docker/compose.yaml`, `docker/quadlet/kennwort.container` und
   `docker/kennwort.env.example`. Ein Test hält die drei gleich und lässt sie der Version in
   `package.json` nie vorauslaufen; der Bump-Workflow hebt sie nicht an.

Bis die echten Signatur-Schlüssel erzeugt sind, signiert der Workflow die Web-App mit dem
Test-Schlüssel, und das Release sagt das. Die Schlüssel erzeugt und verwahrt ein Mensch; das ist
eine Bedingung für Version 1.0
([Bauliste](https://github.com/Speicherstadt/kennwort/blob/main/BAULISTE.md), „Schritte für
Menschen“).

Was die Workflows dieses Repositorys aufrufen, ist festgenagelt: Jede Action und jeder
wiederverwendete Workflow steht mit dem vollen Commit da, jedes Image mit seinem Digest (die
Basis-Images und BuildKit, das die Images baut), und `bun run lint` scheitert an einem Tag. Renovate
schlägt neue Stände vor; an den Workflows mergt es nichts selbst. Innerhalb der wiederverwendeten
Workflows (Werkbank, `firsttris/workflows`) stehen die Actions noch per Tag.

## Ein Release prüfen { #ein-release-pruefen }

Drei Dinge lassen sich prüfen, ohne dem Server zu vertrauen, auf dem Kennwort läuft.

**Wo das Image gebaut wurde.** Releases nach 0.2.0-rc.1 tragen eine signierte Build-Provenance
(SLSA, über GitHubs Artifact Attestations und Sigstore, ohne langlebigen Schlüssel). Sie bindet den
Digest des Images an dieses Repository, den Workflow `release.yml` und den Commit des Tags. Mit der
[GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify oci://ghcr.io/speicherstadt/kennwort:1.2.3 --repo Speicherstadt/kennwort
```

Mit `--source-ref refs/tags/v1.2.3` verlangt die Prüfung zusätzlich genau dieses Tag. Das Image
auf Docker Hub hat denselben Digest und besteht dieselbe Prüfung
(`oci://docker.io/tristanteu/kennwort:1.2.3`). Die Provenance sagt, woraus und wo das Image gebaut
wurde, nicht, dass der Quelltext fehlerfrei ist.

**Was im Image steckt.** Die Stückliste (SBOM, SPDX) liegt als Attestierung neben dem Image, je
Plattform: ein Dokument für das Image selbst und ein weiteres für die Bau-Stufe, in der Server und
Web-App entstehen.

```sh
# das Image
docker buildx imagetools inspect ghcr.io/speicherstadt/kennwort:1.2.3 \
  --format '{{ json (index .SBOM "linux/amd64").SPDX }}'
# die Bau-Stufe
docker buildx imagetools inspect ghcr.io/speicherstadt/kennwort:1.2.3 \
  --format '{{ json (index .SBOM "linux/amd64").AdditionalSPDXs }}'
```

Die Stückliste ist nicht einzeln signiert; sie gehört zum Manifest, dessen Digest die Provenance
nennt. Was der Server zur Laufzeit an Paketen enthält, steht verbindlich in `bun.lock` des Commits.

**Dass die Web-App aus dem Quelltext stammt.** Der Build ist reproduzierbar, jeder kann ihn
nachbauen und mit `release.json` vergleichen:
[Nachbauen und vergleichen](sicherheitsdesign.md#nachbauen-und-vergleichen-k-408). Die übrigen
Release-Dateien prüfst du mit `sha256sum -c SHA256SUMS`.
