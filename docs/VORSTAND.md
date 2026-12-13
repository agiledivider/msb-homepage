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

Die Seite `/datenschutz` wird die eine Datenschutzerklärung des Vereins. Der Entwurf an der Seite „Datenschutz“ im CMS hat einen überarbeiteten Website-Teil und 16 neue Abschnitte unter 15 Sprungmarken; online ist weiter die bisherige Fassung. Andere Dienste verlinken die Abschnitte über feste Sprungmarken, die sich nicht mehr ändern dürfen:

| Abschnitt | Sprungmarke | Story | Quelle (`msb-datenschutz`, privat) |
|---|---|---|---|
| Kontakt per E-Mail (ersetzt „Kontaktaufnahme“) | `/datenschutz#kontakt` | – | `infrastruktur.md` |
| Redaktion der Website | `/datenschutz#redaktion` | – | `homepage.md` 7.1 |
| Tickets und Anmeldungen zu Veranstaltungen | `/datenschutz#tickets` | S5.4 (vor dem Start Pflicht) | `pretix.md` |
| Mitgliedschaft und Mitgliederverwaltung | `/datenschutz#mitglieder` | S1.6 | `vereinsruhe.md` |
| Dienste im Space (Matekasse, Haustechnik) | `/datenschutz#space-intern` | – | `space-intern.md` |
| Vereinskonto und Anmeldung | `/datenschutz#vereinskonto` | – | `kanidm.md` |
| Chat (Zulip) | `/datenschutz#zulip` | – | `zulip.md` |
| Discord | `/datenschutz#discord` | – | `discord.md` |
| Wiki | `/datenschutz#wiki` | – | `xwiki.md` |
| Videokonferenzen | `/datenschutz#videokonferenzen` | – | `videokonferenzen-umfragen.md` |
| Schließberechtigung und Öffnungszeiten | `/datenschutz#zutritt` | – | `zutritt.md`, `engel.md` |
| Inventar-App | `/datenschutz#inventar` | – | `inventar.md` (Text: `msb-inventory/docs/Datenschutz.md` §6, a7123dc) |
| Social Media (Facebook, Instagram, LinkedIn, Canva) | `/datenschutz#social-media` | – | `social-media.md` |
| Post-Designer | `/datenschutz#post-designer` | – | `post-designer.md` |
| Newsletter | `/datenschutz#newsletter` | – | `newsletter.md` |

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
- [ ] **Website-Teil (überarbeitet nach `homepage.md` 7.2, 30.11.2026)**: Anrede durchgehend „Sie“; Abschnitt „Datenschutzbeauftragter“ im Entwurf vorerst entfernt – **wieder offen (30.11.2026), Vorstand entscheidet: behalten oder abberufen** (erst klären, ob er förmlich bestellt ist; `aufgaben.md`). Bleibt er, kommt der Abschnitt zurück; die Live-Seite nennt ihn bis zum Beschluss weiter. Daneben Kontakt datenschutz@makerspacebonn.de – **das Postfach muss das IT-Team noch anlegen**; Hosting: AVV-Satz steht in Klammern, bis der AVV mit Hetzner bestätigt ist (6.1 Nr. 1), Standort der Sicherungen [Deutschland]; Server-Protokoll: Browser, Betriebssystem und Referrer stehen in Klammern, bis geklärt ist, was Caddy wirklich protokolliert (6.1 Nr. 2), Löschung nach 14 Tagen (⚠ 6.2 Nr. 5); „Öffnungsstatus“ seit S1.8 wieder entfernt (30.11.2026); neu „Links zu anderen Diensten“, „Personen auf dieser Website“ (Einwilligung ⚠ 6.2 Nr. 4, S1.10).
- [ ] **Redaktion der Website** – offen laut `homepage.md` Abschnitt 6: Ablauf der Zugangssperre (⚠ 6.2 Nr. 1, wartet auf den Gate-Container), Metadaten aus Bildern (⚠ 6.2 Nr. 2, S1.9), Foto-Einwilligung (⚠ 6.2 Nr. 4, S1.10), höchstens [25] Fassungen je Inhalt und Fristen für Protokolle und Sicherungen (⚠ 6.2 Nr. 5), KI-Schlüssel und Konto beim Ausscheiden (⚠ 6.2 Nr. 6).
- [ ] **Kontakt per E-Mail** – offen laut `infrastruktur.md` Abschnitt 6: Google Workspace als Auftragsverarbeiter vertraglich (⚠ 6.3 Nr. 1), Löschfrist [zwei Jahre] beschließen (⚠ 6.3 Nr. 5).
- [ ] **Social Media** – offen laut `social-media.md` Abschnitt 6: Facebook-Seite [Name/Link] und LinkedIn [Link] eintragen (⚠ 6.1 Nr. 1), Frist für Nachrichten [6 Monate] beschließen, Foto-Einwilligung mit Kanälen und Eltern (⚠ 6.2 Nr. 4).
- [ ] **Newsletter** – offen laut `newsletter.md` Abschnitt 6: Erscheinungsweise [monatlich], ob die IP-Adresse beim Double-Opt-in gespeichert wird, Frist für unbestätigte Anmeldungen [30 Tage], Abmeldeadresse [newsletter@makerspacebonn.de]. Im Entwurf steht die Variante „heute“ (Versand über Google Workspace); bei eigenem Betrieb oder Anbieter den Absatz „Versand“ austauschen.
- [ ] **Dienste im Space** – offen laut `space-intern.md` Abschnitt 6 (A = Matekasse, B = Home Assistant): Ort der Technik und Türsensor der Holzwerkstatt *[bestätigen]*; nur im Space erreichbar (⚠ A6.2 Nr. 5); „audit“-Übersicht und Rangliste, Namen beim Abschalten entfernen, Gravatar/Fediverse-Adresse nicht anzeigen (⚠ A6.2 Nr. 1–3); Frist für ungenutzte Konten *[12 Monate]*; Verlauf höchstens 14 Tage und keine Daten an Dritte (⚠ B6.2 Nr. 1, 5).
- [ ] **Post-Designer** – offen laut `post-designer.md` Abschnitt 6: Metadaten aus dem fertigen Bild (⚠ 6.1 Nr. 6), Bestätigung der Einwilligung beim Einreichen (⚠ 6.2 Nr. 1), Auftragsverarbeitung mit dem Betreiber des Servers (⚠ 6.2 Nr. 2), Protokolle 14 Tage (⚠ 6.2 Nr. 3).
