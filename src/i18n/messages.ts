import { defineCatalog } from 'gtfs-zone-web-common/i18n/index';
import { en } from './catalog.en';
import { fr } from './catalog.fr';
import { de } from './catalog.de';

/** Translator for edit.gtfs.zone's own UI strings. */
export const t = defineCatalog(en, { fr, de });

/** `t` as escaped HTML, each backticked name a `.gtfs-name` code element. */
export const tHtml = t.html;
