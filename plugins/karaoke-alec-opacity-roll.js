/*!
 * karaoke-alec-opacity-roll — by Alec.
 * The current line sits in the middle of the screen. Lines before and after it get smaller
 * and fainter the further they are from the middle, like text printed around a drum.
 *
 *   k.use('alec-opacity-roll', { shrink: 0.16, minScale: 0.2, gap: 0.3 })
 *
 * Options:
 *   shrink   (0.16)  How much smaller each step away from the middle gets (0.16 = 16% per line).
 *   minScale (0.2)   Lines never get smaller than this.
 *   gap      (0.3)   Space between lines, in em of the current line, shrinking with them.
 *
 * Fading is done in the CSS, from --karaoke-distance. Sizes and positions are done here,
 * because each line's place depends on the size of every line between it and the middle.
 */
Karaoke.plugin('alec-opacity-roll', function (k, { shrink = 0.16, minScale = 0.2, gap = 0.3 } = {}) {
	function layout() {
		const els = k.lineEls;
		if (!els.length) return;
		const focus = Math.max(0, k.index);
		const gapPx = gap * parseFloat(getComputedStyle(els[focus]).fontSize);
		const scale = (j) => Math.max(minScale, 1 - Math.abs(j - focus) * shrink);
		const half = (j) => (els[j].offsetHeight * scale(j)) / 2; // offsetHeight ignores transforms
		const place = (j, y) => {
			els[j].style.setProperty('--roll-y', `${y}px`);
			els[j].style.setProperty('--roll-scale', scale(j));
		};

		place(focus, 0);
		for (let j = focus + 1, y = 0; j < els.length; j++) {
			y += half(j - 1) + gapPx * scale(j) + half(j);
			place(j, y);
		}
		for (let j = focus - 1, y = 0; j >= 0; j--) {
			y -= half(j + 1) + gapPx * scale(j) + half(j);
			place(j, y);
		}
	}

	k.on('render', layout);
	k.on('line', layout);
	k.on('resize', layout);
	layout();

	return () => {
		for (const el of k.lineEls) {
			el.style.removeProperty('--roll-y');
			el.style.removeProperty('--roll-scale');
		}
	};
});
