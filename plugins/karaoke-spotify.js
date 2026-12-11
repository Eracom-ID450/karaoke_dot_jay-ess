/*!
 * karaoke-spotify — the lyrics view of the Spotify app.
 * Middle grey background; what has been sung is white, what is coming is black.
 * The current line sits in the middle of the screen; each new line moves the stack up.
 *
 *   k.use('spotify', { anchor: 0.5 })
 *
 * Options:
 *   anchor (0.5)  Where the middle of the current line sits, as a fraction of the container height.
 */
Karaoke.plugin('spotify', function (k, { anchor = 0.5 } = {}) {
	// Move the whole stack so the current line's middle lands on the anchor.
	function layout() {
		const el = k.lineEls[Math.max(0, k.index)];
		if (!el) return;
		const y = k.container.clientHeight * anchor - (el.offsetTop + el.offsetHeight / 2);
		k.container.style.setProperty('--spotify-shift', `${y}px`);
	}

	k.on('render', layout);
	k.on('line', layout);
	k.on('resize', layout);
	layout();

	return () => k.container.style.removeProperty('--spotify-shift');
});
