# Home: the page at kshitijbhatnagar.com

`vite.home.config.ts` builds this folder into the site, after the site and the race. `src/html/home.ts` writes its head, its structured data and the text that search engines and visitors without JavaScript read.

Work on it: `npm run dev:home`, then open http://localhost:5173. `node home/tools/serve.mjs` serves it at http://127.0.0.1:4173 with the bench described below, and `DIST=dist` in front of that serves the built site. Turn the sound on in the top bar.

- `?still` shows it without motion, as someone sees it who has motion turned off.
- `?plain` shows it without 3D. The same page comes up by itself on a device that cannot draw 3D.
- `#hapnin`, `#career/role-2` and so on open a page straight away.

## How it works

The whole page is one flight. One canvas, one camera, one long world. Scrolling moves the camera along a road, and the places on that road lie in every direction: ahead, above, below, to the side. The road is a table in `voyage/story.js`, and `STORY.md` tells it in words.

- `voyage/main.js`: scroll turned into a place on the road, the opening, the frame with its live numbers.
- `voyage/engine/`: what every chapter uses.
  - `world.js` holds the camera, the astronaut, the spark and the chapters. Its first lines say what a chapter has to give.
  - `worlds.js` makes the colored glass globes you fly into. `room.js` lights what stands inside, with its name in giant letters behind it.
  - `picture.js` is the lens: focus, blur, glow, grain. `grains.js` draws points of light through it.
  - `track.js` is the curve that carries the camera. Nothing on the road may jump.
  - `words.js` and `marks.js` are real text over the picture: the lines, the buttons, and readings that are worked out from what is on screen.
  - `screen.js` plays a film on one clean screen. There are no phones.
- `voyage/chapters/`: one file for each stop, with a folder of its parts beside it. To add a stop, write a chapter and add a line to `story.js`.
- `voyage/cast/`: who and what turns up in more than one place, such as the astronaut, the spark and the hole.
- `voyage/pages/`: the full page behind each stop. It opens beside the scene, and the scene moves over. `voyage/menu.js` leads everywhere.
- `voyage/sound/`: fifteen short songs, one for each part of the road, played live by the page so they can follow the scroll. Nothing is loaded until someone turns the sound on.
  - `songs.js` holds the songs as text, bar by bar. `score.js` says which chapter plays which song, who plays in it, and which noise the picture makes at which moment of the chapter's clock.
  - `conductor.js` keeps one beat for the whole page and mixes one song into the next. `band.js` is the players and the mixing desk. `sound.js` joins them to the scroll.
  - Every instrument and noise is made from scratch by `python3 home/tools/bake-sounds.py` (needs numpy and ffmpeg), which writes `public/home/sound/band.m4a` and `voyage/sound/takes.js` together.
  - `ORBIT_PORT=4173 node home/tools/look.mjs run home/tools/listen.js` plays the whole road into a sound file in about half a minute.
- `voyage/plain.js`: the same road without 3D.
- What loads when: the opening first, so it is on screen within a second. The rest waits until the opening flight is over, then builds nearest first, in small slices between pictures (`lib/breath.js`, `voyage/engine/compile.js`).
- `lib/`: the models that come from the apps, and small helpers.
- `content.js` is made from this repository's own `src/content`. `data.js` holds the short lines for the eight apps.

## Where the models come from

- Mitthu is the bird from his own app (`lib/mitthu/`). OrbitalSpace's planet, Astrolenz's instrument and signs, ContextBridge's devices, Habit Tracker's exercise man and VideoNote's bars started from those apps' own code too (`lib/apps/`).
- The spacesuit and the robot are NASA's, from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), which are free to use. The suit is the Extravehicular Mobility Unit, the robot is Robonaut 2. The paint, the wear, the poses and everything inside the robots are ours. No NASA mark is shown, and NASA has nothing to do with this page. `tools/bake/` made the small files in `models/`.
- The maps of the Earth: `home/public/home/img/earth/SOURCES.md`.
- `models/man.js` is packed by `tools/bake-man.mjs` from Habit Tracker's own figure, which that app builds in code.
- `public/home/credits.txt` says all this to visitors. Keep it in step.

## Looking at it from the command line

Start `serve.mjs`, open `/?bench` in Chrome, then use `tools/look.mjs`. Its first lines list the orders. The bench can take pictures at any size and any place, time each picture, and ride: `lab.ride` scrolls like a visitor and takes pictures on the way. Use the ride. A fault that turned the whole screen white was only there while scrolling, and no still picture showed it.

## Around it

- The home before this one lives on at `/classic/`, from `src/site/`. The automation lab and the project windows still open there.
- The race has its own build: `/race/`, `src/race/`, `src/journey/`.
- `src/content` stays the one place the words come from.

## Rules

- One vertical scroll drives one camera through one world. No cuts, no wipes. The way from one place to the next is a scene of its own.
- No animation twice. Only some things come apart, each in its own way.
- Something always moves, gently, when nobody scrolls.
- Fewer words on the road than feels safe. The pages hold the rest.
- With motion turned off: still screens, same words, same buttons.
- The photo as it is. No 3D, particle or cut up version of a face.
- Plain English. Every number comes from `src/content` or from the app itself.
- Free to use material only, and a line in the credits about where it came from.
- On phones one thing at a time, words of 16 px or more, buttons of 44 px or more.

## Good to know

- Use the browser's own scroll. The picture follows it with a little weight.
- One camera track with one smooth curve through every key is what makes many places feel like one.
- Let the background move and hold the big thing still. The other way round makes people dizzy.
- Draw every chapter once, out of sight, before it is needed. Otherwise the first look at it stutters.
- Fewer pixels when a device falls behind (`lib/pace.js`). The words stay sharp, because they are real text.
- Only the film in view plays.
- Measure in a tab that is really in front. A tab in the background ran about five times slower.
- Compile a material for the target it will be drawn into. Otherwise it compiles again at its first real picture, which froze the page for up to two seconds.
- Phones differ in height as much as in width. On a short one the picture steps back (`ROOMY` in `voyage/engine/world.js`), so the words keep their place.
