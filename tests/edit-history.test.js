import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditHistory } from '../js/gameplay/edit-history.js';

test('edits are isolated, reversible and discard redo after a new edit', () => {
  const original = { cells: [0, 0] };
  const history = new EditHistory(original, 2);
  history.apply((draft) => { draft.cells[0] = 1; draft.cells[1] = 1; });
  assert.deepEqual(original.cells, [0, 0]);
  assert.equal(history.undo(), true);
  assert.deepEqual(history.current.cells, [0, 0]);
  assert.equal(history.redo(), true);
  assert.deepEqual(history.current.cells, [1, 1]);
  assert.throws(() => history.apply((draft) => { draft.cells[0] = 3; throw new Error('invalid'); }));
  assert.deepEqual(history.current.cells, [1, 1]);
  history.undo();
  history.apply((draft) => { draft.cells[0] = 2; });
  assert.equal(history.redo(), false);
});
