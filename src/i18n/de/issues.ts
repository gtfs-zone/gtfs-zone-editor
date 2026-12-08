import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { issues as en } from '../en/issues';

/** Feed issues, in German. */
export const issues: Translation<typeof en> = {
  'issues.rows': '{file}: Zeilen {text}',
  'issues.missingRequiredField': 'denen ein Pflichtfeld fehlt',
  'issues.missingRequiredFile': 'ohne Pflichtdatei',
  'issues.routesBadAgency':
    'Linien mit einer agency_id, die nicht in agency.txt steht',
  'issues.badRefField': '{file}: Zeilen mit einem nicht vorhandenen {field}',
  'issues.badRef':
    '{file}: Zeilen, die auf einen nicht vorhandenen Datensatz verweisen',
  'issues.routesBadAgencyNote':
    'Diese Linien erscheinen unter keinem Verkehrsunternehmen, bis agency_id korrigiert ist.',
  'issues.empty': 'ohne Inhalt',
  'issues.duplicateId': 'mit doppelter ID',
  'issues.invalidCoordinate': 'mit ungültiger Koordinate',
  'issues.invalidDate': 'mit ungültigem Datum',
  'issues.invalidTime': 'mit ungültiger Uhrzeit',
  'issues.invalidNumber': 'mit ungültiger Zahl',
  'issues.invalidUrl': 'mit ungültiger URL',
  'issues.invalidCode': '{file}: Zeilen, deren {field} kein gültiger Code ist',
  'issues.value': 'Wert',
  'issues.invalidGeometry': '{file}: Zonen mit ungültiger Geometrie',
  'issues.conditional': 'denen ein bedingt erforderliches Feld fehlt',
  'issues.unknownRouteType': 'mit unbekanntem route_type',
  'issues.unknownLocationType': 'mit unbekanntem location_type',
  'issues.invalidExceptionType': 'mit ungültigem exception_type',
  'issues.invalidArea': 'mit ungültiger Bereichszuordnung',
  'issues.translationUnknownField':
    'mit Übersetzungen eines Feldes, das die Tabelle nicht hat',
  'issues.translationOrphanedRecord':
    'mit Übersetzungen eines nicht vorhandenen Datensatzes',
  'issues.translationOrphanedValue':
    'mit Übersetzungen eines field_value, den keine Zeile mehr enthält',
  'issues.noStopTimes': 'ohne stop_times',
  'issues.deleteTrips': 'Fahrten löschen',
  'issues.delete': 'Löschen',
  'issues.deleteWithFrequencies_one': 'Löschen, mit {count} frequencies-Zeile',
  'issues.deleteWithFrequencies_other':
    'Löschen, mit {count} frequencies-Zeilen',
  'issues.deleteTripsConfirm':
    '{trips} ohne stop_times und die zugehörigen Zeilen in frequencies löschen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.orphaned': 'ohne eigene oder vom Elternobjekt geerbte Koordinaten',
  'issues.orphanedNote':
    'Diese werden nicht auf der Karte gezeichnet. Geben Sie jeder Koordinaten oder eine parent_station, die welche hat.',
  'issues.unpairedFlex': 'mit einem ungepaarten Abhol-/Absetzfenster',
  'issues.unpairedFlexNote':
    'Andere Fahrten der Linie paaren dieses Fenster mit einer zweiten Zeile für die Gegenrichtung.',
  'issues.riderDefault':
    'Tarifprodukte ohne genau eine Standard-Fahrgastkategorie',
  'issues.networkConflict': 'mit widersprüchlicher network_id',
  'issues.missingCalendar': 'ohne Kalenderdatei',
  'issues.inheritedCoords': 'mit vom Elternobjekt geerbten Koordinaten',
  'issues.hiddenWhitespaceField':
    '{file}: Zeilen, deren {field} versteckte Leerzeichen enthält',
  'issues.hiddenWhitespace': 'mit versteckten Leerzeichen in einem Wert',
  'issues.hiddenWhitespaceNote':
    'Ein CSV-Feld in Anführungszeichen hat das Zeilenende verschluckt. Die zusätzlichen Zeichen sind unsichtbar, zählen aber: Eine ID, die sie enthält, passt zu nichts.',
  'issues.fix': 'Beheben',
  'issues.fixConfirm':
    'Versteckte Leerzeichen in {values} entfernen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.values_one': '{count} Wert',
  'issues.values_other': '{count} Werten',
  'issues.duplicateKey': 'mit demselben Primärschlüssel wie eine andere Zeile',
  'issues.frequencyOverlap': 'mit überlappenden Taktzeiträumen',
  'issues.frequencyEnd': 'deren end_time auf eine Abfahrt fällt',
  'issues.unknownFile': '{file} ist keine GTFS-Datei',
  'issues.unknownFileNote':
    'Wird nicht zum Bearbeiten geladen und unverändert exportiert.',
  'issues.danglingRef': '{field} verweist auf „{value}“, das nicht existiert',
  'issues.gone': 'Dieses Problem ist bereits behoben',
  'issues.confirmTitle': '{label}?',
  'issues.shapesSimplify': 'Shapes mit überflüssigen Punkten',
  'issues.shapesSimplifyNote':
    'Vereinfachen hält jede Linie auf {distance} genau an ihrer Lage und verkleinert den Export.',
  'issues.simplify': 'Vereinfachen',
  'issues.simplifyConfirm':
    '{shapes} auf {distance} genau vereinfachen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.simplified': '{shapes} von {from} auf {to} Punkte vereinfacht',
  'issues.servicesBeforeStart': 'Services, die vor feed_start_date beginnen',
  'issues.servicesBeforeStartNote':
    'Kürzen setzt start_date auf feed_start_date und löscht die calendar_dates davor.',
  'issues.servicesBeforeEnd': 'Services, die vor feed_end_date enden',
  'issues.servicesBeforeEndNote':
    'Verlängern lässt sie bis feed_end_date laufen. Lassen Sie Services aus, die früher enden sollen.',
  'issues.trim': 'Auf Feed-Beginn kürzen',
  'issues.extend': 'Bis Feed-Ende verlängern',
  'issues.trimConfirm':
    '{services} auf feed_start_date kürzen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.extendConfirm':
    '{services} bis feed_end_date verlängern? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.moveAndDelete': '{from} -> {to}, {exceptions} löschen',
  'issues.deleteExceptions': '{exceptions} löschen',
  'issues.routeTextContrast': 'Linien mit schwer lesbarer Textfarbe',
  'issues.routeTextContrastNote':
    'route_text_color hebt sich kaum von route_color ab, daher sind Liniennamen auf Plaketten und Schildern schwer zu lesen. Die Korrektur setzt sie auf Schwarz oder Weiß, je nachdem, was besser lesbar ist.',
  'issues.setTextColor': 'Textfarbe setzen',
  'issues.setTextColorConfirm':
    'route_text_color von {routes} auf Schwarz oder Weiß setzen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.unused': 'die keine andere Zeile verwendet',
  'issues.unusedNote':
    'Nichts verweist auf diese Zeilen (geprüft: {refs}), sie vergrößern nur den Feed. Beim Löschen werden auch die Zeilen gelöscht, die nur sie beschreiben: die Punkte eines Linienverlaufs, die calendar_dates eines Verkehrstags, die route_networks einer Linie und Übersetzungen der Zeile.',
  'issues.unusedStopsNote':
    'Nur Haltestellen und Stationen werden aufgeführt: Eingänge, Knoten und Einstiegsbereiche gehören zu ihrer Station. Eine Haltestelle, deren zone_id fare_rules verwendet, bleibt erhalten.',
  'issues.deleteUnused': 'Zeilen löschen',
  'issues.deleteUnusedConfirm_one':
    '{count} unbenutzte Zeile aus {file} und die Zeilen löschen, die nur sie beschreiben? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.deleteUnusedConfirm_other':
    '{count} unbenutzte Zeilen aus {file} und die Zeilen löschen, die nur sie beschreiben? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.redundantExceptions':
    'calendar_dates-Zeilen, die den Kalender wiederholen',
  'issues.redundantExceptionsNote':
    'Diese Ausnahmen fügen ein Datum hinzu, an dem der Kalender des Service ohnehin gilt, oder entfernen eines, an dem er nicht gilt: Sie ändern nichts. Nach dem Löschen bleiben die Verkehrstage jedes Service unverändert.',
  'issues.deleteRedundant': 'Ausnahmen löschen',
  'issues.deleteRedundantConfirm':
    '{exceptions} aus {services} löschen? Die Verkehrstage bleiben gleich. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.feedStartsLate': 'feed_start_date nach dem ersten Betriebstag',
  'issues.feedEndsEarly': 'feed_end_date vor dem letzten Betriebstag',
  'issues.feedInfoWindowNote':
    'Services aus calendar oder calendar_dates verkehren außerhalb der Daten, die feed_info für den Feed angibt, daher können Validatoren und Routenplaner diese Tage ignorieren. Erweitern setzt das Datum auf den Rand des Betriebszeitraums; die Services bleiben unverändert.',
  'issues.widenFeedDates': 'Auf Services erweitern',
  'issues.widenFeedDatesConfirm':
    '{field} auf den Rand des Betriebszeitraums setzen? Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.duplicateShapes': 'Identische Shapes',
  'issues.duplicateShapesNote':
    'Diese Shapes haben dieselben Punkte und dasselbe shape_dist_traveled in derselben Reihenfolge. Zusammenführen verweist ihre Fahrten auf die erste Shape jeder Gruppe und löscht die anderen, jede Fahrt zeichnet also dieselbe Linie.',
  'issues.duplicateServices': 'Services mit denselben Verkehrstagen',
  'issues.duplicateServicesNote':
    'Diese Services haben dieselbe calendar-Zeile (Wochentage und Zeitraum, oder keine) und dieselben calendar_dates-Zeilen. Zusammenführen verweist ihre Fahrten und Timeframes auf den ersten Service jeder Gruppe und löscht die anderen, jede Fahrt verkehrt also an denselben Tagen.',
  'issues.duplicateStops': 'Nahe Haltestellen mit gleichem Namen',
  'issues.duplicateStopsNote':
    'Diese Haltestellen haben dieselben stop_name, location_type, parent_station, platform_code, stop_code und level_id und liegen höchstens {radius} m auseinander. Zusammenführen verweist ihre stop_times, transfers und Unterhaltestellen auf die erste Haltestelle jeder Gruppe und löscht die anderen. Prüfen Sie jede Gruppe: Haltestellen für entgegengesetzte Richtungen können denselben Namen tragen.',
  'issues.copies': 'Kopien: {ids}',
  'issues.mergeInto_one': '{count} Kopie in {keep} zusammenführen',
  'issues.mergeInto_other': '{count} Kopien in {keep} zusammenführen',
  'issues.merge': 'Zusammenführen',
  'issues.mergeConfirm_one':
    '{count} Kopie aus {file} mit der Zeile zusammenführen, die sie dupliziert? Zeilen, die sie nennen, verweisen danach auf diese Zeile. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'issues.mergeConfirm_other':
    '{count} Kopien aus {file} mit den Zeilen zusammenführen, die sie duplizieren? Zeilen, die sie nennen, verweisen danach auf diese Zeilen. Ein einziges Rückgängigmachen stellt alles wieder her.',
  'check.title': 'Prüfen',
  'check.errors_one': '{count} Fehler',
  'check.errors_other': '{count} Fehler',
  'check.warnings_one': '{count} Warnung',
  'check.warnings_other': '{count} Warnungen',
  'check.open': 'Prüfung öffnen',
  'check.actionFailed': '{label} fehlgeschlagen, siehe Konsole',
  'check.back': 'Zurück zur Prüfung',
  'check.scopedTo': 'Nur {label}',
  'check.showAll': 'Alle anzeigen ({count})',
  'storage.export': 'Exportgröße: {size}',
  'storage.exportNote': 'Jede Datei des exportierten Zips und ihr Anteil',
  'storage.exportNoteSaves':
    'Jede Datei des exportierten Zips und ihr Anteil; Bereinigungen sparen etwa {size}',
  'storage.exportWhy':
    '{zipped} als Zip, {bytes} unkomprimiert. Einsparungen der Bereinigungen sind aus den komprimierten Bytes pro Zeile jeder Datei geschätzt.',
  'storage.rows_one': '{count} Zeile',
  'storage.rows_other': '{count} Zeilen',
  'storage.fileSize': '{zipped} komprimiert ({share}), {bytes} unkomprimiert',
  'storage.saves': 'Spart etwa {size}: {rows} Zeilen von {file}',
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
};
