/*!
 * karaoke-apple — the lyrics view of the Apple Music app.
 * The current line is pinned near the top, its current word in bold. Upcoming lines follow
 * below, slightly transparent and slightly blurred. Each new line moves the stack up one step,
 * lines further down following a beat later.
 *
 *   k.use('apple', { anchor: 0.18 })
 *
 * Options:
 *   anchor (0.18)  Where the top of the current line sits, as a fraction of the container height.
 */
Karaoke.plugin('apple', function (k, { anchor = 0.18 } = {}) {
	// Every line moves by the same amount; the CSS staggers them using --karaoke-offset.
	function layout() {
		const el = k.lineEls[Math.max(0, k.index)];
		if (!el) return;
		const y = k.container.clientHeight * anchor - el.offsetTop;
		k.container.style.setProperty('--apple-shift', `${y}px`);
	}

	k.on('render', layout);
	k.on('line', layout);
	k.on('resize', layout);
	layout();

	return () => k.container.style.removeProperty('--apple-shift');
});
