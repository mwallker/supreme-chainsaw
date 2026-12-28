// The right button belongs to the game: the browser's own menu stays closed on the whole page. Every page loads this in its head as a
// plain script, not as a module, so that it holds while the rest is still loading and when that fails.
window.addEventListener('contextmenu', (event) => event.preventDefault(), true);
