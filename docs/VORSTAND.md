# Für den Vorstand: was die Website von euch braucht

Dinge, die nur der Vorstand erledigen oder entscheiden kann. Wenn etwas erledigt ist: Datum dazu und abhaken. Neue Punkte unten anhängen, mit Datum und woher sie kommen.

Stand: 26.11.2026

## Spenden (Seite `/spenden`, Story S5.14)

- [ ] **PayPal einrichten** (26.11.2026)
  1. Geschäftskonto auf den Verein anlegen (paypal.com/de → Geschäftskonto), mit dem Spendenkonto als Bankverbindung.
  2. Beim PayPal-Support den ermäßigten Tarif für gemeinnützige Organisationen beantragen (Freistellungsbescheid nötig). Laut Ratgeberseiten rund 1,5 % + 0,35 € statt 2,49 % + 0,35 €; bitte bei PayPal bestätigen lassen.
  3. „Spenden-Button erstellen“ → den Link mit `hosted_button_id=…` kopieren.
  4. Im CMS: Seite „Spenden“ → Block „Spenden“ → Feld „PayPal-Link“ eintragen. Karte und QR-Code erscheinen dann von selbst.
- [ ] **betterplace.org einrichten** (26.11.2026)
  1. Organisation registrieren (betterplace.org → „Spenden sammeln“). Gebraucht werden Freistellungsbescheid, Satzung und Vereinsregisterauszug. Kostenlos, betterplace behält 2,8 % je Spende.
  2. Ein Projekt anlegen, z. B. „Maschinen & Material für die offene Werkstatt“, mit Fotos und Zielbetrag.
  3. Im CMS: Block „Spenden“ → Feld „betterplace-Link“ eintragen.
- [ ] **Wunschliste für Sachspenden** (26.11.2026): Die Liste auf `/spenden` („Das suchen wir“ und „Bitte nicht“) sind Beispiele. Bitte durch echte Wünsche ersetzen (im CMS, Seite „Spenden“).
- [ ] **Ansprechpartner bestätigen** (26.11.2026): Für Spendenquittungen und Sachspenden steht office@makerspacebonn.de auf der Seite. Stimmt das, oder soll es eine andere Adresse sein?

## Unterlagen

- [ ] **Freistellungsbescheid** (Nachweis der Gemeinnützigkeit) als PDF schicken (22.11.2026). Er war nie online, kommt unter „Satzung & Ordnungen“ auf `/verein` und wird für PayPal und betterplace gebraucht.
- [ ] **Aktuelle Satzung, Hausordnung, Beitragsordnung** als PDF (22.11.2026). Online sind noch die Fassungen von der alten Website.

## Vor dem Start der Website

- [ ] **Impressum und Datenschutzerklärung prüfen** und schriftlich bestätigen (Story S1.2 in `docs/BACKLOG.md`).
- [ ] **Abschnitt „Reichweitenmessung“ der Datenschutzerklärung bestätigen** (26.11.2026, S5.11): die Website zählt Aufrufe ohne Cookies und ohne Besucherdaten; der Text beschreibt, was gezählt wird und warum. Die Zahlen stehen im CMS unter „Statistik“.

## Datenschutzerklärung für den ganzen Verein (29.11.2026)

Die Seite `/datenschutz` wird die eine Datenschutzerklärung des Vereins. Zehn neue Abschnitte (unter neun Sprungmarken) liegen im CMS als **Entwurf** an der Seite „Datenschutz“; online ist weiter die bisherige Fassung. Andere Dienste verlinken die Abschnitte über feste Sprungmarken, die sich nicht mehr ändern dürfen:

