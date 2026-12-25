---
name: msb-cms-bilder
description: Lädt Bilder oder PDFs vom eigenen Rechner in die Mediathek des MakerSpace-Bonn-CMS und setzt sie in Beiträge, Events oder Werkstatt-Seiten ein. USE WHEN jemand im MakerSpace-CMS ein lokales Foto verwenden will, z. B. "nimm foto.jpg aus meinen Downloads als Titelbild", "lade das Bild ins CMS hoch".
---

# Bilder ins MakerSpace-CMS hochladen

Voraussetzungen: Node.js ab Version 20 und eine eingerichtete CMS-Verbindung in Claude Code (`claude mcp add … msb-cms …`, siehe Hilfe im CMS).

Schick Bilddaten nie als base64 durch den Chat. Das Skript `upload.mjs` in diesem Ordner verkleinert das Bild und lädt es hoch. Adresse und Schlüssel liest es selbst aus der CMS-Verbindung. Lies den Schlüssel nicht aus, gib ihn nicht aus und frag nicht danach.

## Ablauf

1. **Datei finden.** Sieh dir das Bild an. Passen mehrere Dateien, frag nach.
2. **Personen klären.** Ist jemand zu erkennen, frag, ob alle Abgebildeten der Veröffentlichung auf der Website zugestimmt haben, bei Kindern die Eltern. Nie raten. Ohne Zustimmung nicht hochladen.
3. **Rechte klären.** Ist unklar, ob das Bild verwendet werden darf, frag nach.
4. **Hochladen.** Das Bild ist danach sofort öffentlich erreichbar, auch wenn der Beitrag noch ein Entwurf ist. Sag das vorher, wenn die Person es noch nicht weiß.

   ```bash
   node <Ordner dieses Skills>/upload.mjs <Datei> --alt "<was zu sehen ist, auf Deutsch>" --people none
   ```

   - `--people none`: niemand ist zu erkennen. `--people consent`: alle Erkennbaren haben zugestimmt.
   - `--ai generated`: das Bild stammt komplett von einer KI. `--ai edited`: ein echtes Foto wurde mit KI verändert. Die Website zeichnet das Kennzeichen selbst, nie ins Bild einbauen.
   - `--server <Name>`: nur nötig, wenn die CMS-Verbindung nicht `msb-cms` heißt.
5. **Einsetzen.** Das Skript nennt die Medien-ID. Setz sie mit den CMS-Werkzeugen ein: bei Blogbeiträgen als `cover`, bei Events als `image`.
6. **Abschluss.** Sag klar, dass der Beitrag noch ein Entwurf ist und die Person ihn im CMS prüfen und selbst zur Prüfung einreichen muss.

Klappt das Hochladen nicht, kann die Person das Bild im CMS unter **Medien → Neu erstellen** selbst hochladen und dir den Dateinamen nennen. Such es dann mit `findMedia`.
