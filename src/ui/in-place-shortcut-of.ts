import { commandCatalog } from '#contract/command-catalog.ts';
import type { CommandId, KeyPlatform } from '#contract/command-catalog.ts';

import { displayAccelerator } from './display-accelerator.ts';

/**
 * A catalog command's in-place keys (ADR 0068) as `platform` writes them, space-separated, for
 * tooltips: `⌥↑ ⌥↓`; `''` without any. Pure.
 */
export function inPlaceShortcutOf(id: CommandId, platform: KeyPlatform): string {
  const inPlace = commandCatalog.find((candidate) => candidate.id === id)?.inPlace;
  if (inPlace === undefined) {
    return '';
  }
  let keys = inPlace.keys;
  if (platform === 'linux' && inPlace.linuxKeys !== undefined) {
    keys = inPlace.linuxKeys;
  }
  return keys.map((key) => displayAccelerator(key, platform)).join(' ');
}
