/*!
 * karaoke-denis-burn-through — by Denis.
 * Each line is a full-screen panel, stacked on the next one. While the line is sung, its panel
 * heats up from black to dark red. When the line is over, a hole burns through the panel in
 * 10 frames, with flames on its edge, and shows the next one, still black.
 *
 *   k.use('denis-burn-through', { duration: 900, origin: 'center', flameSize: 700 })
 *
 * Options:
 *   duration  (900)       Burn time in milliseconds, for all 10 frames.
 *   origin    ('center')  Where the hole is: 'center' or 'random'.
 *   flameSize (700)       Height of the flames, in pixels of a 1920×1080 screen.
 *
 * The frames are denis-burn-through/rsrc_trou/trou01.svg … trou10.svg: one black shape each,
 * used as the hole in the panel's mask. Their units are pixels of a 1920×1080 screen, scaled
 * to the window, and each one is centred on the hole. A flame (rsrc_flamme/flamme1…6.png,
 * picked at random each frame) stands on every anchor point of the shape's path.
 * The fetch() of the SVGs needs the page to be served over http, like the .lrc.
 */
const denisFolder = new URL('denis-burn-through/', document.currentScript.src).href;

Karaoke.plugin('denis-burn-through', function (k, { duration = 900, origin = 'center', flameSize = 700 } = {}) {
	const frameNames = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];
	const flameUrls = [1, 2, 3, 4, 5, 6].map((n) => `${denisFolder}rsrc_flamme/flamme${n}.png`);
	flameUrls.forEach((url) => { new Image().src = url; }); // load them before the first burn

	// Each frame: { mask: the SVG as a url(), width, height, anchors: [[x, y], …] }
	let frames = [];
	Promise.all(frameNames.map((n) => loadFrame(`${denisFolder}rsrc_trou/trou${n}.svg`)))
		.then((list) => { frames = list; });

	// Flames sit in their own layer above the panels: inside a panel, the mask would cut them.
	const flamesEl = document.createElement('div');
	flamesEl.className = 'denis-flames';
	k.container.append(flamesEl);

	const timers = new Set();

	function burn(el) {
		if (!frames.length) return; // SVGs not loaded yet: the panel just disappears
		el.classList.add('denis-burning');
		const group = document.createElement('div');
		flamesEl.append(group);
		const x = origin === 'random' ? 0.2 + Math.random() * 0.6 : 0.5; // hole centre, 0–1
		const y = origin === 'random' ? 0.2 + Math.random() * 0.6 : 0.5;

		let f = 0;
		function step() {
			if (f === frames.length) { // burnt through: the panel is gone
				el.classList.remove('denis-burning');
				group.remove();
				return;
			}
			const frame = frames[f];
			const width = k.linesEl.clientWidth;
			const height = k.linesEl.clientHeight;
			const scale = Math.max(width / 1920, height / 1080);
			const left = x * width - (frame.width * scale) / 2;
			const top = y * height - (frame.height * scale) / 2;

			el.style.setProperty('--hole', frame.mask);
			el.style.setProperty('--hole-size', `${frame.width * scale}px ${frame.height * scale}px`);
			el.style.setProperty('--hole-position', `${left}px ${top}px`);

			group.replaceChildren(...frame.anchors.map(([ax, ay]) => {
				const img = document.createElement('img');
				img.src = flameUrls[Math.floor(Math.random() * flameUrls.length)];
				img.style.left = `${left + ax * scale}px`;
				img.style.top = `${top + ay * scale}px`;
				img.style.height = `${flameSize * scale}px`;
				return img;
			}));

			f++;
			const timer = setTimeout(() => { timers.delete(timer); step(); }, duration / frames.length);
			timers.add(timer);
		}
		step();
	}

	// Stop every burn and put the panels back as they were.
	function reset() {
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
		flamesEl.replaceChildren();
		for (const el of k.lineEls) {
			el.classList.remove('denis-burning');
			for (const name of ['--hole', '--hole-size', '--hole-position', '--heat']) el.style.removeProperty(name);
		}
	}

	// The current panel heats up while its line is sung: --heat goes from 0 to 1 (see the CSS).
	k.on('time', ({ lineProgress }) => {
		const el = k.lineEls[k.index];
		if (el) el.style.setProperty('--heat', lineProgress);
	});

	k.on('render', reset);
	k.on('line', ({ index, previous, previousEl }) => {
		if (previous > index) reset(); // going back (loop, seek): start clean
		else if (previousEl) burn(previousEl);
	});

	return () => {
		reset();
		flamesEl.remove();
	};

	// Read one trouXX.svg: its size (viewBox), the anchor points of its path, and the SVG itself
	// as a data: URL for the mask, so the frames never wait for the network.
	async function loadFrame(url) {
		const text = await (await fetch(url)).text();
		const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
		const [, , width, height] = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);
		const anchors = pathAnchors(svg.querySelector('path').getAttribute('d'));
		return { mask: `url("data:image/svg+xml,${encodeURIComponent(text)}")`, width, height, anchors };
	}

	// The end point of every segment of an SVG path: "M5,2 c1,1 2,2 3,3 …Z" -> [[5, 2], [8, 5], …]
	function pathAnchors(d) {
		const SIZES = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7 }; // numbers per segment
		const points = [];
		let x = 0, y = 0;
		for (const group of d.match(/[a-df-z][^a-df-z]*/gi)) { // "c.5-.38,3.41-1.79,…" (e is for 1e-5)
			const command = group[0];
			const type = command.toLowerCase();
			const relative = command === type;
			const n = SIZES[type]; // undefined for z: it has no numbers
			const numbers = (group.slice(1).match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
			for (let i = 0; n && i + n <= numbers.length; i += n) {
				const args = numbers.slice(i, i + n);
				if (type === 'h') x = relative ? x + args[0] : args[0];
				else if (type === 'v') y = relative ? y + args[0] : args[0];
				else {
					x = relative ? x + args[n - 2] : args[n - 2];
					y = relative ? y + args[n - 1] : args[n - 1];
				}
				points.push([x, y]);
			}
		}
		const [first, last] = [points[0], points[points.length - 1]];
		if (points.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1) points.pop();
		return points;
	}
});
