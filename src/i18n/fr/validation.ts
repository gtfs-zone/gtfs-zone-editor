import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { validation as en } from '../en/validation';

/** Validation messages, in French. */
export const validation: Translation<typeof en> = {
  'deepRule.stopsTooClose':
    "l'arrêt '{stop}' est à {distance} m de l'arrêt '{other}', moins de 2 m",
  'deepRule.stationsTooClose':
    "la station '{stop}' est à {distance} m de la station '{other}', moins de 2 m",
  'deepRule.stopTooCloseToStation':
    "l'arrêt '{stop}' est à {distance} m de la station '{station}', qui n'est pas sa `parent_station`",
  'deepRule.duplicateTrips':
    "le trajet '{trip}' a le même `service_id`, les mêmes arrêts et horaires que le trajet '{other}'",
  'deepRule.blockOverlap':
    "le trajet '{trip}' chevauche le trajet '{other}' du `block_id` '{block}' le {date}",
  'deepRule.fastTravel':
    "{speed} km/h sur {distance} km de l'arrêt '{from}' à l'arrêt '{to}' du trajet '{trip}'",
  'deepRule.fastTravelFar':
    "{speed} km/h sur {distance} km de l'arrêt '{from}' à l'arrêt lointain '{to}' du trajet '{trip}'",
  'deepRule.stopTooFarFromShape':
    "l'arrêt '{stop}' est à {distance} m du tracé '{shape}' du trajet '{trip}', au plus près en {match}",
  'deepRule.stopTooFarFromShapeUserDistance':
    "l'arrêt '{stop}' est à {distance} m du tracé '{shape}' du trajet '{trip}' à sa `shape_dist_traveled` ({match})",
  'deepRule.stopTooManyMatches':
    "l'arrêt '{stop}' correspond au tracé '{shape}' du trajet '{trip}' à {count} endroits, au plus près en {match}",
  'deepRule.stopsOutOfOrder':
    "l'arrêt '{stop}' correspond au tracé '{shape}' du trajet '{trip}' en {match}, avant l'arrêt précédent '{prev}'",
  'rule.bothOrNeither':
    '{a} et {b} doivent être renseignés tous les deux, ou laissés vides tous les deux',
  'rule.requiredWhen': '`{field}` est obligatoire quand {condition}',
  'rule.forbiddenWhen': '`{field}` est interdit quand {condition}',
  'rule.wallClock': '`{field}` doit être une heure au format HH:MM:SS',
  'rule.notAfter24': '`{field}` ne doit pas dépasser 24:00:00',
  'cond.transferType': '`transfer_type` vaut {type}',
  'cond.transferTypeStops': '`transfer_type` est vide, 0, 1, 2 ou 3',
  'cond.window': 'une plage de prise en charge/dépose est définie',
  'cond.times': '`arrival_time` ou `departure_time` est défini',
  'cond.defined': '`{field}` est défini',
  'cond.timepoint': '`timepoint`=1',
  'flexRule.oneOf':
    'un de `stop_id`, `location_group_id` ou `location_id` est obligatoire',
  'flexRule.exclusive':
    "{fields} s'excluent mutuellement : n'en renseignez qu'un",
  'flexRule.and': ' et ',
  'flexRule.windowRequired':
    'une plage de prise en charge/dépose est obligatoire quand `{field}` est défini',
  'flexRule.windowForbidden':
    'une plage de prise en charge/dépose est interdite quand `arrival_time` ou `departure_time` est défini',
  'flexRule.windowOrder':
    '`start_pickup_drop_off_window` ne doit pas être postérieur à `end_pickup_drop_off_window`',
  'flexRule.pickupType':
    '`pickup_type` doit valoir 1 ou 2 quand une plage de prise en charge/dépose est définie',
  'flexRule.dropOffType':
    '`drop_off_type` doit valoir 1, 2 ou 3 quand une plage de prise en charge/dépose est définie',
  'flexRule.continuous':
    '`{field}` doit valoir 1 ou être vide quand une plage de prise en charge/dépose est définie',
  'flexRule.firstLast':
    "`arrival_time` est obligatoire pour le premier et le dernier arrêt d'un voyage",
  'flexRule.pickupForbidden':
    '`pickup_type`={value} est interdit quand une plage de prise en charge/dépose est définie ; il doit valoir 1 ou 2',
  'flexRule.pickupEmpty':
    '`pickup_type` doit valoir 1 ou 2 quand une plage de prise en charge/dépose est définie ; vide équivaut à 0',
  'flexRule.dropOffForbidden':
    '`drop_off_type`=0 est interdit quand une plage de prise en charge/dépose est définie ; il doit valoir 1, 2 ou 3',
  'flexRule.dropOffEmpty':
    '`drop_off_type` doit valoir 1, 2 ou 3 quand une plage de prise en charge/dépose est définie ; vide équivaut à 0',
  'flexRule.continuousForbidden':
    '`{field}`={value} est interdit quand une plage de prise en charge/dépose est définie ; il doit valoir 1 ou être vide',
  'booking.requiredFor': '`{field}` est obligatoire pour `booking_type`={type}',
  'booking.forbiddenFor': '`{field}` est interdit pour `booking_type`={type}',
  'booking.startDayMax':
    '`prior_notice_start_day` est interdit pour `booking_type`=1 quand `prior_notice_duration_max` est défini',
  'booking.serviceOnly2':
    "`prior_notice_service_id` n'est autorisé que pour `booking_type`=2, pas `booking_type`={type}",
  'ids.groupTaken':
    "`location_group_id` « {id} » est déjà utilisé comme {owner} ; l'ID doit être unique dans `stops.txt`, `locations.geojson` et `location_groups.txt`",
  'ids.taken':
    "« {id} » est déjà utilisé comme {owner} ; l'ID doit être unique dans `stops.txt`, `locations.geojson` et `location_groups.txt`.",
  'ids.ownerStop': '`stop_id` de `stops.txt`',
  'ids.ownerZone': 'id de `locations.geojson`',
  'ids.ownerGroup': '`location_group_id` de `location_groups.txt`',
  'freq.required': '`{field}` est obligatoire',
  'freq.invalidTime': "`{field}` « {value} » n'est pas une heure valide",
  'freq.endAfterStart': '`end_time` doit être postérieur à `start_time`',
  'freq.headway':
    '`headway_secs` « {value} » doit être un nombre entier positif de secondes',
  'freq.exactTimes': '`exact_times` « {value} » doit valoir 0, 1 ou être vide',
  'freq.overlap':
    'la période de fréquence {period} chevauche {other} sur le même voyage',
  'renameRule.empty': "L'ID ne peut pas être vide",
  'renameRule.whitespace': "L'ID ne peut pas commencer ni finir par un espace",
  'renameRule.taken': "`{table}` a déjà une ligne avec l'ID « {id} »",
  'renameRule.unchanged': "L'ID n'a pas changé",
  'value.mustBeNumber': 'Doit être un nombre',
  'value.required': 'Ce champ est obligatoire',
  'value.invalid': 'Valeur invalide',
  'value.month': 'Le mois doit être compris entre 01 et 12',
  'value.day': 'Le jour doit être compris entre 01 et 31',
  'value.year': "L'année doit être comprise entre 1900 et 2200",
  'value.timeNumbers': "L'heure doit contenir des nombres valides",
  'value.minutes': 'Les minutes doivent être comprises entre 00 et 59',
  'value.seconds': 'Les secondes doivent être comprises entre 00 et 59',
  'value.hoursNegative': 'Les heures ne peuvent pas être négatives',
  'value.validNumber': 'Doit être un nombre valide',
  'value.validInteger': 'Doit être un entier valide',
  'value.integerNoDecimals': 'Doit être un entier (sans décimales)',
  'value.fieldError': '`{field}` : {message}',
  'shapeGeo.noGeometry': "Cette feature n'a pas de géométrie.",
  'shapeGeo.multiLine':
    "Un tracé est une seule ligne, mais ce MultiLineString a {count} parties. Réunissez-les d'abord en une seule LineString.",
  'shapeGeo.notLine':
    'Un tracé est une ligne, mais cette feature est un {type}. Tracez plutôt une LineString.',
  'shapeGeo.tooFew':
    "Un tracé a besoin d'au moins deux points, cette ligne en a {count}.",
  'shapeGeo.badPoint': 'Le point {n} a une coordonnée non numérique.',
  'geoIo.decompress':
    'Impossible de décompresser les données geojson.io : {message}',
  'geoIo.encoding':
    'Encodage des données geojson.io non pris en charge : préfixe « {gz} » ou « {json} » attendu.',
  'geoIo.nothingPasted': "Rien n'a été collé.",
  'geoIo.notUrl': "Ce n'est pas une URL valide.",
  'geoIo.noData':
    "Cette URL geojson.io n'a pas de paramètre `data`. Tracez d'abord quelque chose, ou collez directement le GeoJSON.",
  'geoIo.notCollection': 'FeatureCollection GeoJSON attendue, reçu : {type}.',
  'gpx.noPoints': 'Aucun point de trace dans le fichier GPX',
  'gpx.noValidPoints': 'Aucun point de trace valide dans le fichier GPX',
  'coords.invalid': 'Coordonnées invalides : lat={lat}, lng={lng}',
  'coords.lat': 'Latitude invalide : {lat}. Doit être comprise entre -90 et 90',
  'coords.lng':
    'Longitude invalide : {lng}. Doit être comprise entre -180 et 180',
  'stopRule.stationWithParent':
    "une station (`location_type`=1) ne doit pas avoir de `parent_station`, trouvé '{parent}'",
  'stopRule.parentRequired':
    '`parent_station` est obligatoire pour `location_type`={type}',
  'stopRule.wrongParentType':
    "`parent_station` '{parent}' a `location_type`={parentType} ; un `location_type`={type} demande un parent de `location_type`={expected}",
  'stopRule.accessIncorrectLocation':
    '`stop_access` est interdit pour `location_type`={type}',
  'stopRule.accessNoParent':
    '`stop_access` est interdit quand `parent_station` est vide',
  'stopRule.unexpectedStopTime':
    '`stop_times` nomme ce lieu de `location_type`={type} ; seuls les arrêts et quais (0) peuvent avoir des horaires',
  'stopRule.missingLevel':
    '`level_id` est obligatoire pour un arrêt relié par un ascenseur (`pathway_mode`=5)',
  'pathwayRule.bidirectionalExitGate':
    'un portique de sortie (`pathway_mode`=7) ne doit pas être bidirectionnel',
  'pathwayRule.toStation':
    "`{field}` '{stop}' est une station (`location_type`=1) ; un pathway doit aboutir à un quai, une entrée, un nœud générique ou une zone d'embarquement",
  'pathwayRule.toPlatformWithBoardingAreas':
    "`{field}` '{stop}' est un quai avec des zones d'embarquement ; reliez plutôt le pathway à ses zones d'embarquement",
  'pathwayRule.toStreetAccessStop':
    "`{field}` '{stop}' a `stop_access`=1 (accès depuis la rue), aucun pathway ne doit y aboutir",
  'pathwayRule.unreachableFromEntrance':
    "aucune entrée n'atteint ce lieu par les pathways",
  'pathwayRule.unreachableToExit':
    "aucune sortie n'est accessible depuis ce lieu par les pathways",
  'pathwayRule.unreachableBoth':
    'les pathways ne relient ce lieu à aucune entrée ni aucune sortie',
  'transferRule.stopType':
    "`{field}` '{stop}' a `location_type`={type} ; une correspondance doit nommer un arrêt ou quai (0) ou une station (1)",
  'transferRule.tripAndRoute':
    "`{tripField}` '{trip}' circule sur la ligne '{expected}', pas sur `{routeField}` '{route}'",
  'transferRule.tripAndStop':
    "`{tripField}` '{trip}' ne dessert pas `{stopField}` '{stop}'",
  'agencyRule.timezone':
    "`agency_timezone` '{actual}' diffère de celui de la première agence, '{expected}' ; toutes les agences doivent partager un fuseau horaire",
  'agencyRule.lang':
    "`agency_lang` '{actual}' diffère du premier `agency_lang`, '{expected}'",
  'agencyRule.missingAgencyId':
    '`agency_id` est obligatoire quand le flux compte {count} agences',
  'agencyRule.feedLang':
    "`agency_lang` '{lang}' diffère de `feed_info.feed_lang` '{feedLang}' ; un flux en plusieurs langues met `feed_lang` à mul",
  'agencyRule.feedContact':
    '`feed_info` devrait donner `feed_contact_email` ou `feed_contact_url`',
  'agencyRule.feedDate':
    "{given} est renseigné, {missing} devrait donc l'être aussi",
  'agencyRule.attributionRole':
    'une attribution devrait mettre au moins un de `is_producer`, `is_operator` et `is_authority` à 1',
  'routeRule.shortNameTooLong':
    "`route_short_name` '{name}' dépasse {max} caractères",
  'routeRule.longNameContainsShort':
    "`route_long_name` '{long}' commence par `route_short_name` '{short}' ; les applications affichent souvent les deux",
  'routeRule.sameNameAndDesc':
    '`route_desc` répète `{field}` ; il devrait décrire la ligne, pas la nommer',
  'routeRule.colorContrast':
    '`route_text_color` {text} sur `route_color` {color} diffère en luma de {difference}, moins de {min}',
  'routeRule.duplicateName':
    "la ligne '{route}' a les mêmes noms, `route_type` et `agency_id`",
  'routeRule.sameRouteAndAgencyUrl':
    "`route_url` est l'`agency_url` de '{agency}'",
  'routeRule.sameStopAndAgencyUrl':
    "`stop_url` est l'`agency_url` de '{agency}'",
  'routeRule.sameStopAndRouteUrl': "`stop_url` est le `route_url` de '{route}'",
  'routeRule.bikeAllowance':
    "un trajet de la ligne de ferry '{route}' devrait mettre `bikes_allowed` à 1 ou 2",
  'translationRule.withFieldValue':
    "`{field}` '{value}' doit être vide : cette traduction de `{table}` désigne son texte par `field_value`",
  'translationRule.notKeyed':
    "`{field}` '{value}' doit être vide : les lignes de `{table}` ne sont pas désignées par ce champ",
  'fieldRule.required': '`{field}` est obligatoire',
  'fieldRule.character':
    "`{field}` contient le caractère de remplacement (U+FFFD), signe d'un mauvais encodage du texte",
  'fieldRule.url': "`{field}` « {value} » n'est pas une URL valide",
  'fieldRule.email':
    "`{field}` « {value} » n'est pas une adresse e-mail valide",
  'fieldRule.color':
    "`{field}` « {value} » n'est pas une couleur de six chiffres hexadécimaux (RRGGBB)",
  'fieldRule.date':
    "`{field}` « {value} » n'est pas une date valide (YYYYMMDD)",
  'fieldRule.time':
    "`{field}` « {value} » n'est pas une heure valide (HH:MM:SS)",
  'fieldRule.integer': "`{field}` « {value} » n'est pas un entier",
  'fieldRule.float': "`{field}` « {value} » n'est pas un nombre",
  'fieldRule.outOfRange':
    '`{field}` {value} est hors limites : il doit être {range}',
  'fieldRule.positive': 'supérieur à 0',
  'fieldRule.nonNegative': 'supérieur ou égal à 0',
  'fieldRule.nonZero': 'différent de 0',
  'fieldRule.latitude': 'compris entre -90 et 90',
  'fieldRule.longitude': 'compris entre -180 et 180',
  'fieldRule.rangeOrder': '{end} précède {start}',
  'fieldRule.rangeEqual':
    "{end} est égal à {start}, l'intervalle est donc vide",
  'fieldRule.nearOrigin':
    'le point {lat}, {lon} est à moins de 1 degré de 0, 0, sans doute une valeur provisoire',
  'fieldRule.nearPole':
    "le point {lat}, {lon} est à moins de 1 degré d'un pôle, sans doute une erreur",
  'fieldRule.currencyAmount':
    '`{field}` {value} devrait avoir {digits} décimales, comme {currency}',
  'fieldRule.emptyFile': "`{file}` est vide : il n'a pas de ligne d'en-tête",
  'fieldRule.requiredColumn':
    "`{file}` n'a pas de colonne `{field}`, qui est obligatoire",
  'fieldRule.duplicateKey': 'répète la clé primaire de la ligne {line} ({key})',
  'fieldRule.recommended': '`{field}` est recommandé',
  'fieldRule.suggested': "`{field}` mérite d'être renseigné",
  'fieldRule.enum':
    "`{field}` « {value} » n'est pas une valeur définie par la référence GTFS",
  'fieldRule.nonAscii':
    "`{field}` « {value} » contient des caractères autres que l'ASCII imprimable, que certains consommateurs ne savent pas apparier",
  'fieldRule.mixedCase':
    '`{field}` « {value} » devrait mêler majuscules et minuscules, comme les voyageurs le lisent',
  'fieldRule.moreThanOne': "`{file}` n'admet qu'une ligne, mais en a {count}",
  'fieldRule.unknownColumn':
    '`{file}` a une colonne `{field}` que la référence GTFS ne définit pas',
  'stopRule.sameNameAndDescription':
    "`stop_desc` '{desc}' répète `stop_name` ; décrivez plutôt le lieu",
  'stopRule.childTooFar':
    "cet arrêt est à {distance} m de sa `parent_station` '{parent}', plus de {limit} m",
  'stopRule.platformWithoutParent':
    "ce quai (`platform_code` '{code}') n'a pas de `parent_station`",
  'stopRule.parentMissingTimezone':
    "`stop_timezone` '{timezone}' est ignoré : la `parent_station` '{parent}' n'a pas de `stop_timezone`, et un lieu prend celui de son parent",
  'stopRule.childFar':
    "cet arrêt est à {distance} m de sa `parent_station` '{parent}', plus de {limit} m",
  'stopRule.withoutZone':
    '`zone_id` est vide, mais une ligne que `fare_rules` tarife par zones dessert cet arrêt',
  'pathwayRule.irrelevantMaxSlope':
    "`max_slope`={slope} ne s'applique qu'aux couloirs (1) et trottoirs roulants (3), pas à `pathway_mode`={mode}",
  'pathwayRule.loop':
    "`from_stop_id` et `to_stop_id` valent tous deux '{stop}'",
  'pathwayRule.danglingNode':
    "les pathways de ce nœud générique ne mènent qu'à un seul lieu, '{stop}'",
  'transferRule.distance':
    "`from_stop_id` '{from}' et `to_stop_id` '{to}' sont à {km} km l'un de l'autre",
  'transferRule.midTripFrom':
    "une correspondance à bord quitte `{tripField}` '{trip}' à son dernier arrêt, pas à `{stopField}` '{stop}'",
  'transferRule.midTripTo':
    "une correspondance à bord rejoint `{tripField}` '{trip}' à son premier arrêt, pas à `{stopField}` '{stop}'",
  'transferRule.inSeatRouteType':
    "`from_route_id` '{fromRoute}' a `route_type`={fromType}, `to_route_id` '{toRoute}' a `route_type`={toType}",
  'transferRule.walkingSpeed':
    '`min_transfer_time`={time} s est trop court pour marcher {distance} m à {speed} m/s',
  'calendarRule.noActiveDay': 'monday à sunday valent tous 0',
  'calendarRule.expired':
    "le service circule pour la dernière fois le {date}, avant aujourd'hui",
  'calendarRule.feedExpiration':
    "`feed_end_date` {date} tombe dans les {days} jours ; publiez un flux valide jusqu'au {suggested} au moins",
  'calendarRule.futureFeed':
    "`feed_start_date` {date} est après aujourd'hui ({today})",
  'calendarRule.futureCalendar':
    "aucun service ne circule avant le {date}, après aujourd'hui ({today})",
  'calendarRule.gap': 'aucun entre le {from} et le {to} ({days} jours)',
  'calendarRule.bigGap': "le service s'interrompt : {gaps}",
  'calendarRule.extendsFar':
    "le service circule jusqu'au {date}, à plus de {days} jours d'ici",
  'calendarRule.feedBeyondWindow':
    "`feed_info` couvre du {feedStart} au {feedEnd}, mais les services circulent du {start} au {end}, plus de {days} jours d'écart",
  'fareRule.transferCountRequired':
    '`transfer_count` est obligatoire quand `from_leg_group_id` est égal à `to_leg_group_id`',
  'fareRule.transferCountInvalid':
    "`transfer_count` '{value}' doit valoir -1 (sans limite) ou au moins 1",
  'fareRule.transferCountForbidden':
    '`transfer_count` est interdit quand `from_leg_group_id` diffère de `to_leg_group_id`',
  'fareRule.duplicateMedia':
    "mêmes `fare_media_name` et `fare_media_type` que `fare_media_id` '{first}'",
  'fareRule.timeframeOverlap':
    "`start_time` '{start}' est avant `end_time` '{end}' de la ligne {line}, qui a les mêmes `timeframe_group_id` et `service_id`",
  'booking.durationOrder':
    '`prior_notice_duration_max` ne doit pas être inférieur à `prior_notice_duration_min`',
  'booking.lastDayAfterStart':
    '`prior_notice_last_day` ne doit pas être supérieur à `prior_notice_start_day`',
  'geoRule.unknownElement':
    "'{element}' n'est pas un membre que la spécification GTFS définit pour `locations.geojson`",
  'geoRule.missingElement': "le membre obligatoire '{element}' est absent",
  'geoRule.rootType':
    "type vaut '{type}' ; `locations.geojson` doit être une FeatureCollection",
  'geoRule.featureType':
    "type vaut '{type}' ; chaque entité doit avoir le type Feature",
  'geoRule.invalidGeometry': 'la géométrie {type} est invalide : {reason}',
  'flexRule.missingRecord':
    "un déplacement au sein d'un même `{field}` demande deux enregistrements `stop_times` sur le trajet, et ce trajet n'en a qu'un",
  'flexRule.zoneOverlap':
    "`location_id` chevauche `location_id` '{other}' au `stop_sequence` {seq}, dans une fenêtre de prise en charge ou de dépose qui se chevauche, avec le même `pickup_type` ou `drop_off_type`",
  'flexRule.bookingRuleMissing':
    '`{field}` est recommandé quand `{typeField}`=2',
  'flexRule.routeContinuous':
    "`{field}`={value} est interdit car le trajet '{trip}' de cette ligne a une fenêtre de prise en charge ou de dépose ; il doit valoir 1 ou être vide",
  'tripRule.onlyArrivalOrDeparture':
    '{present} est renseigné mais {missing} est vide ; donnez les deux ou aucun',
  'tripRule.arrivalBeforePreviousDeparture':
    '`arrival_time` {arrival} précède le `departure_time` précédent {departure}',
  'tripRule.timepointWithoutTimes': '`timepoint`=1 mais `{field}` est vide',
  'tripRule.missingTimepointValue':
    'a un horaire mais pas de `timepoint` ; donnez 1 pour un horaire exact, 0 pour un horaire approximatif',
  'tripRule.missingTripEdge':
    "le premier et le dernier arrêt d'un voyage exigent `{field}`",
  'tripRule.sameTimeRun':
    "{count} `stop_times` consécutifs partagent l'heure {time}",
  'tripRule.forbiddenDistance':
    '`shape_dist_traveled` est renseigné sur une ligne sans `stop_id`',
  'tripRule.decreasingDistance':
    "`shape_dist_traveled` {dist} ne dépasse pas celui de l'arrêt précédent ({prev})",
  'tripRule.unusable':
    "le voyage n'a qu'un stop_time, personne ne peut donc l'emprunter",
  'tripRule.distanceExceedsShape':
    "le `shape_dist_traveled` du dernier stop_time ({dist}) dépasse le plus grand du tracé '{shape}' ({max}) ; son dernier arrêt est à {metres} m de ce point",
  'tripRule.headsignMatchesStop':
    "`trip_headsign` '{headsign}' est le nom de l'arrêt '{stop}', qui n'est pas le dernier",
  'tripRule.distancesNoShapeDistances':
    "les `stop_times` portent `shape_dist_traveled` mais il manque sur certains points du tracé '{shape}'",
  'tripRule.blockRouteTypes':
    "les voyages du `block_id` '{block}' circulent sur les `route_type` {types}",
  'shapeRule.singlePoint': "le tracé n'a qu'un point",
  'shapeRule.decreasing':
    '`shape_dist_traveled` {dist} est inférieur à celui du point précédent ({prev})',
  'shapeRule.equalSameCoordinates':
    'répète le point précédent : mêmes coordonnées et même `shape_dist_traveled`',
  'shapeRule.equalDiffCoordinates':
    '`shape_dist_traveled` {dist} égale celui du point précédent, à {metres} m',
};
