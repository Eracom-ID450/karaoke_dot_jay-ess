/*!
 * karaoke-video-scrub-shuffle — for Matisse.
 * A folder of videos behind the lyrics, in random order. Each video plays once forwards, then
 * once backwards, then the next one starts. It goes with any other plugin:
 *
 *   k.use('yhchi');
 *   k.use('video-scrub-shuffle', { folder: '../videos/', speed: 0.5 });
 *
 * Options:
 *   folder (required)  The folder of the videos, relative to the page.
 *   videos (all)       Which files to play, e.g. ['a.mp4', 'b.mp4']. Without it, the plugin reads
 *                      the folder's listing: that works with `python3 -m http.server`, but not on
 *                      every server (GitHub Pages has none), so list the files there.
 *   speed  (1)         Playback speed: 1 = normal, 0.5 = half speed, 2 = double.
 *
 * The videos pause when the karaoke pauses. They are muted. Each one is downloaded whole before
 * it plays, so keep them reasonably small (a few MB each).
 * Backwards, the video jumps from frame to frame (browsers can't play backwards). It is much
 * smoother with videos where every frame is a keyframe.
 *
 * ── Preparing the videos with ffmpeg (in the Terminal, in the videos' folder) ───────────────
 *
 *   Every frame a keyframe, same size and quality: smooth backwards.
 *     ffmpeg -i in.mp4 -c:v libx264 -g 1 -pix_fmt yuv420p -an out.mp4
 *
 *   The same, much lighter (720p, more compression): for GitHub and faster loading.
 *   A 10 s 1080p newsreel shot goes from 12.3 MB to 1.7 MB.
 *     ffmpeg -i in.mp4 -vf scale=-2:720 -c:v libx264 -preset slow -crf 32 -g 1 -pix_fmt yuv420p -an -movflags +faststart out.mp4
 *
 *   The whole folder at once, into a new folder `small`:
 *     mkdir small
 *     for f in *.mp4; do ffmpeg -i "$f" -vf scale=-2:720 -c:v libx264 -preset slow -crf 32 -g 1 -pix_fmt yuv420p -an -movflags +faststart "small/$f"; done
 *
 *   What the options mean:
 *     -g 1                every frame is a keyframe
 *     -vf scale=-2:720    720 pixels high, width to match (-2 keeps it an even number)
 *     -crf 32             compression: higher = smaller and blurrier (23 is ffmpeg's default;
 *                         28 looks better, 36 is smaller still: 1.2 MB for the same shot)
 *     -preset slow        takes longer to encode, for a smaller file
 *     -an                 no sound (the videos play muted anyway)
 *     -pix_fmt yuv420p    a colour format every browser can play
 *     -movflags +faststart  the file's index at the start, so it starts loading faster
 *
 * The CSS is in this file, just below: the video covers the container, behind the lyrics.
 * (The container needs a position: the demos' #stage is `position: fixed`.)
 */
Karaoke.plugin('video-scrub-shuffle', function (k, { folder, videos = null, speed = 1 } = {}) {
	if (!folder) throw new Error("video-scrub-shuffle: say where the videos are, e.g. { folder: '../videos/' }");

	const style = document.createElement('style');
	style.textContent = `
		.karaoke-video-scrub-shuffle {
			isolation: isolate; /* keeps the video above the container's background */
		}
		.karaoke-video-scrub-shuffle > .video-scrub-shuffle {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			object-fit: cover; /* fill the screen, cropping the edges if needed */
			z-index: -1;       /* behind the lyrics */
			pointer-events: none;
		}
	`;
	document.head.append(style);

	const video = document.createElement('video');
	video.className = 'video-scrub-shuffle';
	video.muted = true;
	video.playsInline = true;
	video.defaultPlaybackRate = speed;
	k.container.prepend(video);

	const base = new URL(folder.endsWith('/') ? folder : folder + '/', document.baseURI);
	let urls = [];         // every video
	let queue = [];        // the ones left to play, shuffled
	let running = k.playing;
	let backwards = false;
	let position = 0;      // where the backwards scrub is, in seconds
	let last = 0;          // performance.now() at the last backwards step
	let raf = 0;
	let failures = 0;
	let removed = false;

	let current = null;    // the URL of the video playing

	// Each video is downloaded whole, then played from memory: going backwards means jumping
	// around in the file, which `python3 -m http.server` can't do for a video it streams.
	async function next() {
		cancelAnimationFrame(raf);
		backwards = false;
		if (!queue.length) {
			queue = shuffle(urls.slice());
			// don't play the same video twice in a row when the shuffle starts over
			if (queue.length > 1 && queue[queue.length - 1] === current) queue.unshift(queue.pop());
		}
		current = queue.pop();
		let blob;
		try {
			blob = await (await fetch(current)).blob();
		} catch {
			return failed();
		}
		if (removed) return;
		if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
		video.src = URL.createObjectURL(blob);
		if (running) video.play().catch(() => {});
	}

	function failed() {
		console.warn(`video-scrub-shuffle: can't play ${decodeURI(current)}`);
		if (++failures < urls.length) next();
	}

	// Forwards is normal playback. At the end, scrub backwards: move currentTime back a little
	// every frame, skipping frames while the browser is still busy with the last jump.
	video.addEventListener('ended', () => {
		backwards = true;
		position = video.duration;
		last = performance.now();
		if (running) raf = requestAnimationFrame(stepBack);
	});

	function stepBack(now) {
		position -= ((now - last) / 1000) * speed;
		last = now;
		if (position <= 0) return next();
		if (!video.seeking) video.currentTime = position;
		raf = requestAnimationFrame(stepBack);
	}

	video.addEventListener('loadeddata', () => { failures = 0; });
	video.addEventListener('error', () => {
		if (video.getAttribute('src')) failed();
	});

	// follow the karaoke's play / pause
	function start() {
		running = true;
		if (backwards) {
			last = performance.now();
			raf = requestAnimationFrame(stepBack);
		} else if (video.getAttribute('src')) {
			video.play().catch(() => {});
		}
	}
	function stop() {
		running = false;
		video.pause();
		cancelAnimationFrame(raf);
	}
	k.on('play', start);
	k.on('pause', stop);
	k.on('end', stop);

	// the list of videos: the `videos` option, or the folder's listing
	async function listFolder() {
		const html = await (await fetch(base)).text();
		const page = new DOMParser().parseFromString(html, 'text/html');
		return [...page.querySelectorAll('a[href]')]
			.map((a) => a.getAttribute('href'))
			.filter((href) => /\.(mp4|webm|mov|m4v|ogv)$/i.test(href));
	}
	Promise.resolve(videos || listFolder()).then((names) => {
		if (removed) return;
		urls = names.map((name) => new URL(name, base).href);
		if (urls.length) next();
		else console.warn(`video-scrub-shuffle: no videos in ${base}`);
	});

	function shuffle(list) {
		for (let i = list.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	}

	return () => {
		removed = true;
		stop();
		if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
		video.removeAttribute('src');
		video.load();
		video.remove();
		style.remove();
	};
});
