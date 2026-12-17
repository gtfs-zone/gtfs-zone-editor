import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { diffChanges as en } from '../en/diff-changes';

/** Diff mode's Changes list in the home sidebar, in French. */
export const diffChanges: Translation<typeof en> = {
  'diffChanges.title': 'Modifications',
  'diffChanges.added': 'ajouté',
  'diffChanges.changed': 'modifié',
  'diffChanges.renamedFrom': 'renommé depuis {id}',
  'diffChanges.columns': 'colonnes : ',
  'diffChanges.formattingOnly': 'mise en forme seulement',
  'diffChanges.rows':
    'lignes : {added} ajoutées, {changed} modifiées, {removed} supprimées',
  'diffChanges.removedNoPage': 'supprimé, sans page dans ce flux',
  'diffChanges.addedColumns': 'Colonnes ajoutées : ',
  'diffChanges.removedColumns': 'Colonnes supprimées : ',
  'diffChanges.shown': '{shown} sur {total} affichés',
  'diffChanges.loadMore': 'Afficher plus',
  'diffChanges.loadFailed':
    'Impossible de lister les modifications : {message}',
};
