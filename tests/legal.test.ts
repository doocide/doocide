// The privacy and terms page: reachable at #privacy, and its links keep a place in every language.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readFragment } from '../src/format/codec';
import { UI_LANGUAGES } from '../src/i18n/languages';

const root = new URL('..', import.meta.url).pathname;
const pack = (code: string): Record<string, string> => JSON.parse(readFileSync(`${root}src/i18n/locales/${code.toLowerCase()}.json`, 'utf8'));

describe('privacy and terms', () => {
  it('opens at exactly #privacy, and takes nothing else from the link', () => {
    expect(readFragment('#privacy')).toEqual({ type: 'privacy' });
    for (const hash of ['#privacy=1', '#privacy&d=abc', '#Privacy']) expect(readFragment(hash), hash).toEqual({ type: 'unknown' });
  });

  it('keeps the link placeholders in every language', () => {
    for (const { code } of UI_LANGUAGES) {
      const p = pack(code);
      expect(p['legal.hosting'], code).toContain('{statement}');
      expect(p['legal.free'], code).toContain('{repo}');
      expect(p['legal.questions'], code).toContain('{email}');
    }
  });
});