| Abschnitt | Sprungmarke | Story | Quelle (msb-research) |
|---|---|---|---|
| Tickets und Anmeldungen zu Veranstaltungen | `/datenschutz#tickets` | S5.4 (vor dem Start Pflicht) | `datenschutz/pretix.md` |
| Mitgliedschaft und Mitgliederverwaltung | `/datenschutz#mitglieder` | S1.6 | `datenschutz/vereinsruhe.md` |
| Vereinskonto und Anmeldung | `/datenschutz#vereinskonto` | – | `datenschutz/kanidm.md` |
| Chat (Zulip) | `/datenschutz#zulip` | – | `datenschutz/zulip.md` |
| Discord | `/datenschutz#discord` | – | `datenschutz/discord.md` |
| Wiki | `/datenschutz#wiki` | – | `datenschutz/xwiki.md` |
| Videokonferenzen | `/datenschutz#videokonferenzen` | – | `datenschutz/videokonferenzen-umfragen.md` |
| Schließberechtigung und Öffnungszeiten | `/datenschutz#zutritt` | – | `datenschutz/zutritt.md`, `datenschutz/engel.md` |
| Inventar-App | `/datenschutz#inventar` | – | `datenschutz/inventar.md` (Text: `msb-inventory/docs/Datenschutz.md` §6, a7123dc) |

Im Entwurf stehen noch Markierungen: **[eckige Klammern]** sind offene Entscheidungen, **⚠ (6.x Nr. y)** heißt, der Satz stimmt erst, wenn der genannte Punkt aus Abschnitt 6 der Quelldatei umgesetzt ist. Beide müssen vor der Freigabe entschieden und aus dem Text entfernt sein.

- [ ] **Jeden Abschnitt prüfen und schriftlich freigeben**, danach im CMS veröffentlichen (wie S1.2).
- [ ] **Verantwortlicher:** Der bestehende Abschnitt sagt „Verantwortlich für die Datenverarbeitung *auf dieser Website*“. Wenn die Seite für alle Dienste gilt, sollte er das sagen.
- [ ] **Tickets (pretix)** – offen laut `pretix.md` Abschnitt 6:
  - Zahlungsanbieter und E-Mail-Anbieter eintragen (Klammern im Text; 6.1 Nr. 2 und 4).
  - Löschung drei Monate nach der Veranstaltung erst, wenn die Shredder-Routine eingeführt ist (⚠ 6.2 Nr. 3).
  - Danach in pretix die Datenschutzerklärung verlinken (6.2 Nr. 1); bis dahin auf `https://makerspacebonn.de/datenschutz`.
- [ ] **Mitglieder (Vereinsruhe)** – offen laut `vereinsruhe.md` Abschnitt 6:
  - Fristen in Klammern: abgelehnter Antrag [90] Tage, Server-Protokolle [14] Tage, Login-Konto [3 Monate] nach Austritt (6.1 Nr. 1).
  - Backup-Anbieter, Steuerberatung ja/nein, Kontaktadresse office@ oder datenschutz@ (6.1 Nr. 2, 6).
  - Der Text stimmt erst, wenn Vereinsruhe die Punkte 6.2 Nr. 1–8 umgesetzt hat (Löschen nach Austritt, Zugang endet, Aufräumen, vollständige Auskunft …) oder der Verein sie von Hand erledigt.
  - Für S1.6 fehlt danach noch der Link von „Mitmachen“ und aus dem Aufnahmeantrag.
