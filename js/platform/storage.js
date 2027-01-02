// What is kept in the browser, through the adapter. Storage can be shut or full, and what is in it broken: then nothing is kept, and nothing fails. It imports nothing.

/** The text kept under `key`, or null. */
export const readText = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
/** Keeps a text under `key`, or with null takes away what is there. */
export const keepText = (key, text) => { try { if (text === null) localStorage.removeItem(key); else localStorage.setItem(key, text); } catch { /* not kept */ } };
/** What is kept under `key` as JSON, or null. */
export const readJson = (key) => { try { return JSON.parse(readText(key)); } catch { return null; } };
export const keepJson = (key, value) => keepText(key, value === null ? null : JSON.stringify(value));
