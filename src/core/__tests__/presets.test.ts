import { describe, expect, it } from 'vitest';
import { PRESET_BUILDS } from '../../data/presets';
import { autoAssemble } from '../assembly';
import { newBuild } from '../build';
import { runPost } from '../bios';
import { checkBuild } from '../compatibility';
import { catalog } from '../../data/catalog';

describe('preset builds', () => {
  for (const p of PRESET_BUILDS) {
    it(`${p.name} assembles and boots`, () => {
      for (const id of p.parts) expect(catalog.get(id), id).toBeTruthy();
      const b = autoAssemble(newBuild(), p.parts);
      const errors = checkBuild(b).filter((i) => i.level === 'error');
      expect(errors.map((e) => e.message)).toEqual([]);
      const post = runPost(b);
      expect(post.error, post.hint ?? '').toBeNull();
    });
  }
});
