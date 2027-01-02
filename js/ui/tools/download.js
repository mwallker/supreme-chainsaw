// For the pages that make pictures: saving one as a file.
import { make } from '../dom.js';

/** Saves a blob as a file of this name. */
export function download(blob, name) {
  const link = make('a', { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
