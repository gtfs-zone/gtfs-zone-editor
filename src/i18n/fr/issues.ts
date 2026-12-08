import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { issues as en } from '../en/issues';

/** Feed issues, in French. */
export const issues: Translation<typeof en> = {
  'issues.rows': '{file} : lignes {text}',
  'issues.missingRequiredField': 'auxquelles il manque un champ obligatoire',
  'issues.missingRequiredFile': 'auxquelles il manque un fichier obligatoire',
  'issues.routesBadAgency': 'lignes avec un agency_id absent de agency.txt',
  'issues.badRefField': '{file} : lignes avec un {field} inexistant',
  'issues.badRef':
    '{file} : lignes qui font référence à un enregistrement inexistant',
  'issues.routesBadAgencyNote':
    "Ces lignes n'apparaîtront sous aucune agence tant que agency_id ne sera pas corrigé.",
  'issues.empty': 'vides',
  'issues.duplicateId': 'avec un id en double',
  'issues.invalidCoordinate': 'avec une coordonnée invalide',
  'issues.invalidDate': 'avec une date invalide',
  'issues.invalidTime': 'avec une heure invalide',
  'issues.invalidNumber': 'avec un nombre invalide',
  'issues.invalidUrl': 'avec une URL invalide',
  'issues.invalidCode': "{file} : lignes dont {field} n'est pas un code valide",
  'issues.value': 'la valeur',
  'issues.invalidGeometry': '{file} : zones avec une géométrie invalide',
  'issues.conditional':
    'auxquelles il manque un champ obligatoire sous condition',
  'issues.unknownRouteType': 'avec un route_type inconnu',
  'issues.unknownLocationType': 'avec un location_type inconnu',
  'issues.invalidExceptionType': 'avec un exception_type invalide',
  'issues.invalidArea': 'avec une affectation de secteur invalide',
  'issues.translationUnknownField':
    "traductions d'un champ que sa table n'a pas",
  'issues.translationOrphanedRecord':
    "traductions d'un enregistrement qui n'existe pas",
  'issues.translationOrphanedValue':
    "traductions d'une field_value qu'aucune ligne ne contient plus",
  'issues.noStopTimes': 'sans aucun stop_time',
  'issues.deleteTrips': 'Supprimer les voyages',
  'issues.delete': 'Supprimer',
  'issues.deleteWithFrequencies_one':
    'Supprimer, avec {count} ligne de frequencies',
  'issues.deleteWithFrequencies_other':
    'Supprimer, avec {count} lignes de frequencies',
  'issues.deleteTripsConfirm':
    'Supprimer {trips} sans stop_times, et les lignes frequencies de ces voyages ? Une seule annulation suffit pour revenir en arrière.',
  'issues.orphaned': "sans coordonnées propres ni héritées d'un parent",
  'issues.orphanedNote':
    'Ils ne sont pas dessinés sur la carte. Donnez à chacun des coordonnées, ou un parent_station qui en a.',
  'issues.unpairedFlex':
    'avec une plage de prise en charge/dépose non appariée',
  'issues.unpairedFlexNote':
    "D'autres voyages de la ligne associent cette plage à une seconde ligne pour l'autre sens de déplacement.",
  'issues.riderDefault':
    'produits tarifaires sans exactement une catégorie de voyageurs par défaut',
  'issues.networkConflict': 'avec un network_id en conflit',
  'issues.missingCalendar': 'sans fichier de calendrier',
  'issues.inheritedCoords': "héritant des coordonnées d'un parent",
  'issues.hiddenWhitespaceField':
    '{file} : lignes dont {field} contient des espaces cachés',
  'issues.hiddenWhitespace': 'avec des espaces cachés dans une valeur',
  'issues.hiddenWhitespaceNote':
    'Un champ CSV entre guillemets qui a absorbé la fin de ligne. Les caractères en trop sont invisibles mais comptent : un id qui les porte ne correspond à rien.',
  'issues.fix': 'Corriger',
  'issues.fixConfirm':
    'Nettoyer les espaces cachés dans {values} ? Une seule annulation suffit pour revenir en arrière.',
  'issues.values_one': '{count} valeur',
  'issues.values_other': '{count} valeurs',
  'issues.duplicateKey': 'partageant une clé primaire avec une autre ligne',
  'issues.frequencyOverlap':
    'avec des périodes de fréquence qui se chevauchent',
  'issues.frequencyEnd': 'dont end_time tombe sur un départ',
  'issues.unknownFile': "{file} n'est pas un fichier GTFS",
  'issues.unknownFileNote': "Non chargé pour l'édition ; exporté tel quel.",
  'issues.danglingRef':
    "{field} fait référence à « {value} », qui n'existe pas",
  'issues.gone': 'Ce problème a déjà disparu',
  'issues.confirmTitle': '{label} ?',
  'issues.shapesSimplify': 'Tracés avec des points superflus',
  'issues.shapesSimplifyNote':
    "Simplifier garde chaque ligne à moins de {distance} de sa position et allège l'export.",
  'issues.simplify': 'Simplifier',
  'issues.simplifyConfirm':
    'Simplifier {shapes} à {distance} près ? Une seule annulation suffit pour revenir en arrière.',
  'issues.simplified': '{shapes} simplifiés de {from} à {to} points',
  'issues.servicesBeforeStart': 'Services commençant avant feed_start_date',
  'issues.servicesBeforeStartNote':
    'Rogner déplace start_date à feed_start_date et supprime les calendar_dates antérieures.',
  'issues.servicesBeforeEnd': 'Services se terminant avant feed_end_date',
  'issues.servicesBeforeEndNote':
    "Prolonger les fait circuler jusqu'à feed_end_date. Laissez de côté les services censés s'arrêter plus tôt.",
  'issues.trim': 'Rogner au début du flux',
  'issues.extend': "Prolonger jusqu'à la fin du flux",
  'issues.trimConfirm':
    'Rogner {services} à feed_start_date ? Une seule annulation suffit pour revenir en arrière.',
  'issues.extendConfirm':
    "Prolonger {services} jusqu'à feed_end_date ? Une seule annulation suffit pour revenir en arrière.",
  'issues.moveAndDelete': '{from} -> {to}, supprimer {exceptions}',
  'issues.deleteExceptions': 'Supprimer {exceptions}',
  'issues.routeTextContrast': 'Lignes dont la couleur de texte est peu lisible',
  'issues.routeTextContrastNote':
    'route_text_color se distingue à peine de route_color : les noms de ligne sur les pastilles et panneaux sont difficiles à lire. La correction le met en noir ou en blanc, selon ce qui se lit le mieux.',
  'issues.setTextColor': 'Définir la couleur du texte',
  'issues.setTextColorConfirm':
    'Mettre route_text_color de {routes} en noir ou en blanc ? Une seule annulation suffit pour revenir en arrière.',
  'issues.unused': "qu'aucune autre ligne n'utilise",
  'issues.unusedNote':
    "Rien ne fait référence à ces lignes (vérifié : {refs}) : elles ne font qu'alourdir le flux. Supprimer une ligne supprime aussi celles qui ne font que la décrire : les points d'un tracé, les calendar_dates d'un service, les route_networks d'une ligne et les traductions de la ligne.",
  'issues.unusedStopsNote':
    "Seuls les arrêts et les gares sont listés : entrées, nœuds et zones d'embarquement appartiennent à leur gare. Un arrêt dont fare_rules utilise le zone_id est conservé.",
  'issues.deleteUnused': 'Supprimer les lignes',
  'issues.deleteUnusedConfirm_one':
    'Supprimer {count} ligne inutilisée de {file} et les lignes qui ne font que la décrire ? Une seule annulation suffit pour revenir en arrière.',
  'issues.deleteUnusedConfirm_other':
    'Supprimer {count} lignes inutilisées de {file} et les lignes qui ne font que les décrire ? Une seule annulation suffit pour revenir en arrière.',
  'issues.redundantExceptions':
    'Lignes calendar_dates qui répètent le calendrier',
  'issues.redundantExceptionsNote':
    'Ces exceptions ajoutent une date où le calendrier du service circule déjà, ou en retirent une où il ne circule pas : elles ne changent rien. Les supprimer laisse les dates de circulation de chaque service inchangées.',
  'issues.deleteRedundant': 'Supprimer les exceptions',
  'issues.deleteRedundantConfirm':
    'Supprimer {exceptions} de {services} ? Les dates de circulation restent les mêmes. Une seule annulation suffit pour revenir en arrière.',
  'issues.feedStartsLate': 'feed_start_date après la première date de service',
  'issues.feedEndsEarly': 'feed_end_date avant la dernière date de service',
  'issues.feedInfoWindowNote':
    "Des services de calendar ou calendar_dates circulent hors des dates que feed_info donne au flux, si bien que validateurs et calculateurs d'itinéraires peuvent ignorer ces jours. Élargir place la date au bord de la période de service ; les services restent tels quels.",
  'issues.widenFeedDates': 'Élargir aux services',
  'issues.widenFeedDatesConfirm':
    'Placer {field} au bord de la période de service ? Une seule annulation suffit pour revenir en arrière.',
  'issues.duplicateShapes': 'Tracés identiques',
  'issues.duplicateShapesNote':
    'Ces tracés ont les mêmes points et le même shape_dist_traveled dans le même ordre. Fusionner fait pointer leurs trajets vers le premier tracé de chaque groupe et supprime les autres : chaque trajet dessine la même ligne.',
  'issues.duplicateServices': 'Services qui circulent aux mêmes dates',
  'issues.duplicateServicesNote':
    'Ces services ont la même ligne calendar (jours et période, ou aucune) et les mêmes lignes calendar_dates. Fusionner fait pointer leurs trajets et timeframes vers le premier service de chaque groupe et supprime les autres : chaque trajet circule aux mêmes dates.',
  'issues.duplicateStops': 'Arrêts de même nom très proches',
  'issues.duplicateStopsNote':
    "Ces arrêts ont les mêmes stop_name, location_type, parent_station, platform_code, stop_code et level_id et sont à moins de {radius} m l'un de l'autre. Fusionner fait pointer leurs stop_times, transfers et arrêts enfants vers le premier arrêt de chaque groupe et supprime les autres. Vérifiez chaque groupe : des arrêts de sens opposés peuvent porter le même nom.",
  'issues.copies': 'Copies : {ids}',
  'issues.mergeInto_one': 'Fusionner {count} copie dans {keep}',
  'issues.mergeInto_other': 'Fusionner {count} copies dans {keep}',
  'issues.merge': 'Fusionner',
  'issues.mergeConfirm_one':
    "Fusionner {count} copie de {file} dans la ligne qu'elle duplique ? Les lignes qui la nomment pointeront vers cette ligne. Une seule annulation suffit pour revenir en arrière.",
  'issues.mergeConfirm_other':
    "Fusionner {count} copies de {file} dans les lignes qu'elles dupliquent ? Les lignes qui les nomment pointeront vers ces lignes. Une seule annulation suffit pour revenir en arrière.",
  'check.title': 'Vérifier',
  'check.errors_one': '{count} erreur',
  'check.errors_other': '{count} erreurs',
  'check.warnings_one': '{count} avertissement',
  'check.warnings_other': '{count} avertissements',
  'check.open': 'Ouvrir la vérification',
  'check.actionFailed': '{label} a échoué, voir la console',
  'check.back': 'Retour à la vérification',
  'check.scopedTo': 'Uniquement {label}',
  'check.showAll': 'Tout afficher ({count})',
  'storage.export': "Taille de l'export : {size}",
  'storage.exportNote': 'Chaque fichier du zip exporté et sa part',
  'storage.exportNoteSaves':
    'Chaque fichier du zip exporté et sa part ; les nettoyages économisent environ {size}',
  'storage.exportWhy':
    '{zipped} en zip, {bytes} non compressé. Les économies des nettoyages sont estimées à partir des octets compressés par ligne de chaque fichier.',
  'storage.rows_one': '{count} ligne',
  'storage.rows_other': '{count} lignes',
  'storage.fileSize': '{zipped} compressé ({share}), {bytes} non compressé',
  'storage.saves': 'Économise environ {size} : {rows} lignes de {file}',
  'storage.feeds': 'Flux enregistrés',
  'storage.feedsUsage': 'Flux enregistrés : {usage} utilisés sur {quota}',
  'storage.feedsNote':
    "Flux conservés dans ce navigateur. Exportez-en un d'abord pour garder ses modifications.",
  'storage.feedsWhy':
    "Ce site utilise {usage} sur les {quota} que le navigateur autorise. Exportez un flux d'abord pour garder ses modifications.",
  'storage.feedOpen': 'Ouvert',
  'storage.notSaved': 'Non enregistré',
  'storage.edits_one': '{count} modification',
  'storage.edits_other': '{count} modifications',
  'storage.lastOpened': 'ouvert le {date}',
  'storage.deleteChange': 'Supprimer',
  'storage.delete': 'Supprimer les flux',
  'storage.feedCount_one': '{count} flux',
  'storage.feedCount_other': '{count} flux',
  'storage.deleteTitle': 'Supprimer {feeds} ?',
  'storage.deleteBody':
    'Ils sont retirés de ce navigateur. Cette action est irréversible.',
  'storage.deleteBodyEdits_one':
    "{count} d'entre eux a des modifications, perdues si elles ne sont pas exportées. Cette action est irréversible.",
  'storage.deleteBodyEdits_other':
    "{count} d'entre eux ont des modifications, perdues si elles ne sont pas exportées. Cette action est irréversible.",
  'storage.deleted': '{feeds} supprimé(s)',
  'storage.deleteFailed': 'Impossible de supprimer {name}, voir la console',
};
