import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { diff as en } from '../en/diff';

/** Diff mode: its map button, sidebar banner and load errors, in French. */
export const diff: Translation<typeof en> = {
  'diff.button': 'Diff',
  'diff.buttonTitle': "Montrer ce qui a changé depuis l'import",
  'diff.buttonTitleOn': 'Quitter le mode diff',
  'diff.sessionDisabled':
    "Cette session n'enregistre rien, il n'y a donc pas d'import avec lequel comparer",
  'diff.comparingWith': 'Comparaison avec {name}',
  'diff.referenceImport': "le flux tel qu'importé",
  'diff.loading': 'Chargement du flux de référence...',
  'diff.added_one': '{count} ajouté',
  'diff.added_other': '{count} ajoutés',
  'diff.changed_one': '{count} modifié',
  'diff.changed_other': '{count} modifiés',
  'diff.removed_one': '{count} supprimé',
  'diff.removed_other': '{count} supprimés',
  'diff.formatting_one': '{count} de mise en forme seulement',
  'diff.formatting_other': '{count} de mise en forme seulement',
  'diff.noChanges': 'Aucun changement',
  'diff.exit': 'Quitter',
  'diff.outOfMemory':
    "Le flux de référence ne tient pas dans la mémoire du navigateur. Fermez d'autres onglets et réessayez.",
  'diff.loadFailed': 'Impossible de charger le flux de référence : {message}',
  'shortcut.diff': 'Activer ou désactiver le mode diff',
};
