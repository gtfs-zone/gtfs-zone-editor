import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { validation as en } from '../en/validation';

/** Validation messages, in German. */
export const validation: Translation<typeof en> = {
  'deepRule.stopsTooClose':
    "Haltestelle '{stop}' ist {distance} m von Haltestelle '{other}' entfernt, weniger als 2 m",
  'deepRule.stationsTooClose':
    "Station '{stop}' ist {distance} m von Station '{other}' entfernt, weniger als 2 m",
  'deepRule.stopTooCloseToStation':
    "Haltestelle '{stop}' ist {distance} m von Station '{station}' entfernt, die nicht ihre `parent_station` ist",
  'deepRule.duplicateTrips':
    "Fahrt '{trip}' hat dieselbe `service_id`, dieselben Haltestellen und Zeiten wie Fahrt '{other}'",
  'deepRule.blockOverlap':
    "Fahrt '{trip}' überschneidet sich am {date} mit Fahrt '{other}' der `block_id` '{block}'",
  'deepRule.fastTravel':
    "{speed} km/h über {distance} km von Haltestelle '{from}' zu Haltestelle '{to}' auf Fahrt '{trip}'",
  'deepRule.fastTravelFar':
    "{speed} km/h über {distance} km von Haltestelle '{from}' zur fernen Haltestelle '{to}' auf Fahrt '{trip}'",
  'deepRule.stopTooFarFromShape':
    "Haltestelle '{stop}' ist {distance} m vom Linienverlauf '{shape}' der Fahrt '{trip}' entfernt, am nächsten bei {match}",
  'deepRule.stopTooFarFromShapeUserDistance':
    "Haltestelle '{stop}' ist {distance} m vom Linienverlauf '{shape}' der Fahrt '{trip}' an ihrer `shape_dist_traveled` entfernt ({match})",
  'deepRule.stopTooManyMatches':
    "Haltestelle '{stop}' passt an {count} Stellen auf den Linienverlauf '{shape}' der Fahrt '{trip}', am nächsten bei {match}",
  'deepRule.stopsOutOfOrder':
    "Haltestelle '{stop}' passt bei {match} auf den Linienverlauf '{shape}' der Fahrt '{trip}', vor der vorigen Haltestelle '{prev}'",
  'rule.bothOrNeither':
    '{a} und {b} müssen beide gesetzt oder beide leer gelassen werden',
  'rule.requiredWhen': '`{field}` ist erforderlich, wenn {condition}',
  'rule.forbiddenWhen': '`{field}` ist nicht erlaubt, wenn {condition}',
  'rule.wallClock': '`{field}` muss eine Uhrzeit im Format HH:MM:SS sein',
  'rule.notAfter24': '`{field}` darf nicht später als 24:00:00 sein',
  'cond.transferType': '`transfer_type` {type} ist',
  'cond.transferTypeStops': '`transfer_type` leer, 0, 1, 2 oder 3 ist',
  'cond.window': 'ein Abhol-/Absetzfenster definiert ist',
  'cond.times': '`arrival_time` oder `departure_time` definiert ist',
  'cond.defined': '`{field}` definiert ist',
  'cond.timepoint': '`timepoint`=1 ist',
  'flexRule.oneOf':
    'eines von `stop_id`, `location_group_id` oder `location_id` ist erforderlich',
  'flexRule.exclusive':
    '{fields} schließen sich gegenseitig aus: Geben Sie genau eines an',
  'flexRule.and': ' und ',
  'flexRule.windowRequired':
    'ein Abhol-/Absetzfenster ist erforderlich, wenn `{field}` definiert ist',
  'flexRule.windowForbidden':
    'ein Abhol-/Absetzfenster ist nicht erlaubt, wenn `arrival_time` oder `departure_time` definiert ist',
  'flexRule.windowOrder':
    '`start_pickup_drop_off_window` darf nicht später als `end_pickup_drop_off_window` sein',
  'flexRule.pickupType':
    '`pickup_type` muss 1 oder 2 sein, wenn ein Abhol-/Absetzfenster definiert ist',
  'flexRule.dropOffType':
    '`drop_off_type` muss 1, 2 oder 3 sein, wenn ein Abhol-/Absetzfenster definiert ist',
  'flexRule.continuous':
    '`{field}` muss 1 oder leer sein, wenn ein Abhol-/Absetzfenster definiert ist',
  'flexRule.firstLast':
    '`arrival_time` ist für die erste und letzte Haltestelle einer Fahrt erforderlich',
  'flexRule.pickupForbidden':
    '`pickup_type`={value} ist nicht erlaubt, wenn ein Abhol-/Absetzfenster definiert ist; es muss 1 oder 2 sein',
  'flexRule.pickupEmpty':
    '`pickup_type` muss 1 oder 2 sein, wenn ein Abhol-/Absetzfenster definiert ist; leer entspricht 0',
  'flexRule.dropOffForbidden':
    '`drop_off_type`=0 ist nicht erlaubt, wenn ein Abhol-/Absetzfenster definiert ist; es muss 1, 2 oder 3 sein',
  'flexRule.dropOffEmpty':
    '`drop_off_type` muss 1, 2 oder 3 sein, wenn ein Abhol-/Absetzfenster definiert ist; leer entspricht 0',
  'flexRule.continuousForbidden':
    '`{field}`={value} ist nicht erlaubt, wenn ein Abhol-/Absetzfenster definiert ist; es muss 1 oder leer sein',
  'booking.requiredFor': '`{field}` ist für `booking_type`={type} erforderlich',
  'booking.forbiddenFor':
    '`{field}` ist für `booking_type`={type} nicht erlaubt',
  'booking.startDayMax':
    '`prior_notice_start_day` ist für `booking_type`=1 nicht erlaubt, wenn `prior_notice_duration_max` definiert ist',
  'booking.serviceOnly2':
    '`prior_notice_service_id` ist nur für `booking_type`=2 erlaubt, nicht für `booking_type`={type}',
  'ids.groupTaken':
    '`location_group_id` „{id}“ wird bereits als {owner} verwendet; die ID muss über `stops.txt`, `locations.geojson` und `location_groups.txt` hinweg eindeutig sein',
  'ids.taken':
    '„{id}“ wird bereits als {owner} verwendet; die ID muss über `stops.txt`, `locations.geojson` und `location_groups.txt` hinweg eindeutig sein.',
  'ids.ownerStop': '`stop_id` in `stops.txt`',
  'ids.ownerZone': 'id in `locations.geojson`',
  'ids.ownerGroup': '`location_group_id` in `location_groups.txt`',
  'freq.required': '`{field}` ist erforderlich',
  'freq.invalidTime': '`{field}` „{value}“ ist keine gültige Uhrzeit',
  'freq.endAfterStart': '`end_time` muss später als `start_time` sein',
  'freq.headway':
    '`headway_secs` „{value}“ muss eine positive ganze Zahl von Sekunden sein',
  'freq.exactTimes': '`exact_times` „{value}“ muss 0, 1 oder leer sein',
  'freq.overlap':
    'Taktzeitraum {period} überschneidet sich mit {other} derselben Fahrt',
  'renameRule.empty': 'Die ID darf nicht leer sein',
  'renameRule.whitespace':
    'Die ID darf nicht mit Leerzeichen beginnen oder enden',
  'renameRule.taken': '`{table}` hat bereits eine Zeile mit der ID „{id}“',
  'renameRule.unchanged': 'Die ID ist unverändert',
  'value.mustBeNumber': 'Muss eine Zahl sein',
  'value.required': 'Dieses Feld ist erforderlich',
  'value.invalid': 'Ungültiger Wert',
  'value.month': 'Der Monat muss zwischen 01 und 12 liegen',
  'value.day': 'Der Tag muss zwischen 01 und 31 liegen',
  'value.year': 'Das Jahr muss zwischen 1900 und 2200 liegen',
  'value.timeNumbers': 'Die Uhrzeit muss gültige Zahlen enthalten',
  'value.minutes': 'Die Minuten müssen zwischen 00 und 59 liegen',
  'value.seconds': 'Die Sekunden müssen zwischen 00 und 59 liegen',
  'value.hoursNegative': 'Die Stunden dürfen nicht negativ sein',
  'value.validNumber': 'Muss eine gültige Zahl sein',
  'value.validInteger': 'Muss eine gültige ganze Zahl sein',
  'value.integerNoDecimals':
    'Muss eine ganze Zahl sein (ohne Nachkommastellen)',
  'value.fieldError': '`{field}`: {message}',
  'shapeGeo.noGeometry': 'Dieses Feature hat keine Geometrie.',
  'shapeGeo.multiLine':
    'Ein Linienverlauf ist eine einzelne Linie, dieser MultiLineString hat aber {count} Teile. Fügen Sie sie zuerst zu einem einzigen LineString zusammen.',
  'shapeGeo.notLine':
    'Ein Linienverlauf ist eine Linie, dieses Feature ist aber ein {type}. Zeichnen Sie stattdessen einen LineString.',
  'shapeGeo.tooFew':
    'Ein Linienverlauf braucht mindestens zwei Punkte, diese Linie hat {count}.',
  'shapeGeo.badPoint': 'Punkt {n} hat eine nicht numerische Koordinate.',
  'geoIo.decompress':
    'Die Nutzdaten von geojson.io konnten nicht entpackt werden: {message}',
  'geoIo.encoding':
    'Nicht unterstützte Kodierung der geojson.io-Nutzdaten: Präfix „{gz}“ oder „{json}“ erwartet.',
  'geoIo.nothingPasted': 'Nichts eingefügt.',
  'geoIo.notUrl': 'Das lässt sich nicht als URL lesen.',
  'geoIo.noData':
    'Diese geojson.io-URL enthält keinen Parameter `data`. Zeichnen Sie zuerst etwas oder fügen Sie das GeoJSON selbst ein.',
  'geoIo.notCollection': 'GeoJSON-FeatureCollection erwartet, {type} erhalten.',
  'gpx.noPoints': 'Keine Trackpunkte in der GPX-Datei gefunden',
  'gpx.noValidPoints': 'Keine gültigen Trackpunkte in der GPX-Datei gefunden',
  'coords.invalid': 'Ungültige Koordinaten: lat={lat}, lng={lng}',
  'coords.lat':
    'Ungültiger Breitengrad: {lat}. Muss zwischen -90 und 90 liegen',
  'coords.lng':
    'Ungültiger Längengrad: {lng}. Muss zwischen -180 und 180 liegen',
  'stopRule.stationWithParent':
    "eine Station (`location_type`=1) darf keine `parent_station` haben, gefunden '{parent}'",
  'stopRule.parentRequired':
    '`parent_station` ist für `location_type`={type} erforderlich',
  'stopRule.wrongParentType':
    "`parent_station` '{parent}' hat `location_type`={parentType}; ein `location_type`={type} braucht ein Elternteil mit `location_type`={expected}",
  'stopRule.accessIncorrectLocation':
    '`stop_access` ist für `location_type`={type} verboten',
  'stopRule.accessNoParent':
    '`stop_access` ist verboten, wenn `parent_station` leer ist',
  'stopRule.unexpectedStopTime':
    '`stop_times` nennt diesen Ort mit `location_type`={type}; nur Haltestellen und Bahnsteige (0) dürfen Fahrzeiten haben',
  'stopRule.missingLevel':
    '`level_id` ist für eine Haltestelle an einem Aufzug-Pathway (`pathway_mode`=5) erforderlich',
  'pathwayRule.bidirectionalExitGate':
    'eine Ausgangssperre (`pathway_mode`=7) darf nicht bidirektional sein',
  'pathwayRule.toStation':
    "`{field}` '{stop}' ist eine Station (`location_type`=1); ein Pathway muss an einem Bahnsteig, Eingang, generischen Knoten oder Einstiegsbereich enden",
  'pathwayRule.toPlatformWithBoardingAreas':
    "`{field}` '{stop}' ist ein Bahnsteig mit Einstiegsbereichen; verbinden Sie den Pathway stattdessen mit seinen Einstiegsbereichen",
  'pathwayRule.toStreetAccessStop':
    "`{field}` '{stop}' hat `stop_access`=1 (Zugang von der Straße), daher darf kein Pathway dort enden",
  'pathwayRule.unreachableFromEntrance':
    'kein Eingang erreicht diesen Ort über Pathways',
  'pathwayRule.unreachableToExit':
    'von diesem Ort ist über Pathways kein Ausgang erreichbar',
  'pathwayRule.unreachableBoth':
    'Pathways verbinden diesen Ort mit keinem Eingang und keinem Ausgang',
  'transferRule.stopType':
    "`{field}` '{stop}' hat `location_type`={type}; ein Umstieg muss eine Haltestelle oder einen Bahnsteig (0) oder eine Station (1) nennen",
  'transferRule.tripAndRoute':
    "`{tripField}` '{trip}' fährt auf Linie '{expected}', nicht auf `{routeField}` '{route}'",
  'transferRule.tripAndStop':
    "`{tripField}` '{trip}' hält nicht an `{stopField}` '{stop}'",
  'agencyRule.timezone':
    "`agency_timezone` '{actual}' weicht von dem des ersten Verkehrsunternehmens, '{expected}', ab; alle Verkehrsunternehmen müssen eine Zeitzone teilen",
  'agencyRule.lang':
    "`agency_lang` '{actual}' weicht vom ersten `agency_lang`, '{expected}', ab",
  'agencyRule.missingAgencyId':
    '`agency_id` ist Pflicht, wenn der Feed {count} Verkehrsunternehmen hat',
  'agencyRule.feedLang':
    "`agency_lang` '{lang}' weicht von `feed_info.feed_lang` '{feedLang}' ab; ein mehrsprachiger Feed setzt `feed_lang` auf mul",
  'agencyRule.feedContact':
    '`feed_info` sollte `feed_contact_email` oder `feed_contact_url` angeben',
  'agencyRule.feedDate':
    '{given} ist gesetzt, also sollte {missing} es auch sein',
  'agencyRule.attributionRole':
    'eine Attribution sollte mindestens eines von `is_producer`, `is_operator` und `is_authority` auf 1 setzen',
  'routeRule.shortNameTooLong':
    "`route_short_name` '{name}' ist länger als {max} Zeichen",
  'routeRule.longNameContainsShort':
    "`route_long_name` '{long}' beginnt mit `route_short_name` '{short}'; Apps zeigen oft beide an",
  'routeRule.sameNameAndDesc':
    '`route_desc` wiederholt `{field}`; es sollte die Linie beschreiben, nicht benennen',
  'routeRule.colorContrast':
    '`route_text_color` {text} auf `route_color` {color} unterscheidet sich in der Luma um {difference}, weniger als {min}',
  'routeRule.duplicateName':
    "Linie '{route}' hat dieselben Namen, `route_type` und `agency_id`",
  'routeRule.sameRouteAndAgencyUrl':
    "`route_url` ist die `agency_url` von '{agency}'",
  'routeRule.sameStopAndAgencyUrl':
    "`stop_url` ist die `agency_url` von '{agency}'",
  'routeRule.sameStopAndRouteUrl':
    "`stop_url` ist die `route_url` von '{route}'",
  'routeRule.bikeAllowance':
    "eine Fahrt der Fährlinie '{route}' sollte `bikes_allowed` auf 1 oder 2 setzen",
  'translationRule.withFieldValue':
    "`{field}` '{value}' muss leer sein: diese Übersetzung von `{table}` nennt ihren Text über `field_value`",
  'translationRule.notKeyed':
    "`{field}` '{value}' muss leer sein: Zeilen von `{table}` werden nicht darüber benannt",
  'fieldRule.required': '`{field}` ist erforderlich',
  'fieldRule.character':
    '`{field}` enthält das Ersatzzeichen (U+FFFD), ein Zeichen für eine falsche Textkodierung',
  'fieldRule.url': "`{field}` '{value}' ist keine gültige URL",
  'fieldRule.email': "`{field}` '{value}' ist keine gültige E-Mail-Adresse",
  'fieldRule.color':
    "`{field}` '{value}' ist keine Farbe aus sechs Hexadezimalziffern (RRGGBB)",
  'fieldRule.date': "`{field}` '{value}' ist kein gültiges Datum (YYYYMMDD)",
  'fieldRule.time': "`{field}` '{value}' ist keine gültige Uhrzeit (HH:MM:SS)",
  'fieldRule.integer': "`{field}` '{value}' ist keine ganze Zahl",
  'fieldRule.float': "`{field}` '{value}' ist keine Zahl",
  'fieldRule.outOfRange':
    '`{field}` {value} liegt außerhalb des Bereichs: der Wert muss {range} sein',
  'fieldRule.positive': 'größer als 0',
  'fieldRule.nonNegative': '0 oder größer',
  'fieldRule.nonZero': 'ungleich 0',
  'fieldRule.latitude': 'zwischen -90 und 90',
  'fieldRule.longitude': 'zwischen -180 und 180',
  'fieldRule.rangeOrder': '{end} liegt vor {start}',
  'fieldRule.rangeEqual': '{end} ist gleich {start}, der Bereich ist also leer',
  'fieldRule.nearOrigin':
    'der Punkt {lat}, {lon} liegt weniger als 1 Grad von 0, 0 entfernt, wohl ein Platzhalter',
  'fieldRule.nearPole':
    'der Punkt {lat}, {lon} liegt weniger als 1 Grad von einem Pol entfernt, wohl ein Fehler',
  'fieldRule.currencyAmount':
    '`{field}` {value} sollte {digits} Nachkommastellen haben, wie {currency}',
  'fieldRule.emptyFile': '`{file}` ist leer: es fehlt die Kopfzeile',
  'fieldRule.requiredColumn':
    '`{file}` hat keine Spalte `{field}`, die erforderlich ist',
  'fieldRule.duplicateKey':
    'wiederholt den Primärschlüssel von Zeile {line} ({key})',
  'fieldRule.recommended': '`{field}` wird empfohlen',
  'fieldRule.suggested': '`{field}` sollte ausgefüllt werden',
  'fieldRule.enum':
    "`{field}` '{value}' ist kein Wert, den die GTFS-Referenz definiert",
  'fieldRule.nonAscii':
    "`{field}` '{value}' enthält andere Zeichen als druckbares ASCII, die manche Verbraucher nicht zuordnen können",
  'fieldRule.mixedCase':
    "`{field}` '{value}' sollte in Groß- und Kleinschreibung stehen, wie Fahrgäste es lesen",
  'fieldRule.moreThanOne': '`{file}` erlaubt eine Zeile, hat aber {count}',
  'fieldRule.unknownColumn':
    '`{file}` hat eine Spalte `{field}`, die die GTFS-Referenz nicht definiert',
  'stopRule.sameNameAndDescription':
    "`stop_desc` '{desc}' wiederholt `stop_name`; beschreiben Sie stattdessen den Ort",
  'stopRule.childTooFar':
    "diese Haltestelle liegt {distance} m von ihrer `parent_station` '{parent}' entfernt, mehr als {limit} m",
  'stopRule.platformWithoutParent':
    "dieser Bahnsteig (`platform_code` '{code}') hat keine `parent_station`",
  'stopRule.parentMissingTimezone':
    "`stop_timezone` '{timezone}' wird ignoriert: `parent_station` '{parent}' hat keine `stop_timezone`, und ein Ort übernimmt die seines Elternorts",
  'stopRule.childFar':
    "diese Haltestelle liegt {distance} m von ihrer `parent_station` '{parent}' entfernt, mehr als {limit} m",
  'stopRule.withoutZone':
    '`zone_id` ist leer, aber eine Linie, die `fare_rules` nach Zonen bepreist, hält hier',
  'pathwayRule.irrelevantMaxSlope':
    '`max_slope`={slope} gilt nur für Gehwege (1) und Fahrsteige (3), nicht für `pathway_mode`={mode}',
  'pathwayRule.loop': "`from_stop_id` und `to_stop_id` sind beide '{stop}'",
  'pathwayRule.danglingNode':
    "die Pathways dieses generischen Knotens führen nur zu einem Ort, '{stop}'",
  'transferRule.distance':
    "`from_stop_id` '{from}' und `to_stop_id` '{to}' liegen {km} km auseinander",
  'transferRule.midTripFrom':
    "ein Umstieg mit Sitzenbleiben verlässt `{tripField}` '{trip}' an der letzten Haltestelle, nicht an `{stopField}` '{stop}'",
  'transferRule.midTripTo':
    "ein Umstieg mit Sitzenbleiben steigt in `{tripField}` '{trip}' an der ersten Haltestelle ein, nicht an `{stopField}` '{stop}'",
  'transferRule.inSeatRouteType':
    "`from_route_id` '{fromRoute}' hat `route_type`={fromType}, `to_route_id` '{toRoute}' hat `route_type`={toType}",
  'transferRule.walkingSpeed':
    '`min_transfer_time`={time} s ist zu kurz, um {distance} m mit {speed} m/s zu gehen',
  'calendarRule.noActiveDay': 'monday bis sunday sind alle 0',
  'calendarRule.expired': 'der Dienst fährt zuletzt am {date}, vor heute',
  'calendarRule.feedExpiration':
    '`feed_end_date` {date} liegt innerhalb von {days} Tagen; veröffentlichen Sie einen Feed, der mindestens bis {suggested} gilt',
  'calendarRule.futureFeed':
    '`feed_start_date` {date} liegt nach heute ({today})',
  'calendarRule.futureCalendar':
    'vor {date} fährt kein Dienst, das ist nach heute ({today})',
  'calendarRule.gap': 'keiner zwischen {from} und {to} ({days} Tage)',
  'calendarRule.bigGap': 'der Dienst pausiert: {gaps}',
  'calendarRule.extendsFar':
    'der Dienst fährt bis {date}, mehr als {days} Tage ab heute',
  'calendarRule.feedBeyondWindow':
    '`feed_info` gilt von {feedStart} bis {feedEnd}, die Dienste fahren aber von {start} bis {end}, mehr als {days} Tage Abstand',
  'fareRule.transferCountRequired':
    '`transfer_count` ist erforderlich, wenn `from_leg_group_id` gleich `to_leg_group_id` ist',
  'fareRule.transferCountInvalid':
    "`transfer_count` '{value}' muss -1 (unbegrenzt) oder mindestens 1 sein",
  'fareRule.transferCountForbidden':
    '`transfer_count` ist nicht erlaubt, wenn `from_leg_group_id` sich von `to_leg_group_id` unterscheidet',
  'fareRule.duplicateMedia':
    "dieselben `fare_media_name` und `fare_media_type` wie `fare_media_id` '{first}'",
  'fareRule.timeframeOverlap':
    "`start_time` '{start}' liegt vor `end_time` '{end}' von Zeile {line}, die dieselbe `timeframe_group_id` und `service_id` hat",
  'booking.durationOrder':
    '`prior_notice_duration_max` darf nicht kleiner als `prior_notice_duration_min` sein',
  'booking.lastDayAfterStart':
    '`prior_notice_last_day` darf nicht größer als `prior_notice_start_day` sein',
  'geoRule.unknownElement':
    "'{element}' ist kein Element, das die GTFS-Spezifikation für `locations.geojson` definiert",
  'geoRule.missingElement': "das erforderliche Element '{element}' fehlt",
  'geoRule.rootType':
    "type ist '{type}'; `locations.geojson` muss eine FeatureCollection sein",
  'geoRule.featureType':
    "type ist '{type}'; jedes Feature muss den type Feature haben",
  'geoRule.invalidGeometry': 'die {type}-Geometrie ist ungültig: {reason}',
  'flexRule.missingRecord':
    'eine Fahrt innerhalb einer `{field}` braucht zwei `stop_times`-Einträge auf der Fahrt, und diese Fahrt hat nur einen',
  'flexRule.zoneOverlap':
    "`location_id` überschneidet sich mit `location_id` '{other}' bei `stop_sequence` {seq}, in einem sich überschneidenden Abhol- und Absetzfenster mit demselben `pickup_type` oder `drop_off_type`",
  'flexRule.bookingRuleMissing':
    '`{field}` wird empfohlen, wenn `{typeField}`=2',
  'flexRule.routeContinuous':
    "`{field}`={value} ist nicht erlaubt, weil Fahrt '{trip}' dieser Linie ein Abhol- und Absetzfenster hat; der Wert muss 1 oder leer sein",
  'tripRule.onlyArrivalOrDeparture':
    '{present} ist gesetzt, aber {missing} ist leer; beide oder keines angeben',
  'tripRule.arrivalBeforePreviousDeparture':
    '`arrival_time` {arrival} liegt vor der vorigen `departure_time` {departure}',
  'tripRule.timepointWithoutTimes': '`timepoint`=1, aber `{field}` ist leer',
  'tripRule.missingTimepointValue':
    'hat eine Zeit, aber keinen `timepoint`; 1 für eine exakte, 0 für eine ungefähre Zeit angeben',
  'tripRule.missingTripEdge':
    'die erste und letzte Haltestelle einer Fahrt brauchen `{field}`',
  'tripRule.sameTimeRun':
    '{count} aufeinanderfolgende `stop_times` teilen die Zeit {time}',
  'tripRule.forbiddenDistance':
    '`shape_dist_traveled` ist an einer Zeile ohne `stop_id` gesetzt',
  'tripRule.decreasingDistance':
    '`shape_dist_traveled` {dist} liegt nicht über dem der vorigen Haltestelle ({prev})',
  'tripRule.unusable':
    'die Fahrt hat nur eine stop_time, niemand kann sie nutzen',
  'tripRule.distanceExceedsShape':
    "die `shape_dist_traveled` der letzten stop_time ({dist}) liegt über der größten von Shape '{shape}' ({max}); ihre letzte Haltestelle liegt {metres} m von diesem Punkt",
  'tripRule.headsignMatchesStop':
    "`trip_headsign` '{headsign}' ist der Name von Haltestelle '{stop}', die nicht die letzte ist",
  'tripRule.distancesNoShapeDistances':
    "die `stop_times` tragen `shape_dist_traveled`, aber Shape '{shape}' fehlt es an manchen Punkten",
  'tripRule.blockRouteTypes':
    "die Fahrten von `block_id` '{block}' fahren auf `route_type` {types}",
  'shapeRule.singlePoint': 'der Shape hat nur einen Punkt',
  'shapeRule.decreasing':
    '`shape_dist_traveled` {dist} liegt unter dem des vorigen Punkts ({prev})',
  'shapeRule.equalSameCoordinates':
    'wiederholt den vorigen Punkt: gleiche Koordinaten und `shape_dist_traveled`',
  'shapeRule.equalDiffCoordinates':
    '`shape_dist_traveled` {dist} gleicht dem des vorigen Punkts, {metres} m entfernt',
};
