// What is kept in the browser, through the adapter. Storage can be shut or full, and what is in it broken: then nothing is kept, and nothing fails. It imports nothing.

/** The text kept under `key`, or null. */
export const readText = (key, { tab = false } = {}) => { try { return (tab ? sessionStorage : localStorage).getItem(key); } catch { return null; } };
/** Keeps a text under `key`, or with null takes away what is there. With `tab` only this tab of the browser has it. Says whether it was kept. */
export function keepText(key, text, { tab = false } = {}) {
  try {
    const store = tab ? sessionStorage : localStorage;
    if (text === null) store.removeItem(key); else store.setItem(key, text);
    return true;
  } catch { return false; }
}
/** What is kept under `key` as JSON, or null. */
export const readJson = (key) => { try { return JSON.parse(readText(key)); } catch { return null; } };
export const keepJson = (key, value) => keepText(key, value === null ? null : JSON.stringify(value));
