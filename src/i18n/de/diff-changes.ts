import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { diffChanges as en } from '../en/diff-changes';

/** Diff mode's Changes list in the home sidebar, in German. */
export const diffChanges: Translation<typeof en> = {
  'diffChanges.title': 'Änderungen',
  'diffChanges.added': 'hinzugefügt',
  'diffChanges.changed': 'geändert',
  'diffChanges.renamedFrom': 'umbenannt von {id}',
  'diffChanges.columns': 'Spalten: ',
  'diffChanges.formattingOnly': 'nur Formatierung',
  'diffChanges.rows':
    'Zeilen: {added} hinzugefügt, {changed} geändert, {removed} entfernt',
  'diffChanges.removedNoPage': 'entfernt, keine Seite in diesem Feed',
  'diffChanges.addedColumns': 'Hinzugefügte Spalten: ',
  'diffChanges.removedColumns': 'Entfernte Spalten: ',
  'diffChanges.shown': '{shown} von {total} angezeigt',
  'diffChanges.loadMore': 'Mehr anzeigen',
  'diffChanges.loadFailed':
    'Die Änderungen konnten nicht aufgelistet werden: {message}',
};
