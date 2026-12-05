/*!
 * karaoke.js — a .lrc engine.
 *
 * It reads an .lrc file, keeps time, and puts the lyrics in the page as plain elements whose
 * classes and CSS variables say where each line and word stands. It has no look of its own:
 * every style, layout and animation lives in a plugin (plugins/karaoke-<name>.js + .css).
 * 
 * example minimal implmentation in a html file:
	<style>
		.karaoke-line { margin: 0.5rem 0; }
		.karaoke-past { opacity: 0.3; }
		.karaoke-current { opacity: 1; font-weight: bold; }
		.karaoke-future { opacity: 0.6;  } 
	</style>
	<main id="stage"></main>
	<script src="karaoke.js"></script>
	<script type="module">
		const k = new Karaoke(document.getElementById('stage'));
		await k.load('song.lrc');
		k.play();
	</script>
 *
 * example with a plugin (copy plugins/karaoke-debug.* to start your own):
	<link rel="stylesheet" href="plugins/karaoke-debug.css">
	<main id="stage"></main>
	<script src="karaoke.js"></script>
	<script src="plugins/karaoke-debug.js"></script>
	<script type="module">
		const k = new Karaoke(document.getElementById('stage'), { plugins: ['debug'] });
		await k.load('song.lrc');
		k.play();
	</script>
 *
 * ── Options ────────────────────────────────────────────────────────────────────────────────
 *   compressWhitespace (true)  Empty stretches (intro, blank [mm:ss] lines) last at most `maxGap` seconds.
 *   maxGap             (1)     Max seconds an empty stretch may last when compressing.
 *   autoplay           (false) Start playing as soon as lyrics are loaded.
 *   loop               (false) Restart from the top when the song ends ('end' is not emitted).
 *   plugins            ([])    Plugins to use: 'name' or ['name', { ...options }].
 *   onLine, onWord, onEnd      Shortcuts for k.on('line' | 'word' | 'end', fn).
 *
 * ── DOM ────────────────────────────────────────────────────────────────────────────────────
 *   <div class="karaoke karaoke-<plugin> [karaoke-playing]" style="--karaoke-index: 3">
 *     <div class="karaoke-lines">
 *       <p class="karaoke-line karaoke-past|current|future [karaoke-empty]"
 *          data-index="0" data-offset="-3" style="--karaoke-offset: -3; --karaoke-distance: 3">
 *         <span class="karaoke-word karaoke-past|current|future" data-index="0" data-text="Lorem">Lorem</span>
 *         …
 *         <span class="karaoke-word …" data-index="2" data-text="dolor">
 *           <span class="karaoke-syllable karaoke-past|current|future" data-index="0">do</span><span …>lor</span>
 *         </span>
 *
 *   Every line is always in the page; plugins decide what to show. `offset` is the line's
 *   position relative to the current one (-1 = previous, 0 = current, 1 = next…), `distance`
 *   its absolute value. Words only exist with word timing (enhanced LRC); words of past lines are
 *   past, words of future lines are future. Syllables only exist inside words split by a tag with no
 *   space around it (`do<00:03.40>lor`); a word is current while any of its syllables is.
 *
 * ── Events ─────────────────────────────────────────────────────────────────────────────────
 *   k.on(type, fn) returns a function that removes the listener. fn receives one object:
 *   render  { lineEls }                                    the lyrics were (re)built
 *   line    { index, line, el, previous, previousEl }      current line changed (index -1 = none yet)
 *   word    { index, word, el, lineIndex, line }           current word changed (word timing only)
 *   syllable { index, syllable, el, wordIndex, word, … }   current syllable changed (split words only)
 *   time    { time, lineProgress, wordProgress }           every update (each frame while playing)
 *   play, pause, end, resize                               playback state / container size changed
 *
 * ── Plugins ────────────────────────────────────────────────────────────────────────────────
 *   Karaoke.plugin('name', function (k, options) {
 *     k.on('line', ({ el }) => { … });   // listeners added here are removed with the plugin
 *     return () => { … };                // optional: undo anything else the plugin did
 *   });
 *   k.use('name', options) adds the class `karaoke-name` to the container and runs the plugin;
 *   k.unuse('name') undoes it. A name nobody registered still gets its class: CSS-only plugins work.
 *
 * Enhanced LRC (word timing) looks like `[00:01.00]Lorem <00:01.60>ipsum <00:02.80>do<00:03.40>lor`.
 * Each <mm:ss.xx> tag is when the text after it starts; one inside a word splits it into syllables.
 */
