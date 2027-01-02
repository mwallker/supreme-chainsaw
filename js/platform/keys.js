// What the adapter says of a key, in place of the event of the browser.

const LETTERLESS = ['range', 'checkbox', 'radio', 'button', 'color'];

/**
 * `key` is what is typed and `code` the place on the keyboard. `inText` says that it is typed into text or a number, and `inControl` into a field or a list
 * of any kind. `inField` says that the focus is in a field,
 * whatever it takes, and `onButton` that it is on a button. `consume()` keeps the browser from doing its own with it, `stop()` keeps it from what is around, and `halt()` from all who still listen.
 */
export function keyOf(event) {
  const target = event.target, tag = target?.tagName || '';
  return {
    key: event.key, code: event.code, ctrl: !!event.ctrlKey, meta: !!event.metaKey, alt: !!event.altKey, repeat: !!event.repeat,
    inText: !!(target?.isContentEditable || tag === 'TEXTAREA' || (tag === 'INPUT' && !LETTERLESS.includes(target.type))),
    inControl: /^(INPUT|TEXTAREA|SELECT)$/.test(tag),
    inField: tag === 'INPUT' || tag === 'TEXTAREA', onButton: tag === 'BUTTON',
    consume: () => event.preventDefault(),
    stop: () => event.stopPropagation(),
    halt: () => event.stopImmediatePropagation(),
  };
}
