import { mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';
import { vitestPreset } from 'gtfs-zone-web-common/testing/vitest-preset.js';

// Vite's root is src/; tests resolve from the repo root
export default mergeConfig(viteConfig, vitestPreset({ root: import.meta.dirname }));
