// Lure and technique knowledge base.
// Temperatures are WATER temperatures in °F (the engine converts from °C).
// light: L = best in low light, B = fine in bright light, A = any
// wind:  W = better with wind,  C = better when calm,   A = any
// clar:  letters of the water clarities it suits: c = clear, s = stained, m = muddy
// speed: f = fast / reaction, m = medium, s = slow / finesse
// extra: { n: true } good at night, { se: 'spr' | 'fall' } seasonal, { col: 'live' } live/natural bait

const L = (kind, name, t0, t1, lw, clar, speed, depth, how, extra = {}) => ({
  kind, name, t: [t0, t1], light: lw[0], wind: lw[1], clar, speed, depth, how, ...extra,
});

export const SPECIES = {
  lmb: {
    name: 'Largemouth bass', opt: [65, 80],
    lures: [
      L('top', 'Walking topwater', 62, 88, 'LC', 'cs', 'm', '0–2 ft', 'Walk-the-dog over points and grass tops. Pause after a miss, then twitch again.'),
      L('frog', 'Hollow-body frog', 65, 92, 'AA', 'csm', 's', 'On top of pads and mats', 'Skip it onto vegetation, crawl it across, and wait a beat after the blow-up before setting the hook.'),
      L('spin', 'Spinnerbait', 50, 80, 'LW', 'sm', 'm', '2–8 ft', 'Slow-roll along wind-blown banks and weed edges, bumping stumps and rocks.'),
      L('crank', 'Squarebill crankbait', 52, 82, 'AW', 'sm', 'f', '2–5 ft', 'Bang it off rock, wood and dock posts; the deflection triggers strikes.'),
      L('crank', 'Lipless crankbait', 45, 70, 'AW', 'csm', 'f', '3–8 ft over grass', 'Rip it free when it ticks submerged grass and let it flutter on the fall.', { se: 'spr' }),
      L('jerk', 'Suspending jerkbait', 40, 58, 'BA', 'c', 's', '4–10 ft', 'Twitch-twitch-pause. The colder the water, the longer the pause — up to 10 seconds.'),
      L('worm', 'Texas-rigged soft plastic', 58, 92, 'BC', 'csm', 's', 'Shallow cover to 15 ft', 'Pitch to docks, laydowns and weed holes; lift and drag slowly along the bottom.'),
      L('worm', 'Wacky-rigged stick worm', 58, 80, 'BC', 'cs', 's', '1–8 ft', 'Skip under docks and let it shimmy down on slack line; most bites come on the fall.'),
      L('jig', 'Football jig', 42, 90, 'BA', 'cs', 's', '10–25 ft', 'Drag it across offshore points, humps and ledges to kick up bottom.'),
      L('crank', 'Deep-diving crankbait', 70, 90, 'BA', 'cs', 'm', '10–20 ft', 'Crash it into offshore ledges and humps; keep it ticking bottom.'),
      L('spoon', 'Blade bait', 33, 50, 'AA', 'cs', 's', '15–30 ft', 'Lift-and-drop vertically over deep schools with short hops.'),
      L('worm', 'Ned rig', 38, 88, 'BC', 'c', 's', '4–15 ft', 'Drag and dead-stick on rocky flats; the finesse choice when fish are picky.'),
    ],
    ice: [
      L('spoon', 'Jigging spoon', 32, 40, 'AA', 'csm', 's', 'Just off bottom', 'Small lifts with long pauses near deep weed edges.'),
      L('bobber', 'Live minnow on a tip-up', 32, 40, 'AA', 'csm', 's', '2–3 ft off bottom', 'Set a shiner 2–3 ft off bottom near drop-offs.', { col: 'live' }),
    ],
    depth: [[45, 'Deep: 15–30 ft on steep breaks'], [55, 'Staging: 5–15 ft near spawning flats'], [68, 'Shallow: 1–6 ft on spawning flats and cover'], [78, 'Shallow cover at low light, 8–20 ft midday'], [99, 'Deep weed edges and shade, 10–25 ft; shallow at dawn and dusk']],
    fall: 'Following baitfish into bays and onto flats, 2–10 ft',
  },
  smb: {
    name: 'Smallmouth bass', opt: [60, 72],
    lures: [
      L('tube', 'Tube jig', 40, 80, 'BA', 'c', 's', '8–20 ft', 'Hop and drag over rock and gravel; smallies crush it on the fall.'),
      L('worm', 'Ned rig', 38, 82, 'BC', 'cs', 's', '6–20 ft', 'Drag slowly over rock flats and points.'),
      L('worm', 'Drop shot', 45, 85, 'BA', 'c', 's', '15–35 ft', 'Hold the weight on bottom and shake the bait in place over fish on your sonar.'),
      L('jerk', 'Suspending jerkbait', 38, 60, 'BA', 'c', 's', '5–12 ft', 'Twitch-pause over rocky points; cold water needs long pauses.'),
      L('top', 'Walking topwater', 62, 82, 'LC', 'c', 'm', '0–2 ft', 'Walk it briskly over shallow flats and rock piles at low light.'),
      L('swim', 'Paddle-tail swimbait', 50, 80, 'AW', 'cs', 'm', '5–15 ft', 'Slow, steady retrieve just above rock and weed tops.'),
      L('jig', 'Hair jig', 35, 50, 'AC', 'c', 's', '15–30 ft', 'Swim it slowly or let it glide down near deep rock; deadly in cold water.'),
      L('spoon', 'Blade bait', 33, 48, 'AA', 'cs', 's', '20–40 ft', 'Short vertical lifts over deep wintering spots.'),
      L('spin', 'Spinnerbait', 55, 75, 'AW', 's', 'm', '3–10 ft', 'Burn it over rock on windy days.'),
    ],
    ice: [
      L('spoon', 'Jigging spoon', 32, 40, 'AA', 'cs', 's', 'Near bottom on deep rock', 'Short lifts and long pauses over deep wintering rock.'),
    ],
    depth: [[48, 'Deep: 20–40 ft wintering holes'], [58, 'Pre-spawn: 8–20 ft off rocky points'], [68, 'Spawning: 3–10 ft on gravel and rock flats'], [78, 'Rock humps and points, 10–25 ft'], [99, 'Deep rock and current, 15–30 ft']],
    fall: 'Schooling on deep rock and chasing baitfish, 15–30 ft',
  },
  wal: {
    name: 'Walleye', opt: [55, 70], shy: true, night: true, chop: true,
    lures: [
      L('jig', 'Jig and minnow', 33, 65, 'AA', 'csm', 's', '10–30 ft', 'Hop a 1/4–3/8 oz jig tipped with a minnow along breaks; keep bottom contact.'),
      L('rig', 'Live-bait rig or spinner harness', 50, 80, 'AA', 'csm', 's', '12–30 ft', 'Drag a slip-sinker rig or a crawler harness slowly along weed and rock edges.', { col: 'live' }),
      L('crank', 'Trolled shad crankbait', 50, 80, 'LW', 'csm', 'm', '8–25 ft', 'Troll at 1.8–2.5 mph (3–4 km/h) along breaklines and over flats.', { n: true }),
      L('bobber', 'Leech under a slip float', 55, 80, 'LC', 'cs', 's', 'Just above weeds or rock', 'Set the stop so the leech hangs 1 ft off bottom on rock humps at dusk.', { n: true, col: 'live' }),
      L('jerk', 'Floating minnow bait at night', 40, 60, 'LC', 'cs', 's', '2–8 ft after dark', 'Cast or slow-troll over shallow rock and sand after dark.', { n: true }),
      L('spoon', 'Jigging rap or blade', 33, 48, 'AA', 'cs', 's', '20–40 ft', 'Snap-jig and let it swim back to rest over deep basins.'),
      L('swim', 'Paddle-tail on a jighead', 45, 75, 'AW', 'sm', 'm', '6–20 ft', 'Cast to wind-blown points; slow swim with occasional bottom taps.'),
    ],
    ice: [
      L('spoon', 'Jigging spoon with a minnow head', 32, 40, 'AA', 'csm', 's', '1 ft off bottom', 'Pound bottom, lift, then hold still; most bites come on the pause.'),
      L('bobber', 'Dead-stick minnow', 32, 40, 'AA', 'csm', 's', '1 ft off bottom', 'Hook a lively minnow under a sensitive float or on a tip-up next to your jigging hole.', { col: 'live' }),
    ],
    depth: [[45, 'Deep basins and steep breaks, 20–40 ft'], [55, 'Spawning shorelines and rivers, 3–12 ft at night'], [68, 'Weed edges and points, 8–20 ft; shallower when windy or dark'], [99, 'Mid-lake humps and deep edges, 18–35 ft; shallow at night']],
    fall: 'Rock reefs and deep edges, moving shallow at night, 10–30 ft',
  },
  pik: {
    name: 'Northern pike', opt: [55, 70],
    lures: [
      L('inline', 'Large inline spinner', 50, 78, 'AA', 'csm', 'm', '2–10 ft', 'Steady retrieve over weed tops and along edges. Use a wire leader.'),
      L('spoon', 'Classic casting spoon', 40, 75, 'AA', 'csm', 'm', '3–15 ft', 'Cast and wobble it back with occasional pauses along weed lines.'),
      L('jerk', 'Large jerkbait', 40, 62, 'AA', 'c', 's', '3–10 ft', 'Hard twitches with long pauses; pike often hit on the pause.'),
      L('spin', 'Spinnerbait', 50, 78, 'LW', 'sm', 'm', '2–8 ft', 'Run it along weed edges and through sparse cover.'),
      L('swim', 'Large swimbait', 45, 75, 'AA', 'cs', 'm', '5–15 ft', 'Slow, steady retrieve along deep weed edges.'),
      L('top', 'Topwater prop bait', 62, 80, 'LC', 'cs', 'f', '0–1 ft', 'Buzz it over shallow weeds at dawn and dusk.'),
      L('rig', 'Dead bait on a quick-strike rig', 33, 50, 'AA', 'csm', 's', 'On bottom, 5–20 ft', 'Soak a smelt or cisco on bottom near the first weed edge.', { col: 'live' }),
    ],
    ice: [
      L('bobber', 'Tip-up with a large minnow or dead bait', 32, 40, 'AA', 'csm', 's', '2–4 ft off bottom', 'Set tip-ups along weed edges in 6–15 ft.', { col: 'live' }),
      L('spoon', 'Jigging spoon', 32, 40, 'AA', 'csm', 's', 'Near weed edges', 'Aggressive lifts to call fish in, then pause.'),
    ],
    depth: [[45, 'Shallow bays warming first, 3–10 ft'], [58, 'Back bays and weedy flats, 2–8 ft'], [70, 'Weed edges, 6–15 ft'], [99, 'Deeper weed lines and cool water, 12–25 ft']],
    fall: 'Weed edges near baitfish, 6–20 ft',
  },
  mus: {
    name: 'Muskellunge', opt: [62, 75],
    lures: [
      L('inline', 'Large bucktail spinner', 58, 80, 'AA', 'cs', 'f', '1–6 ft over weeds', 'Burn it over weed tops and always figure-eight at the boat.'),
      L('top', 'Big topwater', 64, 82, 'LC', 'cs', 'm', 'Surface', 'Slow, loud retrieves at dawn, dusk and on calm overcast days.'),
      L('jerk', 'Glide bait', 45, 75, 'AA', 'c', 's', '2–10 ft', 'Walk it side to side with rhythmic pulls; follows turn into strikes on the pause.'),
      L('swim', 'Large soft swimbait', 45, 75, 'AA', 'cs', 'm', '5–20 ft', 'Count down and slow-roll along deep weed edges and rock.'),
      L('rig', 'Large sucker on a quick-set rig', 33, 52, 'AA', 'csm', 's', '10–25 ft', 'Late fall: soak a large sucker under a float or on a quick-set rig.', { col: 'live', se: 'fall' }),
    ],
    ice: [],
    depth: [[50, 'Deep edges near baitfish'], [62, 'Shallow bays warming first'], [75, 'Weed beds and rock reefs, 2–12 ft'], [99, 'Deep weed edges and open water']],
    fall: 'Deep edges and rock near cisco and suckers, 10–25 ft',
  },
  cra: {
    name: 'Crappie', opt: [60, 75], shy: true,
    lures: [
      L('bobber', 'Minnow under a slip float', 45, 85, 'AA', 'csm', 's', 'Set just above the fish', 'Fish a small minnow over brush piles and docks; adjust depth until you get bit.', { col: 'live' }),
      L('jig', 'Tube or curly-tail jig (1/32–1/16 oz)', 50, 85, 'AA', 'cs', 's', '3–15 ft', 'Cast past cover, count it down, and swim it slowly; vary the count to find the depth.'),
      L('jig', 'Small jig under a float', 56, 70, 'AC', 'cs', 's', '1–4 ft', 'Twitch a small jig under a float along spawning reeds and shallow brush.', { se: 'spr' }),
      L('spoon', 'Small blade or spoon', 33, 50, 'AA', 'c', 's', '15–30 ft', 'Small lifts over deep schools you see on sonar.'),
      L('crank', 'Small trolled crankbait', 60, 85, 'AA', 'cs', 'm', '6–15 ft', 'Long-line troll at 1–1.5 mph (1.5–2.5 km/h) over open-water schools.'),
    ],
    ice: [
      L('jig', 'Small tungsten jig with plastic', 32, 40, 'AA', 'cs', 's', 'At the depth of the school', 'Watch your sonar and keep the jig just above the fish; crappie feed upward.'),
      L('bobber', 'Minnow on a dead-stick', 32, 40, 'AA', 'csm', 's', 'Just above the school', 'A small minnow under a spring bobber; let it sit.', { col: 'live' }),
    ],
    depth: [[50, 'Deep basins and channels, 15–30 ft'], [58, 'Staging on brush, 6–12 ft'], [68, 'Spawning in 1–5 ft near reeds and wood'], [99, 'Suspended over brush and docks, 8–20 ft']],
    fall: 'Schooling over deep brush and basins, 12–25 ft',
  },
  blu: {
    name: 'Sunfish (bluegill, pumpkinseed)', opt: [68, 82],
    lures: [
      L('bobber', 'Worm under a bobber', 55, 90, 'AA', 'csm', 's', '2–6 ft', 'Small hook, a piece of nightcrawler, bobber set so the bait hangs just above the weeds.', { col: 'live' }),
      L('jig', 'Micro jig with tiny plastic', 50, 85, 'BA', 'cs', 's', '3–10 ft', 'Slowly swim or hang a 1/64 oz jig near weeds and docks.'),
      L('inline', 'Small inline spinner', 60, 85, 'AA', 'cs', 'm', '2–6 ft', 'Slow, steady retrieve along weed edges.'),
      L('fly', 'Popping bug', 66, 88, 'LC', 'c', 's', 'Surface', 'Cast near beds and shade, let the rings fade, then pop gently.'),
      L('rig', 'Waxworm on a small jig', 33, 55, 'AA', 'cs', 's', 'Near bottom', 'Fish slowly near deep weeds.', { col: 'live' }),
    ],
    ice: [
      L('jig', 'Tiny tungsten jig with a waxworm', 32, 40, 'AA', 'csm', 's', 'Near weed tops', 'Tiny quivers, then dead still; watch for the bobber to rise.', { col: 'live' }),
    ],
    depth: [[55, 'Deeper weeds, 8–15 ft'], [68, 'Warming shallows, 3–8 ft'], [80, 'Spawning beds, 1–4 ft'], [99, 'Weed edges and shade, 6–15 ft']],
  },
  per: {
    name: 'Yellow perch', opt: [62, 74],
    lures: [
      L('jig', 'Small jig with a minnow head', 38, 80, 'AA', 'csm', 's', 'On bottom', 'Hop it on soft bottom near weed edges. Perch school, so stay put after a bite.'),
      L('worm', 'Drop shot with a small plastic', 45, 80, 'BA', 'cs', 's', '8–25 ft', 'Shake in place on sand-to-mud transitions.'),
      L('rig', 'Worm on a bottom rig', 45, 85, 'AA', 'sm', 's', 'On bottom', 'A piece of nightcrawler on a two-hook rig with a small sinker.', { col: 'live' }),
      L('spoon', 'Small jigging spoon', 33, 55, 'AA', 'cs', 's', '15–30 ft', 'Pound bottom to stir up mud, then hold still.'),
    ],
    ice: [
      L('spoon', 'Small jigging spoon with a minnow head', 32, 40, 'AA', 'csm', 's', 'Tapping bottom', 'Pound bottom to stir mud, lift a few inches and hold.'),
      L('jig', 'Small jig with a waxworm', 32, 40, 'AA', 'cs', 's', 'Just off bottom', 'Tiny jiggles just off bottom on mud flats.', { col: 'live' }),
    ],
    depth: [[50, 'Deep mud flats, 20–35 ft'], [60, 'Shallow weeds and bays, 5–12 ft'], [99, 'Weed edges and sand-to-mud transitions, 10–25 ft']],
  },
  cat: {
    name: 'Channel catfish', opt: [70, 85], night: true,
    lures: [
      L('rig', 'Cut bait on a bottom rig', 50, 92, 'AA', 'csm', 's', 'On bottom, channels and holes', 'Fresh cut bait on a circle hook; let the fish load the rod before you reel.', { col: 'live', n: true }),
      L('rig', 'Nightcrawlers on bottom', 55, 90, 'AA', 'csm', 's', 'On bottom', 'A gob of crawlers on a slip-sinker rig near inflows and flats.', { col: 'live', n: true }),
      L('rig', 'Chicken liver or prepared bait', 60, 92, 'AA', 'sm', 's', 'On bottom', 'Fish near creek mouths after rain; dip baits work best in warm water.', { col: 'live', n: true }),
      L('bobber', 'Bait under a slip float', 65, 92, 'AA', 'sm', 's', 'Over brush, 4–10 ft', 'Drift cut bait or crawlers over shallow flats at night.', { col: 'live', n: true }),
      L('rig', 'Fresh cut bait in the deepest holes', 33, 55, 'AA', 'csm', 's', 'Deepest water available', 'Cold catfish hardly move: put a fresh, oily cut bait right on bottom in the deepest holes and wait.', { col: 'live' }),
    ],
    ice: [
      L('rig', 'Cut bait on bottom', 32, 40, 'AA', 'csm', 's', 'Deepest holes', 'Cold catfish barely move; put a smelly bait right on bottom in the deepest water.', { col: 'live' }),
    ],
    depth: [[55, 'Deepest holes, slow and bottom-hugging'], [70, 'Warming flats and creek mouths'], [99, 'Shallow flats at night, channel edges by day']],
  },
  lkt: {
    name: 'Lake trout', opt: [46, 55], shy: true,
    lures: [
      L('spoon', 'Casting or trolling spoon', 38, 55, 'AA', 'cs', 'm', '5–20 ft after ice-out', 'Right after ice-out lakers roam shallow; cast or flat-line troll spoons along shorelines.'),
      L('tube', 'White tube jig, vertical', 33, 52, 'AA', 'c', 's', 'Near bottom', 'Drop to bottom, rip it up, and let it spiral back down.'),
      L('spoon', 'Deep-trolled spoon', 56, 80, 'AA', 'cs', 'm', '40–90 ft', 'Summer lakers sit below the thermocline; use a downrigger, lead core or heavy weights.'),
      L('swim', 'White swimbait on a heavy jighead', 40, 65, 'AA', 'c', 'm', '20–60 ft', 'Jig it vertically over fish on your sonar and reel up fast when they follow.'),
    ],
    ice: [
      L('tube', 'White tube jig', 32, 40, 'AA', 'c', 's', 'Bottom to mid-water', 'Pound bottom, then reel up quickly; lakers chase it up.'),
      L('spoon', 'Heavy jigging spoon', 32, 40, 'AA', 'cs', 'm', 'Bottom to mid-water', 'Big lifts and flutters to call fish in from a distance.'),
    ],
    depth: [[50, 'Shallow after ice-out, 5–20 ft'], [56, 'Moving deeper, 20–40 ft'], [99, 'Deep, cold water 50–100 ft below the thermocline']],
    fall: 'Moving onto shallow rocky shoals to spawn',
  },
  brk: {
    name: 'Brook trout', opt: [50, 62], shy: true,
    lures: [
      L('inline', 'Small inline spinner', 40, 65, 'AA', 'cs', 'm', '2–8 ft', 'Cast upstream or along shorelines and retrieve just fast enough to spin the blade.'),
      L('spoon', 'Small spoon', 38, 65, 'AA', 'cs', 'm', '3–12 ft', 'Cast and flutter it back past logs and cold inflows.'),
      L('bobber', 'Worm under a small float', 40, 68, 'AA', 'sm', 's', '2–6 ft', 'Drift a worm along drop-offs and into springs.', { col: 'live' }),
      L('fly', 'Streamer or wet fly', 42, 65, 'LA', 'c', 'm', '1–6 ft', 'Strip it in short pulls along shorelines at dawn and dusk.'),
      L('bobber', 'Worm near cold springs or deep water', 64, 85, 'AA', 'csm', 's', 'Springs and inflows, or 15–30 ft', 'In summer heat brook trout crowd into cold springs and deep water; fish a worm there early and late in the day.', { col: 'live' }),
    ],
    ice: [
      L('spoon', 'Small spoon with a waxworm', 32, 40, 'AA', 'cs', 's', 'Just under the ice to 10 ft', 'Brookies cruise shallow under the ice; fish high in the water.', { col: 'live' }),
    ],
    depth: [[45, 'Shallow and cruising, 2–8 ft'], [62, 'Shorelines, inflows and springs'], [99, 'Cold springs and deeper water, 15–30 ft']],
  },
  tro: {
    name: 'Rainbow and brown trout', opt: [50, 62], shy: true,
    lures: [
      L('inline', 'Inline spinner', 40, 65, 'AA', 'cs', 'm', '2–10 ft', 'Cast and retrieve just fast enough to spin the blade.'),
      L('spoon', 'Casting spoon', 38, 65, 'AA', 'cs', 'm', '5–20 ft', 'Cast, let it sink, and wobble it back; or troll near the thermocline in summer.'),
      L('bobber', 'Floating dough bait off bottom', 38, 68, 'AA', 'csm', 's', '18 in off bottom', 'Float dough bait on a sliding-sinker rig near inflows.', { col: 'live' }),
      L('jerk', 'Small minnow stickbait', 40, 60, 'LA', 'c', 'm', '3–8 ft', 'Twitch slowly along shorelines at low light.'),
      L('crank', 'Trolled spoon or crank at the thermocline', 66, 85, 'AA', 'cs', 'm', '20–40 ft', 'In summer trout go deep: troll with weights or a downrigger at the thermocline.'),
    ],
    ice: [
      L('spoon', 'Small spoon', 32, 40, 'AA', 'cs', 's', 'Just under the ice to 10 ft', 'Trout cruise high under the ice; jig a small spoon near the surface.'),
      L('bobber', 'Waxworm or dough bait under the ice', 32, 40, 'AA', 'csm', 's', '2–6 ft under the ice', 'Set it high in the water column and wait.', { col: 'live' }),
    ],
    depth: [[45, 'Cruising shallows near inflows, 3–10 ft'], [60, 'Shorelines and points, 5–15 ft'], [68, 'Moving deeper, 15–25 ft'], [99, 'Thermocline, 20–40 ft']],
  },
};
