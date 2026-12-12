import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { shapes as en } from '../en/shapes';

/** Shapes manager, in French. */
export const shapes: Translation<typeof en> = {
  'shapes.feet': '{n} ft',
  'shapes.metres': '{n} m',
  'shapes.within': "À moins de {distance} de la ligne d'origine.",
  'shapes.noShapesTxt':
    'Pas de `shapes.txt` dans ce flux, ou il ne contient aucune ligne.',
  'shapes.noUsablePoints': 'Aucun point de tracé utilisable dans ce flux.',
  'shapes.importFromFeed': 'Importer un tracé de ce flux',
  'shapes.search': 'Rechercher des tracés...',
  'shapes.pts': '{count} pts',
  'shapes.direction': 'Direction {id}',
  'shapes.titleGtfs': "Importer un tracé d'un flux GTFS",
  'shapes.titleGpx': 'Nouveau tracé depuis un GPX',
  'shapes.titleGeojson': 'Nouveau tracé depuis du GeoJSON',
  'shapes.errorGtfs': 'Erreur GTFS',
  'shapes.errorGeojson': 'Erreur GeoJSON',
  'shapes.errorGpx': 'Erreur GPX',
  'shapes.ok': 'OK',
  'shapes.addTitle': 'Ajouter un tracé',
  'shapes.addBody':
    'Chargez une trace GPX, un flux GTFS ou un fichier GeoJSON depuis le disque, ou collez une ligne GeoJSON (ou un lien de partage geojson.io).',
  'shapes.chooseFile': 'Choisir un fichier',
  'shapes.paste': 'Coller du GeoJSON ou un lien',
  'shapes.tripsWillChange_one':
    '{count} voyage utilise ce tracé et sera modifié.',
  'shapes.tripsWillChange_other':
    '{count} voyages utilisent ce tracé et seront tous modifiés.',
  'shapes.replaceOrCreate': 'Remplacer ou créer',
  'shapes.tripUsesShape': 'Ce voyage utilise déjà le tracé {id}.',
  'shapes.newLeavesOld':
    "Créer un nouveau tracé laisse l'ancien dans le flux, sans qu'il soit utilisé par ce voyage.",
  'shapes.replaceInPlace': 'Remplacer le tracé {id} sur place',
  'shapes.createNew': 'Créer un nouveau tracé',
  'shapes.pasteHint':
    'Une Feature LineString, une FeatureCollection contenant une ligne, ou un lien de partage geojson.io.',
  'shapes.useLine': 'Utiliser cette ligne',
  'shapes.pastedLabel': 'GeoJSON collé ({count} pts)',
  'shapes.fileLabel': '{name} ({count} pts)',
  'shapes.zipLabel': '{name} - tracé {id} ({count} pts)',
  'shapes.idTaken': 'Le tracé « {id} » existe déjà.',
  'shapes.simplify': 'Simplifier',
  'shapes.unknown': 'Inconnu',
  'shapes.endpoints': '{origin} vers {destination}',
  'shapes.upload': 'Importer un tracé',
  'shapes.help':
    'Gérez ici tous les tracés du flux. Les tracés sont associés aux voyages dans les horaires.',
  'shapes.none': 'Aucun tracé dans ce flux.',
  'shapes.replaceTip': 'Remplacer depuis un fichier ou un collage',
  'shapes.editGeojsonIo': 'Modifier dans geojson.io',
  'shapes.simplifyShape': 'Simplifier le tracé',
  'shapes.deleteShape': 'Supprimer le tracé',
  'shapes.simplifyAll': 'Tout simplifier',
  'shapes.colId': 'Shape ID',
  'shapes.colPoints': 'Points',
  'shapes.colTrips': 'Voyages',
  'shapes.colRuns': 'Trajets',
  'shapes.colTimetables': 'Horaires',
  'shapes.colActions': 'Actions',
  'shapes.title': 'Tracés',
  'shapes.deleteBody': 'Supprimer le tracé {id} et ses {points} ?',
  'shapes.points_one': '{count} point',
  'shapes.points_other': '{count} points',
  'shapes.labelDelete': 'Suppression du tracé {id}',
  'shapes.deleteBodyTrips_one':
    "Supprimer le tracé {id} et ses {points} ? {count} voyage l'utilise et n'aura plus de `shape_id`.",
  'shapes.deleteBodyTrips_other':
    "Supprimer le tracé {id} et ses {points} ? {count} voyages l'utilisent et n'auront plus de `shape_id`.",
  'shapes.labelDeleteTrips':
    'Suppression du tracé {id} (`shape_id` vidé sur {trips})',
  'shapes.labelReplace': 'Remplacement du tracé {id} ({count} pts)',
  'shapes.replace': 'Remplacer',
  'shapes.replaceGpx': 'Remplacer depuis un GPX',
  'shapes.replaceGpxBody':
    'Remplacer les {from} du tracé {id} par les {to} de {name} ?',
  'shapes.replaceGpxBodyTrips_one':
    "Remplacer les {from} du tracé {id} par les {to} de {name} ? {count} voyage l'utilise et suivra le nouveau tracé.",
  'shapes.replaceGpxBodyTrips_other':
    "Remplacer les {from} du tracé {id} par les {to} de {name} ? {count} voyages l'utilisent et suivront le nouveau tracé.",
  'shapes.noPoints': "Le tracé {id} n'a aucun point.",
  'shapes.editTitle': 'Modifier le tracé {id}',
  'shapes.geometry': 'Géométrie',
  'shapes.saveGeometry': 'Enregistrer la géométrie',
  'shapes.labelEdit': 'Modification du tracé {id} ({from} -> {to} pts)',
  'shapes.updated': 'Tracé {id} mis à jour',
  'shapes.tooFew':
    "Le tracé {id} n'a que {points} ; il n'y a rien à simplifier.",
  'shapes.keeps': 'garde {kept} points sur {total} ({removed} supprimés)',
  'shapes.deviation': 'écart max {max}, moyen {mean}',
  'shapes.hasPoints': 'Le tracé {id} a {count} points.',
  'shapes.labelSimplify': 'Simplification du tracé {id} ({from} -> {to} pts)',
  'shapes.simplifyUnchanged':
    'Ce niveau garde tous les points, le tracé {id} est donc inchangé.',
  'shapes.simplifyAllUnchanged':
    'Tous les tracés choisis sont déjà simplifiés.',
  'shapes.count_one': '{count} tracé',
  'shapes.count_other': '{count} tracés',
  'shapes.labelSimplifyAll': 'Simplification de {shapes} ({from} -> {to} pts)',
  'shapes.labelNew': 'Nouveau tracé {id} ({count} pts)',
  'shapes.uploadForTrip': 'Importer un tracé pour ce voyage',
  'shapes.labelUpload':
    'Import du tracé {id} pour le voyage {trip} ({count} pts)',
};
