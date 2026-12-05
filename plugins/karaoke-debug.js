/*!
 * karaoke-debug — the raw engine output, lightly styled: the simplest plugin, and a starting
 * point for your own. Copy this file and karaoke-debug.css, and rename `debug` everywhere.
 *
 *   k.use('debug')
 *
 * The look is all in karaoke-debug.css. The JS only does what CSS can't: it scrolls the
 * current line into view whenever it changes.
 */
Karaoke.plugin('debug', function (k, options) {
	k.on('line', ({ el }) => {
		if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
	});
	// Listeners added with k.on() are removed for you when the plugin is turned off.
	// If you change anything else (styles, extra elements…), return a function that undoes it.
});
