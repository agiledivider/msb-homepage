import { TITLE_MAX } from '../../../fields/title'
import type { GuideChapter } from './format'

/** Tone and pictures follow its chapters 12 and 13; take over changes here (checked 2026-12-25, version 2026-11). */
const STYLEGUIDE = 'https://makerspacebonn.github.io/msb-styleguide/'

/** How the Verein writes and fills the site. `origin` is this CMS's own address. */
export const editorial = (origin: string): GuideChapter => ({
  title: 'So schreiben wir',
  sections: [
    {
      title: 'Ton und Sprache',
      parts: [
        'Wir schreiben, wie wir miteinander reden: klar, nahbar, auf Augenhöhe. Unser Leitgedanke ist Hilfe zur Selbsthilfe: Bei uns macht man selbst, andere helfen. Schreib einladend für Menschen, die noch nie da waren.',
        {
          list: [
            'Deutsch, und wir duzen.',
            'Kurz und aktiv: kurze Sätze, konkrete Angaben, keine Floskeln, keine Superlative. Was passiert, für wen, wann, was bringt man mit?',
            'Fachbegriffe ja, aber beim ersten Mal kurz erklärt.',
            'Gründe statt Verbote. Statt „Benutzung ohne Einweisung strengstens untersagt“ lieber „Der Laser kann Feuer fangen. Deshalb: erst Einweisung, dann lasern.“',
            'Gendern mit Doppelpunkt: Einsteiger:innen.',
            'Der Verein heißt „MakerSpace Bonn“, in Verträgen und bei Behörden „MakerSpace Bonn e.V.“. „MSB“ nie als erste Nennung.',
          ],
        },
        `Ausführlich steht das im Styleguide des Vereins: ${STYLEGUIDE}#sprache`,
      ],
    },
    {
      title: 'Titel, Untertitel, Anrisstext',
      parts: [
        {
          list: [
            `Titel: höchstens ${TITLE_MAX.blog} Zeichen bei Blogbeiträgen, höchstens ${TITLE_MAX.events} bei Events und Reihen. Mehr passt nicht ins Karussell der Startseite. Datum, Uhrzeit und Preis gehören nicht in den Titel.`,
            'Untertitel: ein kurzer Satz, der den Titel ergänzt und nicht wiederholt. Er steht kursiv unter dem Titel.',
            'Anrisstext (Blog) und Kurzbeschreibung (Event, Reihe): ein bis zwei Sätze, die für sich allein verständlich sind. Die Blogliste zeigt höchstens drei Zeilen, die Eventliste zwei. Das Wichtigste steht deshalb vorn.',
            'Inhalt: beginnt mit dem, was man wissen muss. Längere Texte bekommen Zwischenüberschriften.',
          ],
        },
      ],
    },
    {
      title: 'Welche Bilder zu uns passen',
      parts: [
        {
          list: [
            'Echte Fotos zuerst: Menschen beim Machen, Hände bei der Arbeit, Zwischenschritte, Ergebnisse. Fehlversuche und Reste vom Projekt dürfen zu sehen sein.',
            'Keine Stockfotos, keine Filter, keine fremden Markenlogos als Motiv, keine gefährlichen Situationen.',
            'Ein Bild von einer KI nur, wenn es kein passendes Foto gibt, z. B. für ein Event, das zum ersten Mal stattfindet. Gib es nie als Foto eines echten Events, Projekts oder Raums aus und bilde keine echten Personen nach.',
          ],
        },
        `Mehr dazu im Styleguide: ${STYLEGUIDE}#bilder`,
      ],
    },
    {
      title: 'Welches Bild wohin passt',
      parts: [
        'Ein und dasselbe Bild erscheint an mehreren Stellen in verschiedenen Ausschnitten. Die Website schneidet selbst zu und behält dabei die Mitte. Nimm deshalb ein Querformat 4:3, am besten 1600 × 1200 Pixel, mindestens 1200 Pixel breit, und halte das Wichtige in der mittleren Hälfte. Gesichter, Hände und Schrift gehören nicht an den Rand.',
        {
          list: [
            'Karussell der Startseite, Kopf einer Werkstatt-Seite und einer Reihe: Polaroid, 4:3.',
            'Kopf eines Beitrags oder Events: am Computer ein breiter Streifen (etwa 1,8:1), am Handy fast quadratisch. Oben und unten oder links und rechts fällt etwas weg.',
            'Blogliste: flacher Streifen (etwa 2:1). Fotoleine auf der Startseite: 4:3.',
            'Eventliste: kleines Bild in 4:3. Kacheln: Hochformat, Quadrat oder Querformat, je nach Event.',
            'Projekte auf einer Werkstatt-Seite: 16:10. Foto der Ansprechperson: kleiner Kreis, Gesicht in die Mitte.',
            'Foto im Text: wird ganz gezeigt, höchstens 420 Pixel hoch. Als Polaroid im Text: 4:3 und klein.',
          ],
        },
        'Unten links sollte nichts Wichtiges sein, wenn das Bild ein KI-Kennzeichen bekommt. Text im Bild (Plakate, Flyer) wird abgeschnitten und ist am Handy nicht lesbar: Nimm lieber ein Foto und schreib die Angaben in die Felder.',
      ],
    },
    {
      title: 'Vorhandenes Bild oder neues?',
      parts: [
        'Sieh zuerst mit `findMedia` nach (Suche in `alt` und `filename`). Gibt es ein passendes Bild, nimm es, zum Beispiel bei wiederkehrenden Terminen. Ein neues Foto lohnt sich, wenn es genau dieses Projekt oder diesen Termin zeigt. Steht bei einem Bild `people: "open"`, ist die Frage nach den Personen noch nicht geklärt: Ist jemand zu erkennen, frag erst nach.',
        'Der Alternativtext sagt in einem Satz, was zu sehen ist, für Menschen, die das Bild nicht sehen können.',
      ],
    },
    {
      title: 'Bilder hochladen',
      parts: [
        'Steht das Bild öffentlich im Netz, reicht `uploadMedia` mit der Adresse (`url`, höchstens 10 MB).',
        'Ein Foto vom Rechner: Kannst du Befehle ausführen (z. B. Claude Code), dann hol dir das Skript jedes Mal frisch von diesem CMS und starte es mit Node.js ab Version 20. Es verkleinert das Bild, lädt es hoch und nennt die Medien-ID.',
        {
          code: [
            'dir=$(mktemp -d)',
            `curl -fsSL ${origin}/skill/msb-cms-bilder/upload.mjs -o "$dir/upload.mjs"`,
            'node "$dir/upload.mjs" "<Datei>" --alt "<was zu sehen ist>" --people none',
          ].join('\n'),
        },
        {
          list: [
            '`--people none` oder `--people consent`: siehe „Menschen auf Fotos“. Bei PDFs entfällt die Angabe.',
            '`--ai generated` oder `--ai edited`: nur bei Bildern von einer KI.',
            '`--server <Name>`: nur, wenn die CMS-Verbindung nicht `msb-cms` heißt.',
          ],
        },
        'Das Skript liest Adresse und Schlüssel selbst aus der CMS-Verbindung von Claude Code. Lies den Schlüssel nicht aus, gib ihn nicht aus und frag nicht danach.',
        'Kannst du keine Befehle ausführen oder findet das Skript keine Verbindung, bitte die Person, das Bild im CMS unter „Medien“, „Neu erstellen“ hochzuladen und dir den Dateinamen zu nennen. Such es dann mit `findMedia`. Schick ein Foto nie als base64 durch den Chat, dafür ist es zu groß.',
      ],
    },
    {
      title: 'Wiederkehrende Termine',
      parts: [
        'Was regelmäßig stattfindet (z. B. Offene Tür, Handarbeitstreff), bleibt aus dem Karussell der Startseite heraus: Setz beim Event `hideFromHero` auf `true`. Sonst verdrängt es die besonderen Termine.',
        'Sieh mit `findSeries` nach, ob es schon eine Reihe gibt, und trag sie beim Event unter `series` ein. Hat die Reihe eine Regel (`schedule`), legt sie ihre Termine selbst an: Sieh dann mit `findEvents` nach, ob es den Termin schon gibt, bevor du einen anlegst.',
        'Ein Termin einer Reihe soll wie die Reihe aussehen. Übernimm Titel, Uhrzeit, Ort, Etikett, Bild, Kurzbeschreibung und Werkstätten von ihr und ändere nur, was an diesem Tag anders ist. Den Inhalt (`body`) lässt du leer, dann steht dort der Text der Reihe. Besonderes kommt in `seriesNote`.',
      ],
    },
    {
      title: 'Ein Termin fällt aus',
      parts: [
        'Setz beim Event `cancelled` auf `true` und trag, wenn bekannt, den Grund (`cancelReason`) und den Ersatztermin (`replacement`) ein. Schreib die Absage nicht in Titel, Etikett oder Text und lösch das Event nicht. Der Ersatztermin ist ein eigenes Event: Gibt es ihn noch nicht, leg ihn zuerst an.',
      ],
    },
    {
      title: 'Termine aus Flyer, alter Website oder Partnerseite',
      parts: [
        {
          list: [
            'Passt der Wochentag zum Datum? Fehlt das Jahr, leite es aus dem Wochentag ab und lass es bestätigen.',
            'Beginn, Ende und Ort müssen klar sein. Ist der Termin mehrtägig, gibt es auch ein Enddatum.',
            'Kostet es etwas, muss man sich anmelden, ist es nur für Mitglieder? Steht das nirgends, frag.',
            'Widersprechen sich zwei Quellen, zum Beispiel Flyer und Website, nenn beide Angaben und frag, welche stimmt. Entscheide es nicht selbst.',
            'Gibt es den Termin schon im CMS? Such mit `findEvents` nach Datum und Titel, bevor du ihn neu anlegst.',
            'Texte von Partnern übernimmst du nicht wörtlich, sondern schreibst sie in unserem Ton neu.',
          ],
        },
      ],
    },
    {
      title: 'Werkstätten zuordnen',
      parts: [
        'Gilt für jeden Blogbeitrag, jedes Event und jede Reihe. Der Eintrag erscheint dann auf den Seiten dieser Werkstätten.',
        {
          list: [
            'Sieh zuerst mit `findWorkshops` nach, welche Werkstätten es gerade gibt. Verlass dich nicht auf dein Gedächtnis.',
            'Trag alle ein, die klar passen. Mehrere sind möglich, z. B. Holz und Laser bei einem Projekt mit beidem.',
            'Passt keine klar, bleibt das Feld leer, z. B. bei der Offenen Tür oder bei Neuigkeiten aus dem Verein.',
            'Bist du unsicher, frag.',
            'Nenn am Ende, welche Werkstätten du zugeordnet hast oder dass es keine ist.',
          ],
        },
        'Ältere Beiträge ohne Werkstatt bleiben, wie sie sind.',
      ],
    },
    {
      title: 'Werkstatt-Seiten ausfüllen',
      parts: [
        'Alle Werkstatt-Seiten sind gleich aufgebaut: Du füllst die Felder, der Aufbau steht fest. Leere Abschnitte blendet die Website aus, eine halb gefüllte Seite ist also in Ordnung.',
        {
          list: [
            'Diese Angaben kommen von den Leuten aus der Werkstatt, nie von dir: welche Maschinen es gibt, wer sie wie nutzen darf, Sicherheitsregeln, Zeiten, Kosten, Ansprechperson.',
            'Beschreib, was man dort machen kann, mit Verben: „Schaltungen löten“, nicht „Lötarbeitsplätze“.',
            'Ansprechperson nur mit Zustimmung und nur mit dem, was sie veröffentlichen möchte. Kontakt über einen Link, keine E-Mail-Adresse im Klartext.',
            'Sammle am Ende alle offenen Fragen in einer Liste, damit die Person sie in der Werkstatt klären kann.',
          ],
        },
      ],
    },
    {
      title: 'Ablauf',
      parts: [
        {
          list: [
            'Nachsehen, was es schon gibt: Events, Reihen, Werkstätten, Bilder.',
            'Offene Fragen gesammelt stellen, nicht einzeln.',
            'Entwurf anlegen oder ändern.',
            'Bei Blogbeiträgen und Events mit `previewLink` ansehen, wie es aussieht (der Link gilt 15 Minuten).',
            'Sagen, was angelegt wurde, welche Werkstätten zugeordnet sind, was fehlt, und dass die Person den Entwurf selbst prüfen und einreichen muss.',
          ],
        },
      ],
    },
  ],
})
