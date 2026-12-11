import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { issues as en } from '../en/issues';

/** Feed issues, in French. */
export const issues: Translation<typeof en> = {
  'issues.rows': '`{file}` : lignes {text}',
  'issues.missingRequiredField': 'auxquelles il manque un champ obligatoire',
  'issues.missingRequiredFile': 'Fichiers obligatoires absents',
  'issues.emptyRequiredFile': 'Fichiers obligatoires vides',
  'issues.routesBadAgency': 'lignes avec un `agency_id` absent de `agency.txt`',
  'issues.badRefField': '`{file}` : lignes avec un `{field}` inexistant',
  'issues.badRef':
    '`{file}` : lignes qui font référence à un enregistrement inexistant',
  'issues.routesBadAgencyNote':
    "Ces lignes n'apparaîtront sous aucune agence tant que `agency_id` ne sera pas corrigé.",
  'issues.invalidDate': 'avec une date invalide',
  'issues.invalidTime': 'avec une heure invalide',
  'issues.invalidNumber': 'avec un nombre invalide',
  'issues.invalidUrl': 'avec une URL invalide',
  'issues.invalidCode':
    "`{file}` : lignes dont `{field}` n'est pas un code valide",
  'issues.value': 'la valeur',
  'issues.invalidGeometry': '`{file}` : zones avec une géométrie invalide',
  'issues.conditional':
    'auxquelles il manque un champ obligatoire sous condition',
  'issues.invalidArea': 'avec une affectation de secteur invalide',
  'issues.translationUnknownField':
    "traductions d'un champ que sa table n'a pas",
  'issues.translationOrphanedRecord':
    "traductions d'un enregistrement qui n'existe pas",
  'issues.translationOrphanedValue':
    "traductions d'une `field_value` qu'aucune ligne ne contient plus",
  'issues.noStopTimes': 'sans aucune ligne `stop_times`',
  'issues.deleteTrips': 'Supprimer les voyages',
  'issues.deleteRowsApply_one': 'Supprimer {count} ligne',
  'issues.deleteRowsApply_other': 'Supprimer {count} lignes',
  'issues.delete': 'Supprimer',
  'issues.deleteWithFrequencies_one':
    'Supprimer, avec {count} ligne de frequencies',
  'issues.deleteWithFrequencies_other':
    'Supprimer, avec {count} lignes de frequencies',
  'issues.deleteTripsConfirm':
    'Supprimer {trips} sans `stop_times`, et les lignes frequencies de ces voyages ? Une seule annulation suffit pour revenir en arrière.',
  'issues.orphaned': "sans coordonnées propres ni héritées d'un parent",
  'issues.orphanedNote':
    'Ils ne sont pas dessinés sur la carte. Donnez à chacun des coordonnées, ou un `parent_station` qui en a.',
  'issues.unpairedFlex':
    'avec une plage de prise en charge/dépose non appariée',
  'issues.unpairedFlexNote':
    "D'autres voyages de la ligne associent cette plage à une seconde ligne pour l'autre sens de déplacement.",
  'issues.networkConflict': 'avec un `network_id` en conflit',
  'issues.networkConflictNote':
    "Tant que `networks.txt` ou `route_networks.txt` est présent, seul `route_networks.txt` place les lignes dans des réseaux : `routes.network_id` est ignoré et n'est pas exporté.",
  'issues.networkMoveInto': 'Ajouter à {network} dans `route_networks`',
  'issues.networkAlreadyLinked': 'Déjà dans {network} dans `route_networks`',
  'issues.networkMove': 'Déplacer dans `route_networks`',
  'issues.networkMoveApply_one': 'Déplacer {count} ligne',
  'issues.networkMoveApply_other': 'Déplacer {count} lignes',
  'issues.networkMoveConfirm_one':
    "Ajouter {count} ligne à `route_networks` (et à networks si son identifiant y manque) si elle n'y figure pas, puis vider son `network_id` ? Une seule annulation suffit pour revenir en arrière.",
  'issues.networkMoveConfirm_other':
    "Ajouter {count} lignes à `route_networks` (et à networks si leurs identifiants y manquent) là où elles n'y figurent pas, puis vider leur `network_id` ? Une seule annulation suffit pour revenir en arrière.",
  'issues.networkClear': 'Vider `network_id`',
  'issues.networkClearApply_one': 'Vider {count} ligne',
  'issues.networkClearApply_other': 'Vider {count} lignes',
  'issues.networkClearConfirm_one':
    'Vider `network_id` sur {count} ligne ? `route_networks` reste tel quel. Une seule annulation suffit pour revenir en arrière.',
  'issues.networkClearConfirm_other':
    'Vider `network_id` sur {count} lignes ? `route_networks` reste tel quel. Une seule annulation suffit pour revenir en arrière.',
  'issues.missingCalendar': 'sans fichier de calendrier',
  'issues.inheritedCoords': "héritant des coordonnées d'un parent",
  'issues.hiddenWhitespaceField':
    '`{file}` : lignes dont `{field}` contient des espaces cachés',
  'issues.hiddenWhitespaceNote':
    'Un champ CSV entre guillemets qui a absorbé la fin de ligne. Les caractères en trop sont invisibles mais comptent : un id qui les porte ne correspond à rien.',
  'issues.missingNamed': 'sans `{field}`',
  'issues.missingAgencyId':
    "sans `agency_id` alors qu'il y a plusieurs agences",
  'issues.agencyTimezoneMismatch':
    'dont le `agency_timezone` diffère de celui de la première agence',
  'issues.agencyLangMismatch':
    'dont le `agency_lang` diffère de celui de la première agence qui en donne un',
  'issues.feedLangMismatch': 'dont le `agency_lang` diffère du `feed_lang`',
  'issues.feedContactMissing':
    'sans `feed_contact_email` ni `feed_contact_url`',
  'issues.feedDateMissing':
    'avec un seul des champs `feed_start_date` et `feed_end_date`',
  'issues.attributionWithoutRole':
    'sans aucun de `is_producer`, `is_operator` et `is_authority`',
  'issues.routeShortNameTooLong':
    'dont le `route_short_name` dépasse 12 caractères',
  'issues.routeLongNameContainsShort':
    'dont le `route_long_name` commence par le `route_short_name`',
  'issues.routeDescIsName': 'dont le `route_desc` répète un nom de ligne',
  'issues.routeColorContrast':
    'dont le `route_text_color` ne contraste pas avec le `route_color`',
  'issues.duplicateRouteName':
    "avec les mêmes noms, `route_type` et agence qu'une ligne précédente",
  'issues.routeUrlIsAgencyUrl': 'dont le `route_url` est un `agency_url`',
  'issues.stopUrlIsAgencyUrl': 'dont le `stop_url` est un `agency_url`',
  'issues.stopUrlIsRouteUrl': 'dont le `stop_url` est un `route_url`',
  'issues.bikeAllowance': "d'une ligne de ferry sans `bikes_allowed`",
  'issues.translationUnexpectedValue':
    'avec un `record_id` ou `record_sub_id` qui doit être vide',
  'issues.routeNameMissing': 'sans `route_short_name` ni `route_long_name`',
  'issues.missingStopName': 'sans `stop_name`',
  'issues.stopWithoutLocation': 'sans coordonnées',
  'issues.stationWithParent': 'qui sont des stations avec un `parent_station`',
  'issues.parentRequired': 'sans le `parent_station` obligatoire',
  'issues.wrongParentType':
    'dont le `parent_station` a le mauvais `location_type`',
  'issues.accessIncorrectLocation':
    "avec `stop_access` sur un lieu qui n'est pas un arrêt",
  'issues.accessNoParent': 'avec `stop_access` mais sans `parent_station`',
  'issues.unexpectedStopTime':
    'que `stop_times` nomme mais qui ne sont ni arrêts ni quais',
  'issues.missingLevel': 'sur un ascenseur sans `level_id`',
  'issues.bidirectionalExitGate':
    'qui sont des portiques de sortie marqués `is_bidirectional`=1',
  'issues.pathwayToStation': 'qui aboutissent à une station',
  'issues.pathwayToPlatformWithBoardingAreas':
    "qui aboutissent à un quai avec des zones d'embarquement",
  'issues.pathwayToStreetAccessStop':
    'qui aboutissent à un arrêt avec `stop_access`=1',
  'issues.pathwayUnreachable':
    'que les pathways ne relient pas à une entrée et à une sortie',
  'issues.transferStopType':
    "qui nomment une entrée, un nœud générique ou une zone d'embarquement",
  'issues.transferTripAndRoute': "dont le trajet n'est pas sur la ligne nommée",
  'issues.transferTripAndStop': "dont le trajet ne dessert pas l'arrêt nommé",
  'issues.sameNameAndDescription': 'dont `stop_desc` répète `stop_name`',
  'issues.childStopTooFar': 'à plus de 10 km de leur station parente',
  'issues.irrelevantMaxSlope':
    'avec `max_slope` sur un `pathway_mode` autre que couloir ou trottoir roulant',
  'issues.pathwayLoop': 'qui partent et arrivent au même lieu',
  'issues.pathwayDanglingNode':
    'qui sont des nœuds génériques reliés à un seul lieu',
  'issues.transferTooFar': 'entre des arrêts distants de plus de 10 km',
  'issues.transferMidTripInSeat': 'qui restent à bord en milieu de trajet',
  'issues.transferInSeatRouteType':
    'qui restent à bord entre des lignes de `route_type` différents',
  'issues.platformWithoutParent':
    'avec un `platform_code` mais sans `parent_station`',
  'issues.parentMissingTimezone':
    "dont `stop_timezone` est ignoré : la station parente n'en a pas",
  'issues.childStopFar': 'à 1 à 10 km de leur station parente',
  'issues.stopWithoutZone': 'sans `zone_id` sur une ligne tarifée par zones',
  'issues.transferAbove2Km': 'entre des arrêts distants de 2 à 10 km',
  'issues.transferWalkingSpeed':
    'dont `min_transfer_time` impose de marcher à plus de 2 m/s',
  'issues.noActiveDay': 'dont le service ne circule aucun jour de la semaine',
  'issues.expiredCalendar': 'dont le service est terminé',
  'issues.feedExpiration7': 'dont `feed_end_date` tombe dans les 7 jours',
  'issues.feedExpiration30': 'dont `feed_end_date` tombe dans les 30 jours',
  'issues.futureFeed': "dont `feed_start_date` est après aujourd'hui",
  'issues.futureCalendar':
    "du premier service, quand tous les services commencent après aujourd'hui",
  'issues.bigGapInService': "dont le service s'interrompt plus de 13 jours",
  'issues.serviceExtendsFar':
    "dont le service circule à plus de deux ans d'ici",
  'issues.feedBeyondWindow':
    'dont les dates du flux dépassent les services de plus de 14 jours',
  'issues.unusableTrip': 'avec un seul stop_time',
  'issues.missingTripEdge':
    'qui commencent ou terminent un voyage sans `arrival_time` ou `departure_time`',
  'issues.onlyArrivalOrDeparture':
    'avec un seul des champs `arrival_time` et `departure_time`',
  'issues.arrivalBeforePreviousDeparture':
    "qui arrivent avant le départ de l'arrêt précédent",
  'issues.timepointWithoutTimes': 'avec `timepoint`=1 mais sans horaires',
  'issues.missingTimepointValue': 'avec des horaires mais sans `timepoint`',
  'issues.sameTimeRun':
    'qui ouvrent une suite de plus de cinq `stop_times` à la même heure',
  'issues.decreasingStopTimeDistance':
    'dont le `shape_dist_traveled` ne croît pas',
  'issues.forbiddenShapeDistTraveled':
    'avec un `shape_dist_traveled` mais sans `stop_id`',
  'issues.headsignMatchesIntermediateStop':
    'dont le `trip_headsign` nomme un arrêt avant le dernier',
  'issues.shapeWithoutDistances':
    'avec des distances dans `stop_times` mais pas sur chaque point de leur tracé',
  'issues.tripDistanceExceedsShape':
    'dont le dernier `shape_dist_traveled` dépasse la fin de leur tracé',
  'issues.tripDistanceExceedsShapeNear':
    'dont le dernier `shape_dist_traveled` dépasse de peu la fin de leur tracé',
  'issues.blockRouteTypes': 'dont le `block_id` mêle plusieurs `route_type`',
  'issues.decreasingShapeDistance': 'dont le `shape_dist_traveled` décroît',
  'issues.equalShapeDistance':
    'au `shape_dist_traveled` du point précédent, mais ailleurs',
  'issues.equalShapeDistanceNear':
    'au `shape_dist_traveled` du point précédent, à moins de 1,11 m',
  'issues.duplicateShapePoint': 'qui répètent le point précédent',
  'issues.singleShapePoint': 'qui sont le seul point de leur tracé',
  'issues.duplicateGeographyId':
    "dont l'id est déjà utilisé par un arrêt, une zone ou un groupe de lieux",
  'issues.duplicateFareMedia':
    "avec le même nom et le même type qu'un autre support tarifaire",
  'issues.transferCountInvalid':
    'avec un `transfer_count` de 0 ou inférieur à -1',
  'issues.transferCountForbidden':
    'avec un `transfer_count` entre deux groupes de trajets différents',
  'issues.transferCountMissing':
    "au sein d'un même groupe de trajets mais sans `transfer_count`",
  'issues.timeframeOverlap':
    'qui chevauchent une autre plage horaire du même groupe et du même service',
  'issues.geoJsonUnknownElement':
    '`{file}` : membres que la spécification GTFS ne définit pas',
  'issues.unsupportedFeatureType':
    "`{file}` : entités dont le type n'est pas Feature",
  'issues.unsupportedGeoJsonType': "`{file}` n'est pas une FeatureCollection",
  'issues.zoneWindowOverlap':
    'qui desservent des zones qui se chevauchent dans des fenêtres qui se chevauchent',
  'issues.missingStopTimesRecord':
    'avec un seul enregistrement de prise en charge et de dépose pour une zone',
  'issues.bookingRuleMissing':
    'avec `pickup_type` ou `drop_off_type` 2 mais sans règle de réservation',
  'issues.priorNoticeDurationOrder':
    'avec `prior_notice_duration_max` inférieur à `prior_notice_duration_min`',
  'issues.priorNoticeLastDayAfterStart':
    'avec `prior_notice_last_day` après `prior_notice_start_day`',
  'issues.outOfRange': 'avec un nombre hors limites',
  'issues.outOfRangeField': 'dont `{field}` est hors limites',
  'issues.unexpectedEnum':
    '`{file}` : lignes avec une valeur de `{field}` inconnue',
  'issues.rangeEqual': 'dont le début et la fin sont égaux',
  'issues.rangeOrder': 'dont la fin précède le début',
  'issues.malformedJson': "`{file}` n'est pas un JSON valide",
  'issues.unsupportedGeometry':
    '`{file}` : zones qui ne sont ni Polygon ni MultiPolygon',
  'issues.flexIdConflict':
    "nommant plus d'un de `stop_id`, `location_group_id` et `location_id`",
  'issues.flexWindowMissing': 'sans fenêtre de prise en charge et de dépose',
  'issues.flexTimesWithWindow':
    "avec des heures d'arrivée ou de départ et une fenêtre de prise en charge et de dépose",
  'issues.flexWindowOrder':
    'dont la fenêtre de prise en charge et de dépose finit avant de commencer',
  'issues.flexForbidden':
    "avec un `{field}` qu'une fenêtre de prise en charge et de dépose interdit",
  'issues.bookingForbidden':
    'avec des champs de préavis que `booking_type`={type} interdit',
  'issues.startDayWithMax':
    'avec à la fois `prior_notice_start_day` et `prior_notice_duration_max`',
  'issues.withoutField': 'avec `{field}` mais sans `{other}`',
  'issues.onlyOneOf': 'avec un seul de {a} et {b}',
  'issues.timeAfter24': 'avec une heure après 24:00:00',
  'issues.riderDefaultMany':
    "produits tarifaires avec plus d'une catégorie de voyageurs par défaut",
  'issues.riderDefaultNone':
    'produits tarifaires sans catégorie de voyageurs par défaut',
  'issues.newLineField':
    '`{file}` : lignes dont `{field}` contient un saut de ligne',
  'issues.nonPrintableField':
    '`{file}` : lignes dont `{field}` contient un caractère de contrôle',
  'issues.translationUnknownTable':
    'traductions nommant une table qui ne peut pas être traduite',
  'issues.unusedStations': 'Stations inutilisées',
  'issues.fix': 'Corriger',
  'issues.fixApply_one': 'Nettoyer {count} valeur',
  'issues.fixApply_other': 'Nettoyer {count} valeurs',
  'issues.fixConfirm':
    'Nettoyer les espaces cachés dans {values} ? Une seule annulation suffit pour revenir en arrière.',
  'issues.values_one': '{count} valeur',
  'issues.values_other': '{count} valeurs',
  'issues.duplicateKey': 'partageant une clé primaire avec une autre ligne',
  'issues.frequencyOverlap':
    'avec des périodes de fréquence qui se chevauchent',
  'issues.frequencyEnd': 'dont `end_time` tombe sur un départ',
  'issues.unknownFiles': 'Fichiers supplémentaires ajoutés',
  'issues.validatorRule': 'Validateur MobilityData',
  'issues.validatorRuleTip': 'Validateur MobilityData : {code} ({severity})',
  'issues.unknownFileNote': "Non chargé pour l'édition ; exporté tel quel.",
  'issues.danglingRef':
    "`{field}` fait référence à « {value} », qui n'existe pas",
  'issues.gone': 'Ce problème a déjà disparu',
  'issues.confirmTitle': '{label} ?',
  'issues.shapesSimplify': 'Tracés avec des points superflus',
  'issues.shapesSimplifyNote':
    "Simplifier garde chaque ligne à moins de {distance} de sa position et allège l'export.",
  'issues.simplify': 'Simplifier',
  'issues.simplifyApply_one': 'Simplifier {count} tracé',
  'issues.simplifyApply_other': 'Simplifier {count} tracés',
  'issues.simplifyTolerance': 'Tolérance',
  'issues.simplifyChecking': 'Vérification des tracés à {distance}...',
  'issues.simplifyConfirm':
    'Simplifier {shapes} à {distance} près ? Une seule annulation suffit pour revenir en arrière.',
  'issues.simplified': '{shapes} simplifiés de {from} à {to} points',
  'issues.deleteExceptions': 'Supprimer {exceptions}',
  'issues.routeTextContrast': 'Lignes dont la couleur de texte est peu lisible',
  'issues.routeTextContrastNote':
    '`route_text_color` se distingue à peine de `route_color` : les noms de ligne sur les pastilles et panneaux sont difficiles à lire. La correction le met en noir ou en blanc, selon ce qui se lit le mieux.',
  'issues.setTextColor': 'Définir la couleur du texte',
  'issues.setTextColorApply_one': 'Recolorer {count} ligne',
  'issues.setTextColorApply_other': 'Recolorer {count} lignes',
  'issues.setTextColorConfirm':
    'Mettre `route_text_color` de {routes} en noir ou en blanc ? Une seule annulation suffit pour revenir en arrière.',
  'issues.unused': 'Lignes inutilisées : `{file}`',
  'issues.unusedNote':
    "Rien ne fait référence à ces lignes (vérifié : {refs}) : elles ne font qu'alourdir le flux. Supprimer une ligne supprime aussi celles qui ne font que la décrire : les points d'un tracé, les `calendar_dates` d'un service, les `route_networks` d'une ligne et les traductions de la ligne.",
  'issues.unusedStopsNote':
    "Seuls les arrêts et les gares sont listés : entrées, nœuds et zones d'embarquement appartiennent à leur gare. Un arrêt dont `fare_rules` utilise le `zone_id` est conservé.",
  'issues.deleteUnused': 'Supprimer les lignes',
  'issues.deleteUnusedConfirm_one':
    'Supprimer {count} ligne inutilisée de `{file}` et les lignes qui ne font que la décrire ? Une seule annulation suffit pour revenir en arrière.',
  'issues.deleteUnusedConfirm_other':
    'Supprimer {count} lignes inutilisées de `{file}` et les lignes qui ne font que les décrire ? Une seule annulation suffit pour revenir en arrière.',
  'issues.redundantExceptions':
    'Lignes `calendar_dates` qui répètent le calendrier',
  'issues.redundantExceptionsNote':
    'Ces exceptions ajoutent une date où le calendrier du service circule déjà, ou en retirent une où il ne circule pas : elles ne changent rien. Les supprimer laisse les dates de circulation de chaque service inchangées.',
  'issues.deleteRedundant': 'Supprimer les exceptions',
  'issues.deleteRedundantApply_one': 'Nettoyer {count} service',
  'issues.deleteRedundantApply_other': 'Nettoyer {count} services',
  'issues.deleteRedundantConfirm':
    'Supprimer {exceptions} de {services} ? Les dates de circulation restent les mêmes. Une seule annulation suffit pour revenir en arrière.',
  'issues.feedStartsLate':
    '`feed_start_date` après la première date de service',
  'issues.feedEndsEarly': '`feed_end_date` avant la dernière date de service',
  'issues.feedInfoWindowNote':
    "Des services de calendar ou `calendar_dates` circulent hors des dates que `feed_info` donne au flux, si bien que validateurs et calculateurs d'itinéraires peuvent ignorer ces jours. Élargir place la date au bord de la période de service ; les services restent tels quels.",
  'issues.widenFeedDates': 'Élargir aux services',
  'issues.widenFeedDatesApply_one': 'Élargir {count} date',
  'issues.widenFeedDatesApply_other': 'Élargir {count} dates',
  'issues.widenFeedDatesConfirm':
    'Placer `{field}` au bord de la période de service ? Une seule annulation suffit pour revenir en arrière.',
  'issues.duplicateShapes': 'Tracés identiques',
  'issues.duplicateShapesNote':
    'Ces tracés ont les mêmes points et le même `shape_dist_traveled` dans le même ordre. Fusionner fait pointer leurs trajets vers le premier tracé de chaque groupe et supprime les autres : chaque trajet dessine la même ligne.',
  'issues.duplicateServices': 'Services qui circulent aux mêmes dates',
  'issues.duplicateServicesNote':
    'Ces services ont la même ligne calendar (jours et période, ou aucune) et les mêmes lignes `calendar_dates`. Fusionner fait pointer leurs trajets et timeframes vers le premier service de chaque groupe et supprime les autres : chaque trajet circule aux mêmes dates.',
  'issues.duplicateStops': 'Arrêts de même nom très proches',
  'issues.duplicateStopsNote':
    "Ces arrêts ont les mêmes `stop_name`, `location_type`, `parent_station`, `platform_code`, `stop_code` et `level_id` et sont à moins de {radius} m l'un de l'autre. Fusionner fait pointer leurs `stop_times`, transfers et arrêts enfants vers le premier arrêt de chaque groupe et supprime les autres. Vérifiez chaque groupe : des arrêts de sens opposés peuvent porter le même nom.",
  'issues.copies': 'Copies : {ids}',
  'issues.mergeInto_one': 'Fusionner {count} copie dans {keep}',
  'issues.mergeInto_other': 'Fusionner {count} copies dans {keep}',
  'issues.merge': 'Fusionner',
  'issues.mergeApply_one': 'Fusionner {count} copie dans son original',
  'issues.mergeApply_other':
    'Fusionner {count} copies, chacune dans son original',
  'issues.mergeConfirm_one':
    "La copie de `{file}` est fusionnée dans la ligne qu'elle duplique, et les lignes qui la nomment pointent vers cette ligne. Une seule annulation suffit pour revenir en arrière.",
  'issues.mergeConfirm_other':
    "Chacune des {count} copies de `{file}` est fusionnée dans la ligne qu'elle duplique, et les lignes qui nomment une copie pointent vers son original. Une seule annulation suffit pour revenir en arrière.",
  'issues.stopsTooClose': "à moins de 2 m d'un autre arrêt",
  'issues.stationsTooClose':
    "qui sont des stations à moins de 2 m d'une autre station",
  'issues.stopTooCloseToStation':
    "à moins de 2 m d'une station qui n'est pas leur `parent_station`",
  'issues.duplicateTrips':
    "avec le même `service_id`, les mêmes arrêts et horaires qu'un autre trajet",
  'issues.blockOverlap':
    'qui chevauchent un autre trajet de leur `block_id` à une date commune',
  'issues.fastTravel': "atteints trop vite depuis l'arrêt précédent",
  'issues.fastTravelFar': 'atteints trop vite depuis un arrêt à plus de 10 km',
  'issues.stopTooFarFromShape': 'à plus de 100 m du tracé de leur trajet',
  'issues.stopTooFarFromShapeUserDistance':
    'à plus de 100 m du tracé de leur trajet à leur `shape_dist_traveled`',
  'issues.stopTooManyMatches':
    "dont l'arrêt correspond au tracé de leur trajet à trop d'endroits",
  'issues.stopsOutOfOrder':
    "dont l'arrêt correspond au tracé de leur trajet avant l'arrêt précédent",
  'check.pass.waiting': 'En attente de la carte',
  'check.pass.starting': 'Vérification du flux',
  'check.pass.running': 'Vérification du flux : {pass}',
  'check.pass.requiredFiles': 'fichiers obligatoires',
  'check.pass.unknownFiles': 'fichiers en trop',
  'check.pass.agencies': 'agences',
  'check.pass.agencyRules': 'règles des agences',
  'check.pass.routes': 'lignes',
  'check.pass.routeRules': 'règles des lignes',
  'check.pass.blockRouteTypes': 'types de ligne par bloc',
  'check.pass.stops': 'arrêts',
  'check.pass.stopAdvice': 'conseils sur les arrêts',
  'check.pass.stopTimes': 'horaires de passage',
  'check.pass.shapes': 'tracés',
  'check.pass.networks': 'réseaux',
  'check.pass.stopAreas': "zones d'arrêts",
  'check.pass.pathways': 'cheminements',
  'check.pass.transfers': 'correspondances',
  'check.pass.flexLocations': 'zones flexibles',
  'check.pass.frequencies': 'fréquences',
  'check.pass.conditionalPresence': 'champs conditionnels',
  'check.pass.riderCategoryDefaults': 'catégories de voyageurs par défaut',
  'check.pass.fareDuplicates': 'tarifs en double',
  'check.pass.foreignKeys': 'références entre fichiers',
  'check.pass.translations': 'traductions',
  'check.pass.fieldWhitespace': 'espaces dans les valeurs',
  'check.pass.fieldValues': 'valeurs des champs',
  'check.pass.constrainedCodes': 'codes',
  'check.pass.references': 'trajets sans horaires',
  'check.pass.shapeCleanup': 'points des tracés',
  'check.pass.routeTextContrast': 'couleurs des lignes',
  'check.pass.unusedRows': 'lignes inutilisées',
  'check.pass.redundantExceptions': 'exceptions redondantes',
  'check.pass.feedInfoWindow': 'dates du flux',
  'check.pass.serviceDates': 'dates de service',
  'check.pass.duplicateShapes': 'tracés en double',
  'check.pass.duplicateServices': 'services en double',
  'check.pass.duplicateStops': 'arrêts en double',
  'check.deep.run': 'Lancer la validation approfondie',
  'check.deep.hint':
    'Contrôles plus lents : arrêts trop proches, trajets en double, blocs qui se chevauchent, vitesse, arrêts face aux tracés.',
  'check.deep.running': 'Validation approfondie en cours : {rule}',
  'check.deep.busy': 'La validation approfondie est en cours',
  'check.deep.done_one':
    "La validation approfondie a trouvé {count} problème. Les résultats restent jusqu'à ce qu'une modification touche les fichiers lus.",
  'check.deep.done_other':
    "La validation approfondie a trouvé {count} problèmes. Les résultats restent jusqu'à ce qu'une modification touche les fichiers lus.",
  'check.deep.failed': 'La validation approfondie a échoué, voir la console',
  'check.deep.marker': 'Trouvé par la validation approfondie.',
  'check.deep.rule.stopDistance': 'arrêts trop proches',
  'check.deep.rule.duplicateTrips': 'trajets en double',
  'check.deep.rule.blockOverlap': 'blocs qui se chevauchent',
  'check.deep.rule.travelSpeed': 'vitesse',
  'check.deep.rule.shapeStops': 'arrêts face aux tracés',
  'check.title': 'Vérifier',
  'check.errors_one': '{count} erreur',
  'check.errors_other': '{count} erreurs',
  'check.warnings_one': '{count} avertissement',
  'check.warnings_other': '{count} avertissements',
  'check.open': 'Ouvrir la vérification',
  'check.actionFailed': '{label} a échoué, voir la console',
  'check.back': 'Retour à la vérification',
  'storage.title': 'Stockage',
  'storage.intro':
    'Le poids du zip exporté, fichier par fichier, et les flux conservés dans ce navigateur',
  'storage.open': 'Ouvrir le stockage',
  'storage.export': "Taille de l'export : {size}",
  'storage.exportNote': 'Chaque fichier du zip exporté et sa part',
  'storage.exportNoteSaves':
    'Chaque fichier du zip exporté et sa part ; les nettoyages économisent environ {size}',
  'storage.exportWhy':
    '{zipped} en zip, {bytes} non compressé. Les économies des nettoyages sont estimées à partir des octets compressés par ligne de chaque fichier.',
  'storage.chartSegment': '`{file}` : {size} ({share})',
  'storage.chartOther_one': 'Autres ({count} fichier) : {size} ({share})',
  'storage.chartOther_other': 'Autres ({count} fichiers) : {size} ({share})',
  'storage.rows_one': '{count} ligne',
  'storage.rows_other': '{count} lignes',
  'storage.fileSize': '{zipped} compressé ({share}), {bytes} non compressé',
  'storage.saves': 'Économise environ {size} : {rows} lignes de `{file}`',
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
  'storage.deleteApply': 'Supprimer {feeds}',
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
  'issues.emptyFile': "Fichiers sans ligne d'en-tête",
  'issues.missingColumn': 'Colonnes obligatoires absentes',
  'issues.invalidCharacter': 'dont `{field}` contient U+FFFD',
  'issues.invalidColor': 'couleur invalide',
  'issues.invalidCurrencyAmount': "avec un montant d'une mauvaise précision",
  'issues.invalidEmail': 'e-mail invalide',
  'issues.nearOrigin': 'avec un point proche de 0, 0',
  'issues.nearPole': "avec un point proche d'un pôle",
  'issues.missingRecommendedField': 'sans un champ recommandé',
  'issues.missingRecommendedFile': 'Fichiers recommandés absents',
  'issues.moreThanOne': 'au-delà de la seule ligne que le fichier admet',
  'issues.mixedCase': 'dont `{field}` ne mêle pas majuscules et minuscules',
  'issues.unknownColumn': 'Colonnes inconnues',
  'issues.unknownColumnNote':
    "Conservée et exportée comme colonne d'extension ; les consommateurs GTFS l'ignorent.",
};