(function (global) {
	'use strict';

	const TIME_TAG = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
	const WORD_TAG = /<(\d+):(\d+(?:\.\d+)?)>/g;
	const META_TAG = /^\[([a-z]+):\s*(.*?)\s*\]$/i;
	const STATES = ['past', 'current', 'future'];
	const toSeconds = (m, s) => Number(m) * 60 + Number(s);
	const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);

	// "Lorem <00:01.60>ipsum <00:02.80>do<00:03.40>lor" -> [{ text, at, syllables }],
	// `at` = seconds after the line starts. A tag inside a word (no space on either side) splits
	// it into syllables: { text: 'dolor', at, syllables: [{ text: 'do', at }, { text: 'lor', at }] }.
	// `syllables` is null for words sung in one go. Returns null when the line has no word tags.
	function parseWords(lyric, lineTime) {
		const tags = [...lyric.matchAll(WORD_TAG)];
		if (!tags.length) return null;
		const pieces = [];
		let at = 0;
		let last = 0;
		for (const tag of tags) {
			const text = lyric.slice(last, tag.index);
			if (text.trim()) pieces.push({ text, at });
			at = Math.max(0, toSeconds(tag[1], tag[2]) - lineTime);
			last = tag.index + tag[0].length;
		}
		const tail = lyric.slice(last);
		if (tail.trim()) pieces.push({ text: tail, at });
		// Keep times in order even if the file has a typo (a word stamped before the previous one).
		for (let i = 1; i < pieces.length; i++) pieces[i].at = Math.max(pieces[i].at, pieces[i - 1].at);

		const words = [];
		for (const piece of pieces) {
			const word = words[words.length - 1];
			if (word && !/\s$/.test(word.text) && !/^\s/.test(piece.text)) {
				word.text += piece.text;
				word.syllables.push(piece);
			} else {
				words.push({ text: piece.text, at: piece.at, syllables: [piece] });
			}
		}
		for (const word of words) if (word.syllables.length < 2) word.syllables = null;
		return words;
	}

	function parse(text) {
		const meta = {};
		const lines = [];

		for (const raw of text.split(/\r?\n/)) {
			const row = raw.trim();
			if (!row) continue;

			const stamps = [...row.matchAll(TIME_TAG)];
			if (stamps.length) {
				const lyric = row.replace(TIME_TAG, '').trim();
				const words = parseWords(lyric, toSeconds(stamps[0][1], stamps[0][2]));
				const plain = words ? words.map((w) => w.text).join('').trim() : lyric;
				for (const [, m, s] of stamps) lines.push({ time: toSeconds(m, s), text: plain, words });
				continue;
			}

			const metaMatch = row.match(META_TAG);
			if (metaMatch) meta[metaMatch[1].toLowerCase()] = metaMatch[2];
		}

		const offset = Number(meta.offset) / 1000 || 0; // [offset:+/-ms]
		for (const l of lines) l.time = Math.max(0, l.time + offset);
		lines.sort((a, b) => a.time - b.time);

		return { meta, lines };
	}

	// Build the playback timeline: each line (and word) gets a `start` in playback seconds.
	// Without compression start === time. With compression, any empty stretch
	// (the intro before the first lyric, or a blank line until the next one)
	// is capped at maxGap. Timing inside a line is never changed.
	// Lines that would last zero seconds (e.g. a blank line stamped like the next one) are dropped.
	// `end` is when the last line stops: [length:] if the file has it, otherwise a few seconds later.
	function buildTimeline(lines, meta, { compressWhitespace, maxGap }) {
		let out = [];
		let cursor = 0;
		let prevTime = 0;
		let prevEmpty = true; // the intro counts as an empty stretch

		for (const line of lines) {
			let gap = line.time - prevTime;
			if (compressWhitespace && prevEmpty) gap = Math.min(gap, maxGap);
			cursor += gap;
			const start = cursor;
			const words = line.words && line.words.map((w) => ({
				text: w.text,
				start: start + w.at,
				syllables: w.syllables && w.syllables.map((s) => ({ text: s.text, start: start + s.at })),
			}));
			out.push({ time: line.time, text: line.text, start, words });
			prevTime = line.time;
			prevEmpty = line.text === '';
		}
		out = out.filter((l, i) => !out[i + 1] || out[i + 1].start > l.start);

		const last = out[out.length - 1];
		if (!last) return { lines: out, end: 0 };
		const length = /^(\d+):(\d+(?:\.\d+)?)$/.exec(meta.length || '');
		let tail = last.text ? 3 : 0;
		if (length) tail = Math.max(0, toSeconds(length[1], length[2]) - last.time);
		if (last.words) tail = Math.max(tail, last.words[last.words.length - 1].start - last.start + 1);
		return { lines: out, end: last.start + tail };
	}

	function span(className, index, text) {
		const el = document.createElement('span');
		el.className = className + ' karaoke-future';
		el.dataset.index = index;
		el.textContent = text;
		return el;
	}

	// Put a line's text into `el`, as word <span>s when it has word timing, and syllable <span>s
	// inside words that have them. Spaces between words are plain text, outside the spans.
	// Returns { words: [span], syllables: [[span] per word] }.
	function fillLine(el, line) {
		if (!line.words) {
			el.textContent = line.text;
			return { words: [], syllables: [] };
		}
		const nodes = [];
		const syllables = [];
		const words = line.words.map((w, i) => {
			const [, before, text, after] = w.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
			if (before && nodes.length) nodes.push(' ');
			const word = span('karaoke-word', i, text);
			word.dataset.text = text;
			const parts = w.syllables ? w.syllables.map((s, j) => span('karaoke-syllable', j, s.text.trim())) : [];
			if (parts.length) word.replaceChildren(...parts);
			syllables.push(parts);
			nodes.push(word);
			if (after) nodes.push(' ');
			return word;
		});
		el.replaceChildren(...nodes);
		return { words, syllables };
	}

	function setState(el, state) {
		for (const s of STATES) el.classList.toggle('karaoke-' + s, s === state);
	}

	const registry = Object.create(null);

	class Karaoke {
		/** Register a plugin: setup(karaoke, options) may return a cleanup function. */
		static plugin(name, setup) {
			registry[name] = setup;
			return setup;
		}

		static get plugins() { return registry; }

		static parse(text) { return parse(text); }

		constructor(container, options = {}) {
			this.container = container;
			this.options = Object.assign(
				{
					compressWhitespace: true, maxGap: 1, autoplay: false, loop: false,
					plugins: [], onLine: null, onWord: null, onEnd: null,
				},
				options
			);
			this.meta = {};
			this.timeline = [];
			this.lineEls = [];      // one <p> per timeline line
			this.wordEls = [];      // per line, its word <span>s ([] without word timing)
			this.syllableEls = [];  // per line, per word, its syllable <span>s ([] when not split)
			this.index = -1;        // current line
			this.word = -1;         // current word within that line
			this.syllable = -1;     // current syllable within that word
			this.playing = false;
			this._end = 0;
			this._states = [];      // last state applied to each line
			this._listeners = Object.create(null);
			this._plugins = new Map();
			this._collecting = null;
			this._elapsed = 0;      // playback seconds accumulated before the last resume
			this._startedAt = 0;    // performance.now() at last resume
			this._raf = 0;
			this._tick = this._tick.bind(this);

			container.classList.add('karaoke');
			this.linesEl = document.createElement('div');
			this.linesEl.className = 'karaoke-lines';
			container.replaceChildren(this.linesEl);

			if (typeof ResizeObserver !== 'undefined') {
				this._resizeObserver = new ResizeObserver(() => this._emit('resize', {}));
				this._resizeObserver.observe(container);
			}

			if (this.options.onLine) this.on('line', this.options.onLine);
			if (this.options.onWord) this.on('word', this.options.onWord);
			if (this.options.onEnd) this.on('end', this.options.onEnd);
			for (const p of this.options.plugins) {
				if (Array.isArray(p)) this.use(p[0], p[1]);
				else this.use(p);
			}
		}

		// ── events ──────────────────────────────────────────────────────────────

		on(type, fn) {
			(this._listeners[type] = this._listeners[type] || []).push(fn);
			const off = () => this.off(type, fn);
			if (this._collecting) this._collecting.push(off);
			return off;
		}

		off(type, fn) {
			const list = this._listeners[type];
			const i = list ? list.indexOf(fn) : -1;
			if (i >= 0) list.splice(i, 1);
			return this;
		}

		_emit(type, detail) {
			const list = this._listeners[type];
			if (list) for (const fn of list.slice()) fn(detail);
		}

		// ── plugins ─────────────────────────────────────────────────────────────

		use(name, options = {}) {
			this.unuse(name);
			const record = { offs: [], cleanup: null };
			this._plugins.set(name, record);
			this.container.classList.add('karaoke-' + name);
			const setup = registry[name];
			if (setup) {
				const outer = this._collecting;
				this._collecting = record.offs;
				try {
					const cleanup = setup(this, options);
					if (typeof cleanup === 'function') record.cleanup = cleanup;
				} finally {
					this._collecting = outer;
				}
			}
			return this;
		}

		unuse(name) {
			const record = this._plugins.get(name);
			if (!record) return this;
			this._plugins.delete(name);
			for (const off of record.offs) off();
			if (record.cleanup) record.cleanup();
			this.container.classList.remove('karaoke-' + name);
			return this;
		}

		uses(name) { return this._plugins.has(name); }

		/** Stop, remove every plugin and listener, and empty the container. */
		destroy() {
			this.pause();
			for (const name of [...this._plugins.keys()]) this.unuse(name);
			if (this._resizeObserver) this._resizeObserver.disconnect();
			this._listeners = Object.create(null);
			this.container.classList.remove('karaoke', 'karaoke-playing');
			this.container.style.removeProperty('--karaoke-index');
			this.container.replaceChildren();
		}

		// ── loading ─────────────────────────────────────────────────────────────

		async load(url) {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`karaoke.js: failed to load ${url} (${res.status})`);
			return this.loadText(await res.text());
		}

		loadText(text) {
			this.pause();
			this._elapsed = 0;
			const { meta, lines } = parse(text);
			const timeline = buildTimeline(lines, meta, this.options);
			this.meta = meta;
			this.timeline = timeline.lines;
			this._end = timeline.end;
			this._render();
			this._update(0);
			if (this.options.autoplay) this.play();
			return this;
		}

		// ── playback ────────────────────────────────────────────────────────────

		get currentTime() {
			return this.playing
				? this._elapsed + (performance.now() - this._startedAt) / 1000
				: this._elapsed;
		}

		get duration() { return this._end; }

		play() {
			if (this.playing || !this.timeline.length) return this;
			if (this._elapsed >= this.duration) this._elapsed = 0;
			this.playing = true;
			this._startedAt = performance.now();
			this._raf = requestAnimationFrame(this._tick);
			this.container.classList.add('karaoke-playing');
			this._emit('play', {});
			return this;
		}

		pause() {
			if (!this.playing) return this;
			this._elapsed = this.currentTime;
			this.playing = false;
			cancelAnimationFrame(this._raf);
			this.container.classList.remove('karaoke-playing');
			this._emit('pause', {});
			return this;
		}

		toggle() { return this.playing ? this.pause() : this.play(); }

		stop() {
			this.pause();
			this._elapsed = 0;
			this._update(0);
			return this;
		}

		seek(seconds) {
			this._elapsed = Math.max(0, Math.min(seconds, this.duration));
			if (this.playing) this._startedAt = performance.now();
			this._update(this._elapsed);
			return this;
		}

		_tick() {
			const t = this.currentTime;
			if (t >= this.duration && this.options.loop) {
				this._elapsed = 0;
				this._startedAt = performance.now();
				this._update(0);
			} else if (t >= this.duration) {
				this.pause();
				this._elapsed = this.duration;
				this._update(this.duration);
				this._emit('end', {});
				return;
			} else {
				this._update(t);
			}
			this._raf = requestAnimationFrame(this._tick);
		}

		// ── state ───────────────────────────────────────────────────────────────

		_update(t) {
			const lines = this.timeline;
			let i = -1;
			while (i + 1 < lines.length && lines[i + 1].start <= t) i++;
			if (i !== this.index) this._setLine(i);

			const line = lines[i];
			let w = -1;
			if (line && line.words) {
				while (w + 1 < line.words.length && line.words[w + 1].start <= t) w++;
			}
			if (w !== this.word) this._setWord(w);

			const word = line && line.words && line.words[w];
			let s = -1;
			if (word && word.syllables) {
				while (s + 1 < word.syllables.length && word.syllables[s + 1].start <= t) s++;
			}
			if (s !== this.syllable) this._setSyllable(s);

			if (this._listeners.time && this._listeners.time.length) {
				const next = lines[i + 1];
				const lineEnd = next ? next.start : this.duration;
				const nextWord = word && line.words[w + 1];
				const wordEnd = nextWord ? nextWord.start : lineEnd;
				this._emit('time', {
					time: t,
					lineProgress: line ? clamp01((t - line.start) / (lineEnd - line.start)) : 0,
					wordProgress: word ? clamp01((t - word.start) / (wordEnd - word.start)) : 0,
				});
			}
		}

		_setLine(i) {
			const previous = this.index;
			this.index = i;
			this.word = -1;
			this.syllable = -1;
			this.container.style.setProperty('--karaoke-index', i);

			this.lineEls.forEach((el, j) => {
				const offset = j - i;
				el.dataset.offset = offset;
				el.style.setProperty('--karaoke-offset', offset);
				el.style.setProperty('--karaoke-distance', Math.abs(offset));
				const state = offset < 0 ? 'past' : offset === 0 ? 'current' : 'future';
				if (this._states[j] === state) return;
				this._states[j] = state;
				setState(el, state);
				this.wordEls[j].forEach((_, w) => this._setWordState(j, w, state === 'past' ? 'past' : 'future'));
			});

			this._emit('line', {
				index: i,
				line: this.timeline[i] || null,
				el: this.lineEls[i] || null,
				previous,
				previousEl: this.lineEls[previous] || null,
			});
		}

		_setWord(w) {
			this.word = w;
			this.syllable = -1;
			const spans = this.wordEls[this.index] || [];
			spans.forEach((_, j) => this._setWordState(this.index, j, j < w ? 'past' : j === w ? 'current' : 'future'));

			const line = this.timeline[this.index];
			const word = line && line.words && line.words[w];
			if (word) this._emit('word', { index: w, word, el: spans[w], lineIndex: this.index, line });
		}

		_setSyllable(s) {
			this.syllable = s;
			const spans = (this.syllableEls[this.index] || [])[this.word] || [];
			spans.forEach((el, j) => setState(el, j < s ? 'past' : j === s ? 'current' : 'future'));

			const line = this.timeline[this.index];
			const word = line && line.words && line.words[this.word];
			const syllable = word && word.syllables && word.syllables[s];
			if (syllable) {
				this._emit('syllable', {
					index: s, syllable, el: spans[s], wordIndex: this.word, word, lineIndex: this.index, line,
				});
			}
		}

		// A word and its syllables: a current word's syllables start as future, then follow _setSyllable.
		_setWordState(i, j, state) {
			setState(this.wordEls[i][j], state);
			for (const el of this.syllableEls[i][j]) setState(el, state === 'past' ? 'past' : 'future');
		}

		_render() {
			this.index = -1;
			this.word = -1;
			this.syllable = -1;
			this._states = [];
			this.wordEls = [];
			this.syllableEls = [];
			this.lineEls = this.timeline.map((line, i) => {
				const el = document.createElement('p');
				el.className = 'karaoke-line' + (line.text ? '' : ' karaoke-empty');
				el.dataset.index = i;
				const { words, syllables } = fillLine(el, line);
				this.wordEls.push(words);
				this.syllableEls.push(syllables);
				return el;
			});
			this.linesEl.replaceChildren(...this.lineEls);
			this._setLine(-1);
			this._emit('render', { lineEls: this.lineEls });
		}
	}

	global.Karaoke = Karaoke;
	if (typeof module === 'object' && module.exports) module.exports = Karaoke;
})(typeof window !== 'undefined' ? window : globalThis);
