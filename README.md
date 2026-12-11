# karaoke_dot_jay-ess

Web typographic animation project based on `.lrc` files.

Open the folder over HTTP (`python3 -m http.server`, then http://localhost:8000) — the `.lrc` files can't be fetched from `file://`.

## Structure

```
karaoke.js                    the engine: reads the .lrc, keeps time, puts the lyrics in the page
plugins/karaoke-<name>.js     a plugin's behaviour (optional)
plugins/karaoke-<name>.css    a plugin's look
demos/<name>_lines.html       a plugin playing lorem-ipsum_lines.lrc (line timing)
demos/<name>_words.html       a plugin playing lorem-ipsum_words.lrc (word timing)
demos/debug_images.html       debug playing lorem-ipsum_images.lrc (word timing + images from images/)
```

The example song is Lorem Ipsum: four lines in 3/4 at 100 bpm. In the words version, "dolor" is sung in two syllables (`do<00:03.40>lor`).

**The engine has no look of its own.** It puts every line in the page as plain elements, and keeps their classes and CSS variables up to date as the song plays. Everything you see (layout, fonts, colours, animations) is a plugin.

| plugin | what it does |
| --- | --- |
| `yhchi` | one big monospaced word (or line) at a time, black on white; `{ fit: true }` sizes it to fill the window, whatever the font |
| `spotify` | grey background; sung lines white, upcoming black; current line in the middle |
| `apple` | current line pinned near the top, current word bold; upcoming lines faded and slightly blurred |
| `alec-opacity-roll` | current line in the middle; lines get smaller and fainter away from it |
| `denis-burn-through` | full-screen panels; a hole (10 SVG frames, flames on its edge) burns through each one to show the next |
| `debug` | the raw engine output, lightly styled: the example to start from |

## What the engine gives you

```html
<div class="karaoke karaoke-yourname">                  ← the container; karaoke-playing while playing
  <div class="karaoke-lines">
    <p class="karaoke-line karaoke-current" data-offset="0" style="--karaoke-offset: 0; --karaoke-distance: 0">
      <span class="karaoke-word karaoke-past">Lorem</span>
      <span class="karaoke-word karaoke-current">ipsum</span>
      <span class="karaoke-word karaoke-future">
        <span class="karaoke-syllable karaoke-future">do</span><span class="karaoke-syllable karaoke-future">lor</span>
      </span>
```

- Lines and words are `karaoke-past`, `karaoke-current` or `karaoke-future`. Blank lines are also `karaoke-empty`.
- Words only exist when the `.lrc` has word timing (`<mm:ss.xx>` tags).
- A tag inside a word (`do<00:03.40>lor`) splits it into `karaoke-syllable` spans, with the same three states. The word stays current while any of its syllables is.
- `--karaoke-offset` / `data-offset`: where a line is relative to the current one (−1 previous, 0 current, 1 next…). `--karaoke-distance` is the same without the sign. Handy in `calc()`: `opacity: calc(1 - var(--karaoke-distance) * .2)`.
- Images: write `<img …>` tags anywhere in the lyrics, e.g. `[00:01.00]<img src="low.jpg">Lorem <00:01.60><img src="rick.gif" class="roll">ipsum`. They become `<img class="karaoke-image">` with the same three states as the word they touch (or their line, without word timing). Paths are relative to the `.lrc` file. The `images` option says where they go: `'line'` (default) before/after their word's span, `'word'` inside it, `'aside'` all together in a `div.karaoke-images` next to `div.karaoke-lines`.
- Events, for JS: `render`, `line`, `word`, `syllable`, `time` (every frame, with progress), `play`, `pause`, `end`, `resize`.

## Writing the page's JS

One command per line. The order doesn't matter: `play()` waits for `load()` to finish.

```js
const k = new Karaoke('#stage');     // where the lyrics go
k.use('debug');                      // a plugin (more than one: one k.use() per plugin)
k.use('yhchi', { oneWord: false });  // a plugin with options
k.loop = true;                       // start over at the end
k.maxGap = 2;                        // long silences last 2 seconds at most
k.images = 'aside';                  // images: 'line' (default), 'word' or 'aside'
k.load('song.lrc');
k.play();
k.pauseOnClick();                    // click anywhere to pause / play
```

Settings and their defaults: `loop = false`, `autoplay = false`, `compressWhitespace = true`, `maxGap = 1`, `images = 'line'`. A misspelled setting (`k.Loop = true`) prints a warning in the console.

The full reference is at the top of `karaoke.js`.

## Making a plugin

Start from `debug`, the simplest one. Copy `plugins/karaoke-debug.css` and `plugins/karaoke-debug.js`, rename them (e.g. `karaoke-jane-falling.css` / `.js`), and replace `debug` with your name everywhere inside.

- **CSS**: start every rule with `.karaoke-jane-falling`, so it only applies while your plugin is on.

  ```css
  .karaoke-jane-falling { background: black; color: white; }
  .karaoke-jane-falling .karaoke-line:not(.karaoke-current) { display: none; }
  ```

- **JS** (optional, a plugin can be CSS only): register it under the same name.

  ```js
  Karaoke.plugin('jane-falling', function (k, options) {
  	k.on('line', ({ el, previousEl }) => {
  		// el: the line that just started; previousEl: the one that just ended
  	});
  	return () => { /* undo anything you changed outside of k.on() */ };
  });
  ```

To use it in a page:

```html
<link rel="stylesheet" href="plugins/karaoke-jane-falling.css">
<main id="stage"></main>
<script src="karaoke.js"></script>
<script src="plugins/karaoke-jane-falling.js"></script>
<script>
	const k = new Karaoke('#stage');
	k.use('jane-falling');
	k.load('song.lrc');
	k.play();
</script>
```

Or copy `demos/debug_lines.html` / `demos/debug_words.html` and replace `debug` with your name; then add them to `index.html`.


