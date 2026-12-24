import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { licencesInBuild } from './scripts/licences-plugin.ts';
import { titleFromCopy } from './scripts/title-plugin.ts';

/** UI tests run in jsdom; everything else, the engine included, runs in plain node. */
const domTests = ['src/ui/**/*.test.{ts,tsx}', 'src/app/**/*.test.{ts,tsx}'];

export default defineConfig({
  // The files of the build find each other from where they are, so it works in any folder of a site.
  base: './',
  plugins: [react(), titleFromCopy(), licencesInBuild()],
  test: {
    // It only has to catch a test that hangs: on a busy machine a slow one may need many seconds.
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['{src,sim,scripts}/**/*.test.{ts,tsx}'],
          exclude: domTests,
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: domTests,
          setupFiles: ['./test-setup/dom.ts'],
        },
      },
    ],
  },
});
