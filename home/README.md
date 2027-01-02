# Home: the page at kshitijbhatnagar.com

`vite.home.config.ts` builds this folder into the site, after the site and the race. `src/html/home.ts` writes its head, its structured data and the text that search engines and visitors without JavaScript read.

Work on it: `npm run dev:home`, then open http://localhost:5173. `node home/tools/serve.mjs` serves it at http://127.0.0.1:4173 with the bench described below, and `DIST=dist` in front of that serves the built site. Press Play music in the top bar to hear it.

- `?still` shows it without motion, as someone sees it who has motion turned off.
- `?plain` shows it without 3D. The same page comes up by itself on a device that cannot draw 3D.
- `#hapnin`, `#career/role-2` and so on open a page straight away.

## How it works

The whole page is one flight. One canvas, one camera, one long world. Scrolling moves the camera along a road, and the places on that road lie in every direction: ahead, above, below, to the side. The road is a table in `voyage/story.js`, and `STORY.md` tells it in words.

- `hello/`: the first thing that runs, a few kilobytes. The name stands in the dark middle of a sea of light from the first moment, and a ring of fire closes round it as the page arrives. The light runs in a worker, so it moves while the page is busy. Its grains are the same ones as in the flight's own sea (`lib/orbits.js`), seen from the place where the flight's camera begins (`hello/pose.js`), so the flight takes the picture over without a cut and the name flies up into the top bar.
- `fonts/`: the three typefaces, so no other company is asked for anything before the first words.
- `voyage/main.js` puts it together and paints one picture after the other. `travel.js` turns scroll into a place on the road: the opening, following, flying to a stop, leaping when it is far. `builder.js` builds the stops ahead of the visitor, and `readout.js` is the thin line of live numbers.
- Nobody flies into a stop that is not there yet: the picture slows down before it, and who has scrolled far past it leaps (`world.openTo`). A stop whose model does not arrive is asked for three times and then flown over. One whose model never answers holds the screen for ten seconds at most (`LONGEST_VEIL` in `travel.js`).
- `voyage/engine/`: what every chapter uses.
  - `world.js` holds the camera, the astronaut, the spark and the chapters. Its first lines say what a chapter has to give.
  - `worlds.js` makes the colored glass globes you fly into. `room.js` lights what stands inside, with its name in giant letters behind it.
  - `picture.js` is the lens: focus, blur, glow, grain. `grains.js` draws points of light through it.
  - `track.js` is the curve that carries the camera. Nothing on the road may jump.
  - `words.js` and `marks.js` are real text over the picture: the lines, the buttons, and readings that are worked out from what is on screen.
  - `screen.js` plays a film on one clean screen. There are no phones.
- `voyage/chapters/`: one file for each stop, with a folder of its parts beside it. To add a stop, write a chapter and add a line to `story.js`.
- `voyage/cast/`: who and what turns up in more than one place, such as the astronaut, the spark and the hole. `sea.js` is the sea of light: up to 409,600 grains, all moved by the graphics chip.
- `voyage/pages/`: the full page behind each stop. It opens beside the scene, and the scene moves over. `voyage/menu.js` leads everywhere.
- `voyage/sound/`: nine grooves between Afrobeats, afro house and amapiano with jazz chords, 104 to 116 beats a minute, shared by the eighteen stops and played live by the page so they follow the scroll. Nothing is loaded until someone turns the sound on.
  - `songs.js` holds the grooves as text, bar by bar, in three layers: a bed for reading (drums, bass and piano, about 3 dB calmer), and a groove and a lead that come in while someone scrolls. `score.js` says which chapter plays which groove, and which noise the picture makes at which moment of the chapter's clock.
  - `conductor.js` keeps one beat for the whole page, and a new stop lands its groove on the next bar. `band.js` is the players and the mixing desk. `sound.js` joins them to the scroll, and dulls everything while a page lies in front.
  - Every instrument and noise is made from scratch by `python3 home/tools/bake-sounds.py` (needs numpy and ffmpeg), which writes `public/home/sound/band.m4a` and `voyage/sound/takes.js` together.
  - `ORBIT_PORT=4173 node home/tools/look.mjs run home/tools/listen.js` plays the whole road into a sound file in about a minute, and says how many sounds played at once and how long the slowest picture took. `RIDE.legs` in it writes one visitor's way as [seconds, place, speed].
- `voyage/plain.js`: the same road without 3D.
- What loads when: the name in its sea of light first, then the opening. The rest waits until the opening flight is over, then builds nearest first, in small slices between pictures (`lib/breath.js`, `voyage/engine/compile.js`).
- `lib/`: the models that come from the apps, and small helpers.
- `content.js` is made from this repository's own `src/content`. `data.js` holds the short lines for the eight apps.
- `shop/`: the price list and its bag, described below.

## The shop

The quote page is a shop: a visitor chooses a start, adds parts, and sends the bag as a letter. Every price lives in `shop/catalogue.js`, and its first lines explain each field. Change a number there and every page follows. `shop/bag.js` is the logic alone (what needs what, totals, undo, the address of a bag, the letter) and `shop/find.js` is the search, with the words people type for each part. Both are tested by `node --test home/shop/`. `shop/shelves.js` writes the list as HTML, each part right under the part it needs, and `shop/shop.js` brings it to life, in two places: the page `#quote` inside the flight, and `/quote/` (`quote/index.html`), a light page of its own without 3D, which `src/html/quote.ts` fills at build time so the whole list can be read without JavaScript.

The pictures beside the prices are the first screens of real sites, 720 by 450, in `public/home/img/real/`. Each is named after its entry in `SEEN` in the catalogue. Take a new one when a site changes its first screen. Phone numbers and counts on a client's site are replaced and blurred before the picture is taken. Never invent one for a kind of site that has no example: it simply shows no picture.

## Where the models come from

- Mitthu is the bird from his own app (`lib/mitthu/`). OrbitalSpace's planet, Astrolenz's instrument and signs, ContextBridge's devices, Habit Tracker's exercise man and VideoNote's bars started from those apps' own code too (`lib/apps/`).
- The spacesuit and the robot are NASA's, from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), which are free to use. The suit is the Extravehicular Mobility Unit, the robot is Robonaut 2. The paint, the wear, the poses and everything inside the robots are ours. No NASA mark is shown, and NASA has nothing to do with this page. `tools/bake/` made `suit.pack` and `robot.pack`.
- The maps of the Earth: `home/public/home/img/earth/SOURCES.md`.
- `man.pack` is packed by `tools/bake-man.mjs` from Habit Tracker's own figure, which that app builds in code.
- The packed shapes live in `public/home/shapes/` as gzipped binary files, written by `tools/pack.mjs` and read by `lib/packed.js`. `models/stamps.js` holds a few letters per file that change with its content, so a cached old copy is never used.
- Mitthu is grown once by `node home/tools/bake-mitthu.mjs` (the growing code is in `tools/mitthu/`), which writes `mitthu.pack`. The page only reads and draws him.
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
- Fewer pixels when a device falls behind (`lib/pace.js`). The words stay sharp, because they are real text. A new size empties the canvas, so it is only ever set right before the next picture is painted.
- Only the film in view plays.
- Measure in a tab that is really in front. A tab in the background ran about five times slower.
- Compile a material for the target it will be drawn into. Otherwise it compiles again at its first real picture, which froze the page for up to two seconds.
- Phones differ in height as much as in width. On a short one the picture steps back (`ROOMY` in `voyage/engine/world.js`), so the words keep their place.
