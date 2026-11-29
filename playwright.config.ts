/**
 * Playwright config for the screenshot specs in e2e/, on the web-common preset.
 *
 * Run with: pnpm e2e
 *   pnpm e2e --grep route-red --project dark   # one shot
 *
 * Argos uploads only on CI; locally the shots land under test-results/.
 */

import { playwrightPreset } from 'gtfs-zone-web-common/testing/playwright-preset.js';

export default playwrightPreset({ port: 4173 });
