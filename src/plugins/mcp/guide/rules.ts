import { PEOPLE_RULE } from '../../../fields/peopleConsent'
import type { GuideChapter } from './format'

/** What always applies, whatever the text is about. */
export const rules: GuideChapter = {
  title: 'Feste Regeln',
  sections: [
    {
      title: 'Nur Entwürfe',
      parts: [
        'Alles, was eine KI anlegt oder ändert, wird als Entwurf gespeichert. Sie kann nichts einreichen, freigeben, veröffentlichen oder löschen. Ist ein Beitrag schon online, bleibt die Fassung auf der Website unverändert, bis die neue freigegeben ist.',
        'Schließ jede Arbeit mit einem klaren Hinweis ab: „Der Entwurf ist noch nicht eingereicht. Öffne ihn im CMS, prüf ihn und reich ihn selbst zur Prüfung ein.“ Nenn dabei auch die zugeordneten Werkstätten und alles, was noch fehlt.',
      ],
    },
    {
      title: 'Nichts erfinden',
      parts: [
        'Termine, Preise, Namen, Öffnungszeiten, Maschinen und Einweisungen kommen immer aus einer Quelle oder von der Person, für die du schreibst. Weißt du etwas nicht, lass das Feld leer und frag nach. Schreib keine Vermutung in den Entwurf, auch nicht als Platzhalter.',
        'Einige Felder haben eine Vorgabe, die sonst stillschweigend gilt. Prüf sie bei jedem Event: Ort „Kennedyallee 18“, „Kostenlos“ angehakt, Uhrzeit leer = „ganztägig“.',
      ],
    },
    {
      title: 'Menschen auf Fotos',
      parts: [
        PEOPLE_RULE,
        'Ist auf einem Bild jemand zu erkennen, frag, ob alle Abgebildeten zugestimmt haben, bei Kindern die Eltern. Rate nie. Ohne Zustimmung nimm ein anderes Bild oder einen Ausschnitt, auf dem niemand zu erkennen ist.',
        'Bei jedem Hochladen gibst du die Antwort an: `people: "none"` (niemand ist zu erkennen) oder `people: "consent"` (alle haben zugestimmt).',
      ],
    },
    {
      title: 'Bilder von einer KI',
      parts: [
        'Kennzeichne sie beim Hochladen: `aiLabel: "generated"`, wenn das ganze Bild von einer KI stammt, `aiLabel: "edited"`, wenn ein echtes Foto mit KI verändert wurde. Die Website zeichnet das Kennzeichen selbst unten links ins Bild. Bau es nie in die Datei ein.',
      ],
    },
    {
      title: 'Hochgeladenes ist sofort öffentlich',
      parts: [
        'Eine hochgeladene Datei ist gleich über ihre Adresse erreichbar, auch wenn der Beitrag noch ein Entwurf ist. Lade nur hoch, was der Verein verwenden darf. Ist das unklar, frag vorher.',
      ],
    },
  ],
}
