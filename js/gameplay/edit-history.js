// Each edit replaces a plain level document. Play sessions use a separate copy.
export class EditHistory {
  constructor(document, limit = 100) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('History limit must be positive');
    this.limit = limit;
    this.current = structuredClone(document);
    this.past = [];
    this.future = [];
  }

  /** Apply one operation atomically. A brush stroke can change many cells in one operation. */
  apply(edit) {
    const next = structuredClone(this.current);
    edit(next);
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = next;
    this.future = [];
    return this.current;
  }

  undo() {
    if (!this.past.length) return false;
    this.future.push(this.current);
    this.current = this.past.pop();
    return true;
  }

  redo() {
    if (!this.future.length) return false;
    this.past.push(this.current);
    this.current = this.future.pop();
    return true;
  }
}