- [ ] **Vereinskonto (Kanidm)** – offen laut `kanidm.md` Abschnitt 6: Server und Standort [in Klammern] (6.1 Nr. 1); nur nötige Gruppen an Dienste (⚠ 6.2 Nr. 1), Protokolle nach [14] Tagen löschen (⚠ 6.2 Nr. 3), Datensicherungen [7] Tage (⚠ 6.2 Nr. 2), Konto [3 Monate] nach Austritt löschen (⚠ 6.3 Nr. 1).
- [ ] **Zulip** – offen laut `zulip.md` Abschnitt 6: eigener Jitsi statt meet.jit.si (⚠ 6.2 Nr. 2), Benachrichtigungen [mit/ohne Nachrichtentext] (⚠ 6.2 Nr. 6), Gravatar aus (⚠ 6.2 Nr. 1), Aufbewahrung [2 Jahre] Kanäle / [1 Jahr] Direktnachrichten beschließen (⚠ 6.2 Nr. 5, 6.3 Nr. 1), Ablauf beim Austritt mit [3 Monaten] (⚠ 6.2 Nr. 7).
- [ ] **Discord** – offen laut `discord.md` Abschnitt 6: klarstellen, dass Discord freiwillig ist und alles Wichtige auch ohne Discord erreichbar ist (⚠ 6.3 Nr. 1); Bot löscht Mitgliedscodes beim Austritt (⚠ 6.2 Nr. 4); Export und `!image` ausgeliefert entfernt (⚠ 6.2 Nr. 1, 2).
- [ ] **Wiki (XWiki)** – offen laut `xwiki.md` Abschnitt 6: Protokolle nach [14] Tagen löschen, Benachrichtigungen nach einem Jahr (⚠ 6.2 Nr. 5); YouTube und Shopify entfernen (⚠ 6.2 Nr. 1); Autorennamen nur für Angemeldete (⚠ 6.2 Nr. 2, Entscheidung 6.3 Nr. 1); Anmeldung mit Vereinskonto, Selbstregistrierung zu (⚠ 6.2 Nr. 3, 4); Profil [drei Monate] nach Austritt löschen; die nach einem Mitglied benannte Seite mit der Person klären (6.3 Nr. 2). Danach den Datenschutz-Link im Wiki auf `/datenschutz#wiki` umstellen (6.3 Nr. 3).
- [ ] **Videokonferenzen (BigBlueButton, Jitsi)** – offen laut `videokonferenzen-umfragen.md` Abschnitt 6: der ganze Jitsi-Absatz steht in Klammern, bis entschieden ist, ob Jitsi bleibt (6.2 Nr. 3, 6.3 Nr. 3; Jitsi ist gerade offline); Aufnahmeregel beschließen (⚠ 6.3 Nr. 1) und Lernanalyse aus oder nur für Workshops (6.3 Nr. 2); Löschfristen in BBB prüfen und setzen: Inhalte nach fünf Tagen (⚠ 6.1 Nr. 2), Aufnahmen nach [90] Tagen und Protokolle nach [14] Tagen (⚠ 6.2 Nr. 1); Konto [drei Monate] nach Austritt löschen. Danach den Datenschutz-Link in Greenlight auf `/datenschutz#videokonferenzen` umstellen (6.2 Nr. 2). Einen Abschnitt „Umfragen“ (LimeSurvey) gibt es erst, wenn der Dienst wieder läuft (Zertifikat seit 28.07.2026 abgelaufen, 6.2 Nr. 4).
- [ ] **Zutritt (Telekom-Karten, Pforte, engel)** – fast alle Klammern hängen an Antworten von außen:
  - Telekom fragen (`zutritt.md` 6.1): welche Daten sie zu Karteninhabern und zur Pfortenliste speichert, ob und wie lange sie Türöffnungen protokolliert, Link zu ihrer Datenschutzinformation, Vertragsgrundlage, Ablauf beim An- und Abmelden.
  - Im Verein regeln (`zutritt.md` 6.2): eine Liste der Schließberechtigten an einem Ort (z. B. Vereinsruhe), Abmeldung bei der Telekom am selben Tag und Karte zurück, nur Name und Art der Berechtigung an die Telekom, Frist für die eigene Liste [ein Jahr].
  - Heribert fragen (`engel.md` 6.1): wo engel läuft, was je Person gespeichert wird, wer die Einträge sieht, wie der Abgleich mit dem Google Kalender läuft, wie lange vergangene Einträge bleiben.
  - Vorstand (`engel.md` 6.2): Namen der Öffner nicht öffentlich, Frist für vergangene Einträge [drei Monate], bei privatem Server ein AVV oder Umzug auf eine Instanz des Vereins.
- [ ] **Inventar-App (zeug.makerspacebonn.de)** – offen laut `inventar.md` Abschnitt 6: Löschfristen aus Abschnitt 5 beschließen; die letzte, kursive Zeile im Text („[Speicherdauer, Rechtsgrundlage und Ansprechpartner ergänzen]“) ist ein Platzhalter dafür. In der App umsetzen: Löschfristen PRIV-002 bis PRIV-006 und Gruppenliste nicht mehr protokollieren (ARCH-011), beides im Backlog von `msb-inventory`. Google als Unterauftragsverarbeiter für Gemini genehmigen (Anlage 3 des AVV); zieht die App zum Verein um, braucht es einen eigenen bezahlten Zugang des Vereins.
