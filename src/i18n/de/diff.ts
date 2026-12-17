import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { diff as en } from '../en/diff';

/** Diff mode: its map button, sidebar banner and load errors, in German. */
export const diff: Translation<typeof en> = {
  'diff.button': 'Diff',
  'diff.buttonTitle': 'Zeigen, was sich seit dem Import geändert hat',
  'diff.buttonTitleOn': 'Diff-Modus verlassen',
  'diff.sessionDisabled':
    'Diese Sitzung speichert nichts, daher gibt es keinen Import zum Vergleichen',
  'diff.comparingWith': 'Vergleich mit {name}',
  'diff.referenceImport': 'dem Feed wie importiert',
  'diff.loading': 'Referenz-Feed wird geladen...',
  'diff.added_one': '{count} hinzugefügt',
  'diff.added_other': '{count} hinzugefügt',
  'diff.changed_one': '{count} geändert',
  'diff.changed_other': '{count} geändert',
  'diff.removed_one': '{count} entfernt',
  'diff.removed_other': '{count} entfernt',
  'diff.formatting_one': '{count} nur Formatierung',
  'diff.formatting_other': '{count} nur Formatierung',
  'diff.noChanges': 'Keine Änderungen',
  'diff.exit': 'Beenden',
  'diff.outOfMemory':
    'Der Referenz-Feed passt nicht in den Speicher des Browsers. Schließen Sie andere Tabs und versuchen Sie es erneut.',
  'diff.loadFailed': 'Der Referenz-Feed konnte nicht geladen werden: {message}',
  'diff.mapRemoved.stops':
    'Haltestelle {id} wurde entfernt. Sie ist nur im Referenz-Feed vorhanden.',
  'diff.mapRemoved.shapes':
    'Linienverlauf {id} wurde entfernt. Er ist nur im Referenz-Feed vorhanden.',
  'diff.mapRemoved.trips':
    'Fahrt {id} wurde entfernt. Sie ist nur im Referenz-Feed vorhanden.',
  'diff.shapeRows': 'Punktänderungen',
  'diff.shapeRowsAdded': '{count} hinzugefügt',
  'diff.shapeRowsRemoved': '{count} entfernt',
  'diff.shapeRowsChanged': '{count} geändert',
  'diff.shapeRowsFormatting': '{count} nur Formatierung',
  'diff.removedPage.note':
    'Entfernt: Diese Zeile gibt es nur im Referenz-Feed. Ihre Werte aus `{file}` werden so gezeigt, wie sie waren.',
  'diff.removedPage.diffOff':
    'Diese Zeile wurde aus `{file}` entfernt. Schalten Sie den Diff-Modus ein, um sie so zu sehen, wie sie im Referenz-Feed war.',
  'diff.removedPage.turnOn': 'Diff-Modus einschalten',
  'diff.removedPage.backInLive':
    'Diese Zeile ist wieder in `{file}`, sie ist also nicht mehr entfernt.',
  'diff.removedPage.openLive': 'Seite öffnen',
  'diff.removedPage.rows_one': '{count} Zeile',
  'diff.removedPage.rows_other': '{count} Zeilen',
  'diff.removedPage.moreRows': '{shown} von {total} Zeilen angezeigt',
  'diff.removedPage.featureNote':
    'Entfernt: Diese Zone gibt es nur im Referenz-Feed. Ihr Feature aus `{file}` wird so gezeigt, wie es war.',
  'diff.zone.geometryChanged': 'Die Geometrie weicht von der Referenz ab',
  'diff.zone.geometryPoints_one': '{type}, {count} Punkt',
  'diff.zone.geometryPoints_other': '{type}, {count} Punkte',
  'diff.zone.noGeometry': 'keine Geometrie',
  'diff.zone.otherChanges': 'Weitere Unterschiede',
  'diff.serviceDates.title': 'Verkehrstage im Vergleich zur Referenz',
  'diff.serviceDates.runs_one': '{count} Tag neu in Betrieb',
  'diff.serviceDates.runs_other': '{count} Tage neu in Betrieb',
  'diff.serviceDates.stopped_one': '{count} Tag nicht mehr in Betrieb',
  'diff.serviceDates.stopped_other': '{count} Tage nicht mehr in Betrieb',
  'diff.serviceDates.runsOn': 'Jetzt in Betrieb, nicht in der Referenz: {date}',
  'diff.serviceDates.stoppedOn':
    'In der Referenz in Betrieb, jetzt nicht mehr: {date}',
  'diff.fieldChanged': 'Gegenüber der Referenz geändert',
  'diff.fieldFormatting': 'Nur Formatierung: der Wert bedeutet dasselbe',
  'diff.fieldColumnAdded':
    'Spalte hinzugefügt: die Referenz hat darin keine Werte',
  'diff.fieldColumnRemoved':
    'Spalte entfernt: nur die Referenz hat darin Werte',
  'diff.fieldAdded': 'Hinzugefügt',
  'diff.fieldRemoved': 'Entfernt',
  'diff.fieldOldValue': 'Referenzwert',
  'diff.fieldWasEmpty': 'leer',
  'diff.fieldRenamedFrom': 'umbenannt von',
  'diff.badgeAdded': 'Hinzugefügt',
  'diff.badgeChanged': 'Geändert',
  'diff.badgeFormatting': 'Nur Formatierung',
  'diff.badgeRenamed': 'Umbenannt von {id}',
  'diff.badgeRemoved': 'Entfernt',
  'shortcut.diff': 'Diff-Modus ein- oder ausschalten',
};
