/**
 * Writes `licences.txt` into the build: the notices of everybody else's work in it, which most licences ask to go along
 * with every copy. The list comes from what the build really contains, so it is never out of date.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const LICENCES_FILE = 'licences.txt';

interface Manifest { name: string; version: string; license?: string; author?: string | { name: string }; homepage?: string }

/** The folder of the package a module is in, or null for our own code. */
function packageFolder(moduleId: string): string | null {
  return /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(moduleId.replaceAll('\\', '/'))?.[0] ?? null;
}

function noticeOf(folder: string): string {
  const { name, version, license, author, homepage } = JSON.parse(readFileSync(`${folder}/package.json`, 'utf8')) as Manifest;
  const files = readdirSync(folder).filter((file) => /^(licen[cs]e|notice|copying)/i.test(file)).sort();
  const texts = files.map((file) => readFileSync(`${folder}/${file}`, 'utf8').trim());
  // A few packages name their licence and leave the text out.
  if (texts.length === 0) {
    if (!license) throw new Error(`${name} does not say under which licence it is`);
    texts.push([license, typeof author === 'object' ? author.name : author, homepage].filter(Boolean).join('\n'));
  }
  return [`${name} ${version}`, ...texts].join('\n\n');
}

export function noticesFor(moduleIds: Iterable<string>): string {
  const folders = new Set([...moduleIds].flatMap((id) => packageFolder(id) ?? []));
  const notices = [...new Set([...folders].map(noticeOf))].sort();
  const line = `\n\n${'='.repeat(80)}\n\n`;
  return `${[`This game contains the work of others, under these licences.`, ...notices].join(line)}\n`;
}

export function licencesInBuild(): Plugin {
  let root = '';
  return {
    name: 'licences-in-build',
    apply: 'build',
    configResolved(config) { root = config.root; },
    generateBundle(_, bundle) {
      // What a style sheet brings, such as the font, is a file and no module.
      const files = Object.values(bundle).flatMap((made) => (made.type === 'asset' ? made.originalFileNames : []));
      this.emitFile({
        type: 'asset', fileName: LICENCES_FILE,
        source: noticesFor([...this.getModuleIds(), ...files.map((file) => resolve(root, file))]),
      });
    },
  };
}
