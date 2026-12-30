# Next: build on the demo, far more detailed

The demo in `demo/` was liked for how the apps scroll and for its transitions. This is what to build on top of it. Where a line is in quotes, it is Kshitij's own bar and it wins over anything else here.

## The bar, in his words

Spelling tidied, nothing else changed.

- "every split animation should be extremely detailed", "every split animation should be 3D"
- "the robots split animation should have a lot of parts and clock works inside it not just a few boxes put together"
- "the landing page/hero section should be interactive and the models should be 3D with the highest quality of definition and absolute detail in transitions, it should have a lot of pieces well coordinated to transition"
- "the blackhole should be extremely detailed"
- "the phone should appear not on the screen over the text but the text should resize to one side if the phone appears with the demo"
- "the user should be able to dive deep into whichever section they want to and a transition should be set for that as well like getting sucked into the blackhole and coming back"
- "some transition could be of the page collapsing as sand or exploding and rotating"
- "include creative motions and interesting transitions for anytime a user scrolls into a different view or clicks to go to a different page, everything should have something appropriate and classy"
- "don't use only split animations, make it different and keep it where it is most impactful, use different designs and styles to make the scroll feel immersive"
- "everything is opening vertically in split animations, we can instead add rotation on splitting and make every transition slightly newer than the previous so that it does not seem repetitive"
- "if a user clicks on getting a quote only then they should be sent to the quotation page, it should not be a part of the landing page"
- "we should be able to access the race through my career page"
- "the last wheel is covering the blackhole so make it better so the background is not hidden"
- "Astrolenz 3D, OrbitalSpace 3D can be really improved, OrbitalSpace can be an explosion on scroll, Hapnin is good but can really be improved too"
- "optimise it for mobile"

## Weakest first

Found by going through the demo screen by screen and counting what is in each model. Work from the top.

| | What is weak now | What better looks like |
|---|---|---|
| 1 | **Robot.** 358 pieces, but only four gears and one board show. Chest and head are smooth boxes that slide apart in a flat line. The parts are empty behind the panels. | A watchmaker's robot. See "Robot" below. |
| 2 | **Five of the eight apps are the same object.** Hapnin, Astrolenz, VideoNote, Mitthu and Two Cents Daily are all round discs that lift into a tower with a circuit board at the bottom. | Eight silhouettes and eight ways of opening. See the table of apps. |
| 3 | **OrbitalSpace.** The planet opens into thick orange peels. It reads as fruit, not a planet. The clouds are grey scribbles, the core is a red ball, and the map is 2K and goes soft. | An explosion on scroll, with real layers. |
| 4 | **Astrolenz.** Flat gold with no light in it, a chart printed on a card, two flat cartoon hands, plain balls for planets. | A real astrolabe and orrery, engraved, with working gears. |
| 5 | **Last screen.** The wheel stands in front of the hole and covers its whole centre. | Hole whole and clear. See "Ending". |
| 6 | **Hero.** The eight films bend with the light, so their words are unreadable, and they look pixelated. The disc is a smooth smear. It only answers a drag. | See "Hero". |
| 7 | **Phone on top of the words.** It covers half the app's name and part of the machine. | Name, text and machine move aside first, then the phone has its own place. |
| 8 | **Same wipe seven times.** Every app hands over to the next with the same slanted corner. The menu words also vanish against the light color while it passes. | Seven different moves. Menu words always readable. |
| 9 | **Career road.** 7,000 triangles and 70 pieces, against 120,000 to 320,000 in the machines. Bare road, bare poles, empty green. | A circuit with kerbs, grandstands, lights, tyre marks and a pit lane. Way into the race. |
| 10 | **Details end in a side drawer.** Every deep page is the same sheet of text sliding over. | Real pages with their own way in and out. |
| 11 | **Flat light everywhere.** One soft light, no real reflections, no contact shadows, edges too clean. | A lit studio per app: environment map, soft shadows, worn edges. |
| 12 | **Labels on phones.** 12.5 px, two narrow columns, up to three at once. | One label at a time, 15 px or more, that changes as each part comes out. |
| 13 | **Quiet middle.** The LinkedIn list and the seven steps are the plainest screens after the loudest ones. | Keep LinkedIn small and calm but give it one good move. The seven steps go to the quote page. |

