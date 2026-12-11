/*!
 * karaoke-yhchi — one big monospaced line (or word) at a time, black on white.
 * Homage to YOUNG-HAE CHANG HEAVY INDUSTRIES.
 *
 *   k.use('yhchi', { oneWord: true })
 *
 * Options:
 *   oneWord (true)  With word timing, show only the current word. Lines without word timing
 *                   always show whole. With oneWord: false, the whole line shows and words
 *                   not yet sung are faded.
 */
Karaoke.plugin('yhchi', function (k, { oneWord = true } = {}) {
	k.container.classList.toggle('karaoke-yhchi-lines', !oneWord);
	return () => k.container.classList.remove('karaoke-yhchi-lines');
});
