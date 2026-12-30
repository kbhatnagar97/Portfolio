# Orbit: a draft of the new home page

Not the live site. Nothing here is built or deployed.

- `demo/` is the draft to follow: the whole page, working. Serve the folder, open `index.html` and scroll to the end. Plain modules, no build step.
  - `path.js`: order, length and tempo of the sections. `rooms.js`: colors and layout for each app. Add an app to `data.js` and the road grows.
  - `show.js` draws everything on one canvas. `scenes/` holds the sections, `turns.js` the eleven moves between them.
  - `lib/apart.js`, `machines.js`, `callouts.js`: the split machines and their labels. `points.js`: particles. `sky.js`: the black hole.
  - `lib/motion.js`: the springs, taken from the `motion` package.
  - `app.js`: scroll, real buttons over the picture, the drawer. `sheets.js`: every page in the drawer.
  - `sound.js` and `ears.js`: the beats and the small sounds.
  - `content.js`: made from this repository's own `src/content` files. All 24 projects, five cases, five workflows, roles, awards, certificates and links are in it.
- `STORY.md`: the same story in a table.
- `NEXT.md`: what to improve and build. Start there.

## What stays from today's site
- The race, untouched: `/race/`, `src/race/`, `src/journey/`. The last section borrows the wheel model.
- Case study pages: `src/cases/`, `src/content/cases/`. Each app gets a page in the same manner at `/<app>`, with its Instagram button and a way to write.
- `src/content` stays the one place the words come from.

## What to build next
`NEXT.md` has the bar, the weakest parts in order, a target for every section and the order of work. Where it differs from `STORY.md`, it wins: the quote and the seven steps move to their own page.

## Found while drafting
- Use the browser's own scroll. The picture follows it with a little weight.
- Painting everything on one canvas is what lets a change of section bend 3D, film and words together. Real buttons lie on top, so keyboard and screen readers work.
- Draw the 3D at a lower size when a device slows down, and keep the words sharp.
- Pictures made of many dots are drawn once and kept.
- Only the film in view plays.
- With motion turned off: still screens, same words, same buttons.