## Pages

The landing page is the trailer. Everything deep has its own address, so it can be shared and found by search.

- `/` the landing page: orbit, apps, all projects, robots, case studies, what I do, career, awards, LinkedIn, contact.
- `/<app>` for each of the eight apps: its machine to turn by hand, its film, what it does, how it is built, its Instagram button and a way to write.
- `/work`, `/automations`, `/career`, `/case-studies` (exists): the deep version of each section. `/automations` runs all five workflows. `/career` has every role, result, award and certificate, and a clear button into the race.
- `/quote` the three levels, the parts, the receipt, then the seven steps with two rounds of changes. Reached only by pressing "Get a quote". It is not in the scroll.
- `/race` stays as it is. Reached from the menu, from `/career`, from the career section and from the last screen.

Nothing on today's site gets lost. The demo's `content.js` was made from `src/content`; check the finished pages against `src/content` item by item.

## Hero

- **Black hole:** keep the bending of light and take it much further. Disc in several layers with gas that tears, clumps and turns at different speeds near and far; hot white inside to deep amber outside; brighter on the side that comes toward you; thin photon ring with its fainter second image; dust lanes, sparks falling in, a star field that really bends round it. Sharp at 2x on a laptop.
- **Eight apps:** eight small 3D machines in orbit, not flat films. Each has its own light and a clean readable name. The one in front turns to face you, opens a crack and shows it can be pressed.
- **It answers:** drag spins the orbit with weight. The cursor bends the gas and pushes dust. Holding a press pulls everything inward. An app thrown at the hole stretches and falls in, and that is how you enter it.
- **On scroll:** the machines break into many small pieces that stream past in groups and build the first app.

## Robot

- 400 or more parts you can really see, in groups that open one inside the other: shell panels with seams and screws, then ribs and frame, then the works.
- Inside the chest: a clock movement that runs. Mainspring, barrel, going train, escapement and balance wheel that beats with the music, jewels, bridges with engraved lines.
- Inside the head: camera iris that opens, lenses, a small gyroscope, ribbon cables. Eyes still follow the cursor.
- Arms: pistons, ball joints, tendons and finger joints that move while it is open.
- It does not open in a straight line. Shoulders unlatch and turn, the chest opens like a watch case, the head lifts and rotates, then the movement swings out toward you.
- The gears drive the workflow: a turn of the train moves the token to the next step.
- Each of the five robots gets its own trade: tools, antenna, wear and color that fit its workflow.

## Eight apps, eight ways to open

| App | Now | Build |
|---|---|---|
| OrbitalSpace | orange peel | **Explosion.** Cracks of light run along the plates, then the crust bursts into hundreds of pieces that spin outward and hang in orbit. Under them mantle, core, city lights, weather and satellites as real layers. Scroll back and it heals. 8K day, night, cloud and height maps on a laptop, 2K on a phone. |
| Hapnin | disc tower | **City unfolds.** Streets fold out like a paper map, blocks rise turning, windows light up, trains run, pins drop with the beat. Then it zooms into one street and one venue. |
| Astrolenz | disc tower | **Orrery.** Engraved brass rings swing out on three axes like a gyroscope. Planets with real surfaces. The birth chart is cut in glass and lit from below. The two hands become relief carvings with the palm lines glowing. |
| ContextBridge | bridge lifts up | **Bridge builds itself.** Cables spin out from both sides, deck pieces fly in and lock, and a message crosses it from one AI to the other. |
| Habit Tracker | keyboard layers | **Keys turn.** The board bends into a wave, each key pops and rolls to show a day, and the year folds into a calendar. |
| VideoNote | lens tower | **Film pulls through.** The lens unscrews in a spiral, film reels out of it, and the frames fold into notes and cards. |
| Mitthu | disc tower | **Voice.** Sound rings push out from a speaker, carry Hindi letters as solid shapes, and the letters settle into words. Look at the app itself for how Mitthu is drawn, and bring him in. |
| Two Cents Daily | coin tower | **Coin spins open.** The coin spins up, flips, and splits like a locket into a tiny paper theatre where the day's question plays. |

