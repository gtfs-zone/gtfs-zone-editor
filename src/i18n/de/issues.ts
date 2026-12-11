import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { issues as en } from '../en/issues';

/** Feed issues, in German. */
export const issues: Translation<typeof en> = {
  'issues.rows': '`{file}`: Zeilen {text}',
  'issues.missingRequiredField': 'denen ein Pflichtfeld fehlt',
  'issues.missingRequiredFile': 'Fehlende Pflichtdateien',
  'issues.emptyRequiredFile': 'Leere Pflichtdateien',
  'issues.routesBadAgency':
    'Linien mit einer `agency_id`, die nicht in `agency.txt` steht',
  'issues.badRefField':
    '`{file}`: Zeilen mit einem nicht vorhandenen `{field}`',
  'issues.badRef':
    '`{file}`: Zeilen, die auf einen nicht vorhandenen Datensatz verweisen',
  'issues.routesBadAgencyNote':
    'Diese Linien erscheinen unter keinem Verkehrsunternehmen, bis `agency_id` korrigiert ist.',
  'issues.invalidDate': 'mit ungültigem Datum',
  'issues.invalidTime': 'mit ungültiger Uhrzeit',
  'issues.invalidNumber': 'mit ungültiger Zahl',
  'issues.invalidUrl': 'mit ungültiger URL',
  'issues.invalidCode':
    '`{file}`: Zeilen, deren `{field}` kein gültiger Code ist',
  'issues.value': 'Wert',
  'issues.invalidGeometry': '`{file}`: Zonen mit ungültiger Geometrie',
  'issues.conditional': 'denen ein bedingt erforderliches Feld fehlt',
  'issues.invalidArea': 'mit ungültiger Bereichszuordnung',
  'issues.translationUnknownField':
    'mit Übersetzungen eines Feldes, das die Tabelle nicht hat',
  'issues.translationOrphanedRecord':
    'mit Übersetzungen eines nicht vorhandenen Datensatzes',
  'issues.translationOrphanedValue':
    'mit Übersetzungen eines `field_value`, den keine Zeile mehr enthält',
  'issues.noStopTimes': 'ohne `stop_times`',
  'issues.deleteTrips': 'Fahrten löschen',
  'issues.deleteRowsApply_one': '{count} Zeile löschen',
  'issues.deleteRowsApply_other': '{count} Zeilen löschen',
  'issues.delete': 'Löschen',
  'issues.deleteWithFrequencies_one': 'Löschen, mit {count} frequencies-Zeile',
  'issues.deleteWithFrequencies_other':
    'Löschen, mit {count} frequencies-Zeilen',
  'issues.deleteTripsConfirm':
    '{trips} ohne `stop_times` und die zugehörigen Zeilen in frequencies löschen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.orphaned': 'ohne eigene oder vom Elternobjekt geerbte Koordinaten',
  'issues.orphanedNote':
    'Diese werden nicht auf der Karte gezeichnet. Geben Sie jeder Koordinaten oder eine `parent_station`, die welche hat.',
  'issues.unpairedFlex': 'mit einem ungepaarten Abhol-/Absetzfenster',
  'issues.unpairedFlexNote':
    'Andere Fahrten der Linie paaren dieses Fenster mit einer zweiten Zeile für die Gegenrichtung.',
  'issues.networkConflict': 'mit widersprüchlicher `network_id`',
  'issues.networkConflictNote':
    'Solange `networks.txt` oder `route_networks.txt` vorhanden ist, ordnet nur `route_networks.txt` Linien Netzen zu: `routes.network_id` wird ignoriert und nicht exportiert.',
  'issues.networkMoveInto': 'In `route_networks` zu {network} hinzufügen',
  'issues.networkAlreadyLinked': 'In `route_networks` bereits in {network}',
  'issues.networkMove': 'Nach `route_networks` verschieben',
  'issues.networkMoveApply_one': '{count} Zeile verschieben',
  'issues.networkMoveApply_other': '{count} Zeilen verschieben',
  'issues.networkMoveConfirm_one':
    '{count} Linie in `route_networks` (und networks, wo ihre ID fehlt) eintragen, falls sie dort fehlt, und dann ihre `network_id` leeren? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.networkMoveConfirm_other':
    '{count} Linien in `route_networks` (und networks, wo ihre IDs fehlen) eintragen, wo sie dort fehlen, und dann ihre `network_id` leeren? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.networkClear': '`network_id` leeren',
  'issues.networkClearApply_one': '{count} Zeile leeren',
  'issues.networkClearApply_other': '{count} Zeilen leeren',
  'issues.networkClearConfirm_one':
    '`network_id` von {count} Linie leeren? `route_networks` bleibt unverändert. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.networkClearConfirm_other':
    '`network_id` von {count} Linien leeren? `route_networks` bleibt unverändert. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.missingCalendar': 'ohne Kalenderdatei',
  'issues.inheritedCoords': 'mit vom Elternobjekt geerbten Koordinaten',
  'issues.hiddenWhitespaceField':
    '`{file}`: Zeilen, deren `{field}` versteckte Leerzeichen enthält',
  'issues.hiddenWhitespaceNote':
    'Ein CSV-Feld in Anführungszeichen hat das Zeilenende verschluckt. Die zusätzlichen Zeichen sind unsichtbar, zählen aber: Eine ID, die sie enthält, passt zu nichts.',
  'issues.missingNamed': 'ohne `{field}`',
  'issues.missingAgencyId':
    'ohne `agency_id`, obwohl es mehrere Verkehrsunternehmen gibt',
  'issues.agencyTimezoneMismatch':
    'deren `agency_timezone` von dem des ersten Verkehrsunternehmens abweicht',
  'issues.agencyLangMismatch':
    'deren `agency_lang` von dem des ersten Verkehrsunternehmens mit einer Sprache abweicht',
  'issues.feedLangMismatch': 'deren `agency_lang` von `feed_lang` abweicht',
  'issues.feedContactMissing':
    'ohne `feed_contact_email` und `feed_contact_url`',
  'issues.feedDateMissing':
    'mit nur einem von `feed_start_date` und `feed_end_date`',
  'issues.attributionWithoutRole':
    'ohne gesetztes `is_producer`, `is_operator` oder `is_authority`',
  'issues.routeShortNameTooLong':
    'deren `route_short_name` länger als 12 Zeichen ist',
  'issues.routeLongNameContainsShort':
    'deren `route_long_name` mit dem `route_short_name` beginnt',
  'issues.routeDescIsName': 'deren `route_desc` einen Liniennamen wiederholt',
  'issues.routeColorContrast':
    'deren `route_text_color` sich nicht von `route_color` abhebt',
  'issues.duplicateRouteName':
    'mit denselben Namen, `route_type` und Verkehrsunternehmen wie eine frühere Linie',
  'issues.routeUrlIsAgencyUrl': 'deren `route_url` eine `agency_url` ist',
  'issues.stopUrlIsAgencyUrl': 'deren `stop_url` eine `agency_url` ist',
  'issues.stopUrlIsRouteUrl': 'deren `stop_url` eine `route_url` ist',
  'issues.bikeAllowance': 'auf einer Fährlinie ohne `bikes_allowed`',
  'issues.translationUnexpectedValue':
    'mit einer `record_id` oder `record_sub_id`, die leer sein muss',
  'issues.routeNameMissing': 'ohne `route_short_name` und `route_long_name`',
  'issues.missingStopName': 'ohne `stop_name`',
  'issues.stopWithoutLocation': 'ohne Koordinaten',
  'issues.stationWithParent': 'die Stationen mit `parent_station` sind',
  'issues.parentRequired': 'ohne erforderliche `parent_station`',
  'issues.wrongParentType':
    'deren `parent_station` den falschen `location_type` hat',
  'issues.accessIncorrectLocation':
    'mit `stop_access` an einem Ort, der keine Haltestelle ist',
  'issues.accessNoParent': 'mit `stop_access`, aber ohne `parent_station`',
  'issues.unexpectedStopTime':
    'die `stop_times` nennt, die aber keine Haltestellen oder Bahnsteige sind',
  'issues.missingLevel': 'an einem Aufzug ohne `level_id`',
  'issues.bidirectionalExitGate':
    'die Ausgangssperren mit `is_bidirectional`=1 sind',
  'issues.pathwayToStation': 'die an einer Station enden',
  'issues.pathwayToPlatformWithBoardingAreas':
    'die an einem Bahnsteig mit Einstiegsbereichen enden',
  'issues.pathwayToStreetAccessStop':
    'die an einer Haltestelle mit `stop_access`=1 enden',
  'issues.pathwayUnreachable':
    'die Pathways nicht mit einem Eingang und einem Ausgang verbinden',
  'issues.transferStopType':
    'die einen Eingang, generischen Knoten oder Einstiegsbereich nennen',
  'issues.transferTripAndRoute':
    'deren Fahrt nicht auf der genannten Linie liegt',
  'issues.transferTripAndStop':
    'deren Fahrt nicht an der genannten Haltestelle hält',
  'issues.sameNameAndDescription':
    'deren `stop_desc` den `stop_name` wiederholt',
  'issues.childStopTooFar': 'mehr als 10 km von ihrer Elternstation entfernt',
  'issues.irrelevantMaxSlope':
    'mit `max_slope` bei einem `pathway_mode` außer Gehweg oder Fahrsteig',
  'issues.pathwayLoop': 'die am selben Ort beginnen und enden',
  'issues.pathwayDanglingNode':
    'die generische Knoten sind und nur mit einem Ort verbunden',
  'issues.transferTooFar':
    'zwischen Haltestellen, die mehr als 10 km auseinanderliegen',
  'issues.transferMidTripInSeat':
    'bei denen man mitten in der Fahrt sitzen bleibt',
  'issues.transferInSeatRouteType':
    'bei denen man zwischen Linien mit verschiedenem `route_type` sitzen bleibt',
  'issues.platformWithoutParent':
    'mit `platform_code`, aber ohne `parent_station`',
  'issues.parentMissingTimezone':
    'deren `stop_timezone` ignoriert wird: die Elternstation hat keine',
  'issues.childStopFar': '1 bis 10 km von ihrer Elternstation entfernt',
  'issues.stopWithoutZone': 'ohne `zone_id` an einer Linie mit Zonentarifen',
  'issues.transferAbove2Km':
    'zwischen Haltestellen, die 2 bis 10 km auseinanderliegen',
  'issues.transferWalkingSpeed':
    'deren `min_transfer_time` einen Fußweg schneller als 2 m/s verlangt',
  'issues.noActiveDay': 'deren Dienst an keinem Wochentag fährt',
  'issues.expiredCalendar': 'deren Dienst abgelaufen ist',
  'issues.feedExpiration7': 'deren `feed_end_date` innerhalb von 7 Tagen liegt',
  'issues.feedExpiration30':
    'deren `feed_end_date` innerhalb von 30 Tagen liegt',
  'issues.futureFeed': 'deren `feed_start_date` nach heute liegt',
  'issues.futureCalendar':
    'des ersten Dienstes, wenn alle Dienste nach heute beginnen',
  'issues.bigGapInService': 'deren Dienst mehr als 13 Tage pausiert',
  'issues.serviceExtendsFar':
    'deren Dienst mehr als zwei Jahre im Voraus fährt',
  'issues.feedBeyondWindow':
    'deren Feed-Daten mehr als 14 Tage über die Dienste hinausreichen',
  'issues.unusableTrip': 'mit nur einer stop_time',
  'issues.missingTripEdge':
    'die eine Fahrt ohne `arrival_time` oder `departure_time` beginnen oder beenden',
  'issues.onlyArrivalOrDeparture':
    'mit nur einem von `arrival_time` und `departure_time`',
  'issues.arrivalBeforePreviousDeparture':
    'die ankommen, bevor die vorige Haltestelle abfährt',
  'issues.timepointWithoutTimes': 'mit `timepoint`=1, aber ohne Zeiten',
  'issues.missingTimepointValue': 'mit Zeiten, aber ohne `timepoint`',
  'issues.sameTimeRun':
    'die eine Folge von mehr als fünf `stop_times` zur selben Zeit beginnen',
  'issues.decreasingStopTimeDistance':
    'deren `shape_dist_traveled` nicht steigt',
  'issues.forbiddenShapeDistTraveled':
    'mit `shape_dist_traveled`, aber ohne `stop_id`',
  'issues.headsignMatchesIntermediateStop':
    'deren `trip_headsign` eine Haltestelle vor der letzten nennt',
  'issues.shapeWithoutDistances':
    'mit Distanzen in `stop_times`, aber nicht an jedem Punkt ihres Shapes',
  'issues.tripDistanceExceedsShape':
    'deren letzte `shape_dist_traveled` hinter dem Ende ihres Shapes liegt',
  'issues.tripDistanceExceedsShapeNear':
    'deren letzte `shape_dist_traveled` knapp hinter dem Ende ihres Shapes liegt',
  'issues.blockRouteTypes': 'deren `block_id` mehrere `route_type` mischt',
  'issues.decreasingShapeDistance': 'deren `shape_dist_traveled` sinkt',
  'issues.equalShapeDistance':
    'mit der `shape_dist_traveled` des vorigen Punkts, aber anderswo',
  'issues.equalShapeDistanceNear':
    'mit der `shape_dist_traveled` des vorigen Punkts, weniger als 1,11 m entfernt',
  'issues.duplicateShapePoint': 'die den vorigen Punkt wiederholen',
  'issues.singleShapePoint': 'die der einzige Punkt ihres Shapes sind',
  'issues.duplicateGeographyId':
    'deren ID schon von einer Haltestelle, Zone oder Ortsgruppe verwendet wird',
  'issues.duplicateFareMedia':
    'mit demselben Namen und Typ wie ein anderes Tarifmedium',
  'issues.transferCountInvalid':
    'mit einem `transfer_count` von 0 oder unter -1',
  'issues.transferCountForbidden':
    'mit einem `transfer_count` zwischen zwei verschiedenen Fahrtgruppen',
  'issues.transferCountMissing':
    'innerhalb einer Fahrtgruppe, aber ohne `transfer_count`',
  'issues.timeframeOverlap':
    'die sich mit einem anderen Zeitraum derselben Gruppe und desselben Service überschneiden',
  'issues.geoJsonUnknownElement':
    '`{file}`: Elemente, die die GTFS-Spezifikation nicht definiert',
  'issues.unsupportedFeatureType':
    '`{file}`: Features, deren type nicht Feature ist',
  'issues.unsupportedGeoJsonType': '`{file}` ist keine FeatureCollection',
  'issues.zoneWindowOverlap':
    'die sich überschneidende Zonen in sich überschneidenden Zeitfenstern bedienen',
  'issues.missingStopTimesRecord':
    'mit einem einzigen Abhol- und Absetzeintrag für eine Zone',
  'issues.bookingRuleMissing':
    'mit `pickup_type` oder `drop_off_type` 2, aber ohne Buchungsregel',
  'issues.priorNoticeDurationOrder':
    'mit `prior_notice_duration_max` unter `prior_notice_duration_min`',
  'issues.priorNoticeLastDayAfterStart':
    'mit `prior_notice_last_day` nach `prior_notice_start_day`',
  'issues.outOfRange': 'mit einer Zahl außerhalb des Bereichs',
  'issues.outOfRangeField': 'deren `{field}` außerhalb des Bereichs liegt',
  'issues.unexpectedEnum': '`{file}`: Zeilen mit unbekanntem Wert in `{field}`',
  'issues.rangeEqual': 'deren Anfang und Ende gleich sind',
  'issues.rangeOrder': 'deren Ende vor dem Anfang liegt',
  'issues.malformedJson': '`{file}` ist kein gültiges JSON',
  'issues.unsupportedGeometry':
    '`{file}`: Zonen, die weder Polygon noch MultiPolygon sind',
  'issues.flexIdConflict':
    'die mehr als eines von `stop_id`, `location_group_id` und `location_id` nennen',
  'issues.flexWindowMissing': 'ohne Abhol- und Absetzfenster',
  'issues.flexTimesWithWindow':
    'mit Ankunfts- oder Abfahrtszeiten und einem Abhol- und Absetzfenster',
  'issues.flexWindowOrder':
    'deren Abhol- und Absetzfenster endet, bevor es beginnt',
  'issues.flexForbidden':
    'mit einem `{field}`, den ein Abhol- und Absetzfenster verbietet',
  'issues.bookingForbidden':
    'mit Vorbuchungsfeldern, die `booking_type`={type} verbietet',
  'issues.startDayWithMax':
    'mit `prior_notice_start_day` und `prior_notice_duration_max` zugleich',
  'issues.withoutField': 'mit `{field}`, aber ohne `{other}`',
  'issues.onlyOneOf': 'mit nur einem von {a} und {b}',
  'issues.timeAfter24': 'mit einer Uhrzeit nach 24:00:00',
  'issues.riderDefaultMany':
    'Tarifprodukte mit mehr als einer Standard-Fahrgastkategorie',
  'issues.riderDefaultNone': 'Tarifprodukte ohne Standard-Fahrgastkategorie',
  'issues.newLineField':
    '`{file}`: Zeilen, deren `{field}` einen Zeilenumbruch enthält',
  'issues.nonPrintableField':
    '`{file}`: Zeilen, deren `{field}` ein Steuerzeichen enthält',
  'issues.translationUnknownTable':
    'Übersetzungen, die eine nicht übersetzbare Tabelle nennen',
  'issues.unusedStations': 'Ungenutzte Stationen',
  'issues.fix': 'Beheben',
  'issues.fixApply_one': '{count} Wert bereinigen',
  'issues.fixApply_other': '{count} Werte bereinigen',
  'issues.fixConfirm':
    'Versteckte Leerzeichen in {values} entfernen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.values_one': '{count} Wert',
  'issues.values_other': '{count} Werten',
  'issues.duplicateKey': 'mit demselben Primärschlüssel wie eine andere Zeile',
  'issues.frequencyOverlap': 'mit überlappenden Taktzeiträumen',
  'issues.frequencyEnd': 'deren `end_time` auf eine Abfahrt fällt',
  'issues.unknownFiles': 'Zusätzliche Dateien hinzugefügt',
  'issues.validatorRule': 'MobilityData-Validator',
  'issues.validatorRuleTip': 'MobilityData-Validator: {code} ({severity})',
  'issues.unknownFileNote':
    'Wird nicht zum Bearbeiten geladen und unverändert exportiert.',
  'issues.danglingRef': '`{field}` verweist auf „{value}“, das nicht existiert',
  'issues.gone': 'Dieses Problem ist bereits behoben',
  'issues.confirmTitle': '{label}?',
  'issues.shapesSimplify': 'Shapes mit überflüssigen Punkten',
  'issues.shapesSimplifyNote':
    'Vereinfachen hält jede Linie auf {distance} genau an ihrer Lage und verkleinert den Export.',
  'issues.simplify': 'Vereinfachen',
  'issues.simplifyApply_one': '{count} Shape vereinfachen',
  'issues.simplifyApply_other': '{count} Shapes vereinfachen',
  'issues.simplifyTolerance': 'Toleranz',
  'issues.simplifyChecking': 'Shapes werden mit {distance} geprüft...',
  'issues.simplifyConfirm':
    '{shapes} auf {distance} genau vereinfachen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.simplified': '{shapes} von {from} auf {to} Punkte vereinfacht',
  'issues.deleteExceptions': '{exceptions} löschen',
  'issues.routeTextContrast': 'Linien mit schwer lesbarer Textfarbe',
  'issues.routeTextContrastNote':
    '`route_text_color` hebt sich kaum von `route_color` ab, daher sind Liniennamen auf Plaketten und Schildern schwer zu lesen. Die Korrektur setzt sie auf Schwarz oder Weiß, je nachdem, was besser lesbar ist.',
  'issues.setTextColor': 'Textfarbe setzen',
  'issues.setTextColorApply_one': '{count} Zeile umfärben',
  'issues.setTextColorApply_other': '{count} Zeilen umfärben',
  'issues.setTextColorConfirm':
    '`route_text_color` von {routes} auf Schwarz oder Weiß setzen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.unused': 'Ungenutzte Zeilen: `{file}`',
  'issues.unusedNote':
    'Nichts verweist auf diese Zeilen (geprüft: {refs}), sie vergrößern nur den Feed. Beim Löschen werden auch die Zeilen gelöscht, die nur sie beschreiben: die Punkte eines Linienverlaufs, die `calendar_dates` eines Verkehrstags, die `route_networks` einer Linie und Übersetzungen der Zeile.',
  'issues.unusedStopsNote':
    'Nur Haltestellen und Stationen werden aufgeführt: Eingänge, Knoten und Einstiegsbereiche gehören zu ihrer Station. Eine Haltestelle, deren `zone_id` `fare_rules` verwendet, bleibt erhalten.',
  'issues.deleteUnused': 'Zeilen löschen',
  'issues.deleteUnusedConfirm_one':
    '{count} unbenutzte Zeile aus `{file}` und die Zeilen löschen, die nur sie beschreiben? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.deleteUnusedConfirm_other':
    '{count} unbenutzte Zeilen aus `{file}` und die Zeilen löschen, die nur sie beschreiben? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.redundantExceptions':
    '`calendar_dates`-Zeilen, die den Kalender wiederholen',
  'issues.redundantExceptionsNote':
    'Diese Ausnahmen fügen ein Datum hinzu, an dem der Kalender des Service ohnehin gilt, oder entfernen eines, an dem er nicht gilt: Sie ändern nichts. Nach dem Löschen bleiben die Verkehrstage jedes Service unverändert.',
  'issues.deleteRedundant': 'Ausnahmen löschen',
  'issues.deleteRedundantApply_one': '{count} Service bereinigen',
  'issues.deleteRedundantApply_other': '{count} Services bereinigen',
  'issues.deleteRedundantConfirm':
    '{exceptions} aus {services} löschen? Die Verkehrstage bleiben gleich. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.feedStartsLate': '`feed_start_date` nach dem ersten Betriebstag',
  'issues.feedEndsEarly': '`feed_end_date` vor dem letzten Betriebstag',
  'issues.feedInfoWindowNote':
    'Services aus calendar oder `calendar_dates` verkehren außerhalb der Daten, die `feed_info` für den Feed angibt, daher können Validatoren und Routenplaner diese Tage ignorieren. Erweitern setzt das Datum auf den Rand des Betriebszeitraums; die Services bleiben unverändert.',
  'issues.widenFeedDates': 'Auf Services erweitern',
  'issues.widenFeedDatesApply_one': '{count} Datumsangabe erweitern',
  'issues.widenFeedDatesApply_other': '{count} Datumsangaben erweitern',
  'issues.widenFeedDatesConfirm':
    '`{field}` auf den Rand des Betriebszeitraums setzen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.duplicateShapes': 'Identische Shapes',
  'issues.duplicateShapesNote':
    'Diese Shapes haben dieselben Punkte und dasselbe `shape_dist_traveled` in derselben Reihenfolge. Zusammenführen verweist ihre Fahrten auf die erste Shape jeder Gruppe und löscht die anderen, jede Fahrt zeichnet also dieselbe Linie.',
  'issues.duplicateServices': 'Services mit denselben Verkehrstagen',
  'issues.duplicateServicesNote':
    'Diese Services haben dieselbe calendar-Zeile (Wochentage und Zeitraum, oder keine) und dieselben `calendar_dates`-Zeilen. Zusammenführen verweist ihre Fahrten und Timeframes auf den ersten Service jeder Gruppe und löscht die anderen, jede Fahrt verkehrt also an denselben Tagen.',
  'issues.duplicateStops': 'Nahe Haltestellen mit gleichem Namen',
  'issues.duplicateStopsNote':
    'Diese Haltestellen haben dieselben `stop_name`, `location_type`, `parent_station`, `platform_code`, `stop_code` und `level_id` und liegen höchstens {radius} m auseinander. Zusammenführen verweist ihre `stop_times`, transfers und Unterhaltestellen auf die erste Haltestelle jeder Gruppe und löscht die anderen. Prüfen Sie jede Gruppe: Haltestellen für entgegengesetzte Richtungen können denselben Namen tragen.',
  'issues.copies': 'Kopien: {ids}',
  'issues.mergeInto_one': '{count} Kopie in {keep} zusammenführen',
  'issues.mergeInto_other': '{count} Kopien in {keep} zusammenführen',
  'issues.merge': 'Zusammenführen',
  'issues.mergeApply_one': '{count} Kopie mit ihrem Original zusammenführen',
  'issues.mergeApply_other':
    '{count} Kopien zusammenführen, jede mit ihrem Original',
  'issues.mergeConfirm_one':
    'Die Kopie aus `{file}` wird mit der Zeile zusammengeführt, die sie dupliziert, und Zeilen, die sie nennen, verweisen danach auf diese Zeile. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.mergeConfirm_other':
    'Jede der {count} Kopien aus `{file}` wird mit der Zeile zusammengeführt, die sie dupliziert, und Zeilen, die eine Kopie nennen, verweisen danach auf ihr Original. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.stopsTooClose':
    'weniger als 2 m von einer anderen Haltestelle entfernt',
  'issues.stationsTooClose':
    'die Stationen weniger als 2 m von einer anderen Station entfernt sind',
  'issues.stopTooCloseToStation':
    'weniger als 2 m von einer Station entfernt, die nicht ihre `parent_station` ist',
  'issues.duplicateTrips':
    'mit derselben `service_id`, denselben Haltestellen und Zeiten wie eine andere Fahrt',
  'issues.blockOverlap':
    'die sich an einem gemeinsamen Datum mit einer anderen Fahrt ihrer `block_id` überschneiden',
  'issues.fastTravel': 'zu schnell von der vorigen Haltestelle erreicht',
  'issues.fastTravelFar':
    'zu schnell von einer über 10 km entfernten Haltestelle erreicht',
  'issues.stopTooFarFromShape':
    'mehr als 100 m vom Linienverlauf ihrer Fahrt entfernt',
  'issues.stopTooFarFromShapeUserDistance':
    'mehr als 100 m vom Linienverlauf ihrer Fahrt an ihrer `shape_dist_traveled` entfernt',
  'issues.stopTooManyMatches':
    'deren Haltestelle an zu vielen Stellen auf den Linienverlauf ihrer Fahrt passt',
  'issues.stopsOutOfOrder':
    'deren Haltestelle vor der vorigen Haltestelle auf den Linienverlauf ihrer Fahrt passt',
  'check.pass.waiting': 'Warte auf die Karte',
  'check.pass.starting': 'Feed wird geprüft',
  'check.pass.running': 'Feed wird geprüft: {pass}',
  'check.pass.requiredFiles': 'Pflichtdateien',
  'check.pass.unknownFiles': 'zusätzliche Dateien',
  'check.pass.agencies': 'Verkehrsunternehmen',
  'check.pass.agencyRules': 'Regeln für Verkehrsunternehmen',
  'check.pass.routes': 'Linien',
  'check.pass.routeRules': 'Regeln für Linien',
  'check.pass.blockRouteTypes': 'Linientypen je Umlauf',
  'check.pass.stops': 'Haltestellen',
  'check.pass.stopAdvice': 'Hinweise zu Haltestellen',
  'check.pass.stopTimes': 'Haltezeiten',
  'check.pass.shapes': 'Linienverläufe',
  'check.pass.networks': 'Netze',
  'check.pass.stopAreas': 'Haltestellenbereiche',
  'check.pass.pathways': 'Wege',
  'check.pass.transfers': 'Umstiege',
  'check.pass.flexLocations': 'Flex-Gebiete',
  'check.pass.frequencies': 'Takte',
  'check.pass.conditionalPresence': 'bedingte Felder',
  'check.pass.riderCategoryDefaults': 'Standard-Fahrgastkategorien',
  'check.pass.fareDuplicates': 'doppelte Tarife',
  'check.pass.foreignKeys': 'Verweise zwischen Dateien',
  'check.pass.translations': 'Übersetzungen',
  'check.pass.fieldWhitespace': 'Leerzeichen in Werten',
  'check.pass.fieldValues': 'Feldwerte',
  'check.pass.constrainedCodes': 'Codes',
  'check.pass.references': 'Fahrten ohne Haltezeiten',
  'check.pass.shapeCleanup': 'Punkte der Linienverläufe',
  'check.pass.routeTextContrast': 'Linienfarben',
  'check.pass.unusedRows': 'unbenutzte Zeilen',
  'check.pass.redundantExceptions': 'überflüssige Ausnahmen',
  'check.pass.feedInfoWindow': 'Feed-Zeitraum',
  'check.pass.serviceDates': 'Betriebstage',
  'check.pass.duplicateShapes': 'doppelte Linienverläufe',
  'check.pass.duplicateServices': 'doppelte Betriebskalender',
  'check.pass.duplicateStops': 'doppelte Haltestellen',
  'check.deep.run': 'Tiefere Prüfung starten',
  'check.deep.hint':
    'Langsamere Prüfungen: zu nahe Haltestellen, doppelte Fahrten, überlappende Umläufe, Geschwindigkeit, Haltestellen gegen Linienverläufe.',
  'check.deep.running': 'Tiefere Prüfung läuft: {rule}',
  'check.deep.busy': 'Die tiefere Prüfung läuft',
  'check.deep.done_one':
    'Die tiefere Prüfung hat {count} Problem gefunden. Die Ergebnisse bleiben, bis eine Änderung die gelesenen Dateien betrifft.',
  'check.deep.done_other':
    'Die tiefere Prüfung hat {count} Probleme gefunden. Die Ergebnisse bleiben, bis eine Änderung die gelesenen Dateien betrifft.',
  'check.deep.failed': 'Tiefere Prüfung fehlgeschlagen, siehe Konsole',
  'check.deep.marker': 'Von der tieferen Prüfung gefunden.',
  'check.deep.rule.stopDistance': 'zu nahe Haltestellen',
  'check.deep.rule.duplicateTrips': 'doppelte Fahrten',
  'check.deep.rule.blockOverlap': 'überlappende Umläufe',
  'check.deep.rule.travelSpeed': 'Geschwindigkeit',
  'check.deep.rule.shapeStops': 'Haltestellen gegen Linienverläufe',
  'check.title': 'Prüfen',
  'check.errors_one': '{count} Fehler',
  'check.errors_other': '{count} Fehler',
  'check.warnings_one': '{count} Warnung',
  'check.warnings_other': '{count} Warnungen',
  'check.open': 'Prüfung öffnen',
  'check.actionFailed': '{label} fehlgeschlagen, siehe Konsole',
  'check.back': 'Zurück zur Prüfung',
  'storage.title': 'Speicher',
  'storage.intro':
    'Wie groß das exportierte Zip ist, Datei für Datei, und welche Feeds dieser Browser speichert',
  'storage.open': 'Speicher öffnen',
  'storage.export': 'Exportgröße: {size}',
  'storage.exportNote': 'Jede Datei des exportierten Zips und ihr Anteil',
  'storage.exportNoteSaves':
    'Jede Datei des exportierten Zips und ihr Anteil; Bereinigungen sparen etwa {size}',
  'storage.exportWhy':
    '{zipped} als Zip, {bytes} unkomprimiert. Einsparungen der Bereinigungen sind aus den komprimierten Bytes pro Zeile jeder Datei geschätzt.',
  'storage.chartSegment': '`{file}`: {size} ({share})',
  'storage.chartOther_one': 'Sonstige ({count} Datei): {size} ({share})',
  'storage.chartOther_other': 'Sonstige ({count} Dateien): {size} ({share})',
  'storage.rows_one': '{count} Zeile',
  'storage.rows_other': '{count} Zeilen',
  'storage.fileSize': '{zipped} komprimiert ({share}), {bytes} unkomprimiert',
  'storage.saves': 'Spart etwa {size}: {rows} Zeilen von `{file}`',
  'storage.feeds': 'Gespeicherte Feeds',
  'storage.feedsUsage': 'Gespeicherte Feeds: {usage} von {quota} belegt',
  'storage.feedsNote':
    'Feeds in diesem Browser. Exportieren Sie einen zuerst, um seine Änderungen zu behalten.',
  'storage.feedsWhy':
    'Diese Seite belegt {usage} der {quota}, die der Browser erlaubt. Exportieren Sie einen Feed zuerst, um seine Änderungen zu behalten.',
  'storage.feedOpen': 'Geöffnet',
  'storage.notSaved': 'Nicht gespeichert',
  'storage.edits_one': '{count} Änderung',
  'storage.edits_other': '{count} Änderungen',
  'storage.lastOpened': 'zuletzt geöffnet {date}',
  'storage.deleteChange': 'Löschen',
  'storage.delete': 'Feeds löschen',
  'storage.deleteApply': '{feeds} löschen',
  'storage.feedCount_one': '{count} Feed',
  'storage.feedCount_other': '{count} Feeds',
  'storage.deleteTitle': '{feeds} löschen?',
  'storage.deleteBody':
    'Sie werden aus diesem Browser entfernt. Das kann nicht rückgängig gemacht werden.',
  'storage.deleteBodyEdits_one':
    '{count} davon hat Änderungen, die ohne Export verloren gehen. Das kann nicht rückgängig gemacht werden.',
  'storage.deleteBodyEdits_other':
    '{count} davon haben Änderungen, die ohne Export verloren gehen. Das kann nicht rückgängig gemacht werden.',
  'storage.deleted': '{feeds} gelöscht',
  'storage.deleteFailed': '{name} konnte nicht gelöscht werden, siehe Konsole',
  'issues.emptyFile': 'Dateien ohne Kopfzeile',
  'issues.missingColumn': 'Fehlende Pflichtspalten',
  'issues.invalidCharacter': 'deren `{field}` U+FFFD enthält',
  'issues.invalidColor': 'ungültige Farbe',
  'issues.invalidCurrencyAmount': 'mit einem Betrag falscher Genauigkeit',
  'issues.invalidEmail': 'ungültige E-Mail',
  'issues.nearOrigin': 'mit einem Punkt nahe 0, 0',
  'issues.nearPole': 'mit einem Punkt nahe einem Pol',
  'issues.missingRecommendedField': 'ohne ein empfohlenes Feld',
  'issues.missingRecommendedFile': 'Fehlende empfohlene Dateien',
  'issues.moreThanOne': 'über die eine Zeile hinaus, die die Datei erlaubt',
  'issues.mixedCase':
    'deren `{field}` nicht in Groß- und Kleinschreibung steht',
  'issues.unknownColumn': 'Unbekannte Spalten',
  'issues.unknownColumnNote':
    'Als Erweiterungsspalte behalten und exportiert; GTFS-Verbraucher ignorieren sie.',
};
