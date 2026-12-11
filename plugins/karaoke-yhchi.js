/*!
 * karaoke-yhchi — one big monospaced line (or word) at a time, black on white.
 * Homage to YOUNG-HAE CHANG HEAVY INDUSTRIES.
 *
 *   k.use('yhchi', { oneWord: true, fit: false })
 *
 * Options:
 *   oneWord (true)  With word timing, show only the current word. Lines without word timing
 *                   always show whole. With oneWord: false, the whole line shows and words
 *                   not yet sung are faded.
 *   fit (false)     Make the word (or line) as big as the window allows, on one row, whatever
 *                   the font. The padding of .karaoke-lines is kept as a margin.
 */
Karaoke.plugin('yhchi', function (k, { oneWord = true, fit = false } = {}) {
	k.container.classList.toggle('karaoke-yhchi-lines', !oneWord);
	k.container.classList.toggle('karaoke-yhchi-fit', fit);
	const removeClasses = () => k.container.classList.remove('karaoke-yhchi-lines', 'karaoke-yhchi-fit');
	if (!fit) return removeClasses;

	// Measure the current line at 100px, then scale it to the space left inside the padding.
	function fitText() {
		const el = k.lineEls[k.index];
		if (!el) return;
		const box = getComputedStyle(k.linesEl);
		const width = k.linesEl.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
		const height = k.linesEl.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom);
		el.style.fontSize = '100px';
		const text = el.getBoundingClientRect();
		if (!text.width) return; // nothing to show yet
		el.style.fontSize = Math.floor(100 * Math.min(width / text.width, height / text.height)) + 'px';
	}

	k.on('line', fitText);
	k.on('word', fitText);
	k.on('resize', fitText);
	document.fonts.addEventListener('loadingdone', fitText); // a web font arrived: sizes changed

	return () => {
		document.fonts.removeEventListener('loadingdone', fitText);
		for (const el of k.lineEls) el.style.fontSize = '';
		removeClasses();
	};
});