Each app keeps its own room, color and layout. Not every one needs a split: at least three of the eight should use another idea, as above.

## The phone

When the film starts, the app's name and text shrink and slide to one side, and the machine closes and moves back. Then the phone comes in and has the other side to itself. Nothing lies under it. On a phone screen the film takes the top and the words sit below.

## Moving between things

No move is used twice, and each is a little newer than the one before. Pick what fits the two places it joins:

- the page turns to sand, runs through the ring and forms the next page
- the page bursts, the pieces rotate and settle as the next one
- sucked into the black hole, stretched thin, out on the other side
- a camera flies through a gear, a window or a letter into the next room
- ink in water, folding paper, breaking glass, a lens change, a shutter, a map unfolding, a record spinning up
- keep the ones that worked: iris, coin to line, dots exploding, liquid, torn receipt, burning paper

**Diving in:** pressing a section or an app pulls the screen into the black hole and lets you out on its page. Closing it plays the same thing backward and puts you at the exact spot you left. A small, quick version for small things. The browser's back button works, and a shared link opens the page directly.

Any of these can be cut short by scrolling or pressing. None takes longer than about 1.2 seconds when pressed.

## Ending

The hole is whole and in the middle. The wheel no longer stands in front of it: it lies low and to the side, tilted as on a desk, lit by the disc, or its rim is drawn round the hole with the middle open so the hole is what you see through it. Pressing "Take the wheel" brings it to your hands and drives into `/race`.

## How to get the detail

- Real models as `.glb` with bevelled edges, brushed metal, enamel, glass, scratches and engraving, each part its own named node so it can move alone. Make them in code or in Blender if it is on the laptop.
- Free to use only: NASA maps, Poly Haven, or made here. Keep a list of where each came from. No brand marks.
- Physical materials, an environment map per room, soft shadows, a little bloom on lights only.
- Compress models and textures, load each app just before you reach it, and swap in lighter models when it is far or on a phone.
- Real time first. If a shot needs a long render, say so and stop there. Rented graphics cards cost money and wait for his yes and a limit.
- `framer-motion`, `gsap`, `lenis`, `three` and `@react-three/fiber` are already in the project. Ask before adding anything else.

## Phones

- Designed for a hand, not shrunk: one thing on screen at a time, words of 16 px or more, buttons of 44 px or more at the bottom.
- Swipe turns the orbit, a drag turns a machine, tilting may move the light.
- Lighter models, smaller maps, fewer particles. Aim for 60 frames a second on a recent phone and never under 30 on an older one. First screen readable within 2.5 seconds on 4G.
- Try it on a real phone on the same network before saying it works.

## What stays

- One vertical scroll. Only the orbit of apps turns sideways.
- One gold ring runs through the whole page. A new look and a new beat in every section, tempo gliding between them, sound only after a press.
- With motion turned off: still screens, same words, same buttons.
- One small photo of him, as it is. No 3D, particle or cut up version of his face.
- Little to read on the landing page.
- No disclaimers. Plain English. No em dashes.
- Prices stay 0 in this repository until he gives them.
- This repository is public. No private notes, phone number or client details, commit messages included.

## Order

1. Hero with the new black hole, OrbitalSpace exploding, and one dive in and out of its page. Show him.
2. Robot with its clockwork, and the phone moment. Show him.
3. The other seven apps and all the moves between sections.
4. The deep pages, `/quote`, the career road with its way into the race, the ending.
5. Phones, speed, and the check against `src/content`.

After each step he gets something he can open and scroll himself, and a short list of what was tested and what wasn't. Main and the live site stay as they are until he says yes.
