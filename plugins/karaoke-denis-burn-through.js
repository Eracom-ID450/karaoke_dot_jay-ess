/*!
 * karaoke-denis-burn-through — by Denis.
 * Each line is a card on a stack. When the line is over, the top card burns away from a
 * point outwards, showing the next one underneath.
 *
 *   k.use('denis-burn-through', { duration: 900, origin: 'center' })
 *
 * Options:
 *   duration (900)       Burn time in milliseconds.
 *   origin   ('center')  Where the burn starts: 'center' or 'random'.
 *
 * The burn itself is in the CSS: a card that becomes .karaoke-past plays the `karaoke-burn`
 * animation, which grows a transparent hole in its mask (--burn) from --burn-x / --burn-y.
 * To try something else (an animated SVG mask, a noise texture…), the 'line' listener below
 * is the place: `previousEl` is the card that has just started to burn.
 */
Karaoke.plugin('denis-burn-through', function (k, { duration = 900, origin = 'center' } = {}) {
	k.container.style.setProperty('--burn-duration', `${duration}ms`);

	k.on('line', ({ index, previous, previousEl }) => {
		if (!previousEl || previous > index) return; // only when moving forward
		if (origin === 'random') {
			previousEl.style.setProperty('--burn-x', `${20 + Math.random() * 60}%`);
			previousEl.style.setProperty('--burn-y', `${20 + Math.random() * 60}%`);
		}
	});

	return () => {
		k.container.style.removeProperty('--burn-duration');
		for (const el of k.lineEls) {
			el.style.removeProperty('--burn-x');
			el.style.removeProperty('--burn-y');
		}
	};
});
