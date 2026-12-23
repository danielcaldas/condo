import { common } from './pt-PT/common.ts';

export type CopyKey = keyof typeof common;

export function t(key: CopyKey): string {
  return common[key];
}
