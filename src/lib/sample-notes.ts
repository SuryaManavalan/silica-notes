/**
 * Sample notes for the dev sandbox (`/?dev=true`): a spread of topics for testing semantic sort and the map.
 * Ages are relative to the moment they are seeded, so the date groups (Today, Yesterday, …) all get used.
 */

const H = 3600e3;
const D = 24 * H;

/** [title, body, age in ms, pinned] */
export const SAMPLE_NOTES: [string, string, number, boolean][] = [
  // ── Cybernetic gnosticism
  ["The demiurge is a feedback loop",
`Gnostic cosmology mapped onto cybernetics: the demiurge isn't evil, it's a governor. A control system that mistakes its model of the world for the world itself.

Archons = subsystems optimizing proxies. Each one locally rational, globally imprisoning.

Gnosis then is not escape from the machine but seeing the loop from outside it. Second-order cybernetics as liberation theology: the observer who notices they are part of the system they observe.

Question: is an LLM an archon? It reflects the pleroma of human text back as a closed world.`, 2 * H, false],
  ["Notes on the pleroma and the network",
`Valentinian pleroma = fullness, the totality of emanations (aeons). Compare: the internet as a pleroma of every utterance, endlessly emanating.

Sophia's fall: a single aeon tries to know the unknowable Father alone, without her syzygy, and births a malformed creator. Read as: knowledge pursued without its complement produces a runaway system.

Wiener: "We have modified our environment so radically that we must now modify ourselves to exist in this new environment."

Spark trapped in matter -> signal trapped in noise.`, 3 * D, false],
  ["Cybernetic gnosticism reading list",
`- Norbert Wiener, The Human Use of Human Beings
- Philip K. Dick, VALIS and the Exegesis
- Erik Davis, TechGnosis
- Gregory Bateson, Steps to an Ecology of Mind
- Elaine Pagels, The Gnostic Gospels
- Stafford Beer, Brain of the Firm
- Hans Jonas, The Gnostic Religion`, 40 * D, false],

  // ── Psycho futurism
  ["Psycho-futurism manifesto draft",
`The future is not a place, it is a psychological weather system.

1. Every technology is first a hallucination someone refused to wake up from.
2. Anxiety is the mind's forecasting engine running hot. Do not sedate it, tune it.
3. The self is a prototype. Ship it unfinished.
4. Nostalgia is a dark pattern.
5. We will build interfaces for moods, not tasks.

Psycho-futurism asks: what does the inner life of 2080 feel like, and can we start feeling it now?`, 5 * H, false],
  ["Dream log: the glass city",
`Walking through a city made of frosted glass. Every building showed the thoughts of the people inside as slow-moving colors. Nobody seemed to mind being seen.

A woman at a kiosk sold "tomorrow's moods" in little vials. I bought one labelled "calm certainty" and it tasted like cold metal.

Woke up feeling like I'd been somewhere real. Psycho-futurist material: mood as a commodity, transparency as default.`, 9 * D, false],
  ["Neural interfaces and the end of privacy of mind",
`If BCIs go mainstream, the last private space (the inside of your head) becomes an API.

- Who owns your raw neural data? Your intent before you act on it?
- Mental "ad blockers" become a civil right.
- Therapy merges with telemetry.
- New disorder: the anxiety of being legible.

Counter-movement idea: cognitive sanctuaries, offline thinking retreats.`, 33 * D, false],

  // ── Solarpunk
  ["Solarpunk neighborhood sketch",
`Rooftop gardens linked by rope bridges. Every block has a repair café and a tool library. Streets are 70% green: food forests, rain gardens, bike lanes, a slow tram.

Energy: solar canopies over parking (that is now market stalls), community microgrid with a sand battery.

Aesthetic: art nouveau curves + stained glass PV panels + lots of moss. Hopeful, handmade, high-tech but repairable.`, 1 * D + 3 * H, false],
  ["Balcony garden plan",
`Spring planting for the south-facing balcony:
- Cherry tomatoes (2 pots, cages)
- Basil, thyme, rosemary, mint (mint in its own pot!)
- Strawberries in hanging planter
- Pollinator box: lavender, borage, marigold
- Build a self-watering wicking bed from old storage totes
- Rain barrel off the gutter downspout

Compost: start a worm bin under the sink.`, 12 * D, false],
  ["Solarpunk short story idea",
`A teenage engineer in a desert town maintains the old solar mirror array that keeps the aquifer pumps running. A sandstorm cracks the master controller and the AI that runs the grid starts rationing water by an outdated priority list.

She has to convince the town to vote on new priorities, and convince the AI to accept a vote. Theme: infrastructure as democracy.

Title ideas: "The Heliostat Keeper", "Mirrors in the Dust".`, 61 * D, false],

  // ── Todo lists
  ["Today",
`- [ ] Reply to landlord about the leak
- [ ] Gym: legs + 20 min zone 2
- [ ] Finish semantic map polish for Silica
- [x] Groceries: oats, eggs, spinach, coffee
- [ ] Call mom
- [ ] Book dentist appointment`, 30 * 60e3, true],
  ["Weekend errands",
`- Return the Amazon package
- Haircut
- Pick up dry cleaning
- Oil change (overdue!)
- Donate old clothes
- Buy birthday gift for Priya`, 2 * D, false],
  ["Q1 personal goals",
`1. Run a half marathon under 1:50
2. Read 12 books (1/month)
3. Launch Silica Notes publicly
4. Save 20% of income every month
5. Learn to cook 10 new recipes
6. Sleep 7+ hours, no phone in bed`, 20 * D, true],

  // ── System design interview tips
  ["System design interview cheat sheet",
`Framework (45 min):
1. Clarify requirements: functional + non-functional (5 min)
2. Back-of-envelope: QPS, storage, bandwidth (5 min)
3. High-level design: clients, LB, services, DB, cache (10 min)
4. Deep dive on 1-2 components (15 min)
5. Bottlenecks, scaling, failure modes, trade-offs (10 min)

Always say the trade-off out loud. "I'd pick X because Y, at the cost of Z."`, 6 * H, false],
  ["Design a URL shortener",
`- Write: POST long URL -> short code. Read: GET code -> 301/302 redirect.
- Read heavy (100:1). Cache hot codes in Redis.
- ID generation: base62 of a counter (ranges per node, e.g. via ZooKeeper) vs hash + collision check.
- Storage: KV store (DynamoDB/Cassandra) keyed by code.
- 7 chars of base62 = 3.5 trillion codes.
- Analytics: async click events to Kafka -> stream processing.
- Custom aliases, expiry, abuse/malware scanning.`, 4 * D, false],
  ["Distributed systems concepts to review",
`- CAP and PACELC
- Consistent hashing + virtual nodes
- Leader election (Raft basics)
- Quorum reads/writes (R + W > N)
- Idempotency keys for retries
- Exactly-once is really at-least-once + dedupe
- Backpressure, rate limiting (token bucket vs sliding window)
- Sharding strategies and hot partitions
- Outbox pattern, sagas for distributed transactions`, 25 * D, false],
  ["Design a news feed",
`Fan-out on write (push) vs fan-out on read (pull).
- Push: precompute feeds into each follower's inbox. Fast reads, expensive for celebrities.
- Pull: assemble at read time. Cheap writes, slow reads.
- Hybrid: push for normal users, pull for accounts with > 1M followers.

Ranking service, feed cache per user (top 500 ids), pagination with cursors not offsets. Media served via CDN.`, 70 * D, false],

  // ── Tarot
  ["Three card spread: career",
`Past: Eight of Pentacles. Years of heads-down craft, learning the tools.
Present: The Tower. Old structure collapsing (the job? the plan?). Not a disaster, a clearing.
Future: Ace of Wands. A new creative spark, something I start myself.

Takeaway: stop clinging to the old roadmap. Build the thing.`, 1 * D + 8 * H, false],
  ["Tarot: Major Arcana quick notes",
`0 Fool: beginnings, leap of faith
I Magician: will, skill, manifesting
II High Priestess: intuition, hidden knowledge
III Empress: abundance, nurture, creativity
IV Emperor: structure, authority
VI Lovers: choice, alignment of values
X Wheel of Fortune: cycles, fate
XIII Death: endings, transformation (rarely literal)
XVI Tower: sudden upheaval, revelation
XVII Star: hope, renewal after the Tower
XXI World: completion, integration`, 45 * D, false],
  ["Celtic cross reading, new year",
`Question: what do I need to know for the year ahead?
1 Present: Queen of Cups
2 Challenge: Five of Swords
3 Foundation: Nine of Pentacles
4 Recent past: Three of Swords
5 Potential: The Star
6 Near future: Knight of Wands
7 Self: The Hermit
8 Environment: Six of Cups
9 Hopes/fears: The Moon
10 Outcome: The Sun

Strong arc from heartbreak to clarity. The Hermit + Moon: spend time alone, trust intuition over noise.`, 95 * D, false],

  // ── GPU and tech parts buy lists
  ["GPU buy list for local AI rig",
`Goal: run 30B models locally + embeddings + Stable Diffusion.

Options:
- RTX 5090 32GB: best single card, power hungry (575W)
- 2x RTX 3090 24GB used: 48GB total for ~half the price, needs NVLink-less tensor parallel
- RTX 4090 24GB used: good middle ground
- Mac Studio M4 Max 128GB unified memory: slower tokens/s but huge models fit

Leaning: used 3090 pair. Check fans, thermal pads, mining history.`, 3 * H, false],
  ["PC build parts list",
`- CPU: Ryzen 9 9950X
- Cooler: Arctic Liquid Freezer III 360
- Motherboard: X870E with 2x PCIe 5.0 x8 bifurcation
- RAM: 128GB DDR5-6000 (2x64)
- Storage: 4TB NVMe Gen4 (models) + 2TB Gen5 (OS)
- PSU: 1600W Platinum (dual GPU headroom)
- Case: Fractal Meshify 2 XL (airflow!)
- Extras: PCIe riser cable, extra 140mm fans

Budget target: $4,500 without GPUs.`, 2 * D + 5 * H, false],
  ["Homelab wishlist",
`- Mini PC cluster: 3x N100 boxes for Proxmox
- 10GbE switch + SFP+ DACs
- NAS: 4-bay, 4x 16TB in RAID 10 (or ZFS mirror vdevs)
- UPS with USB shutdown signal
- Raspberry Pi 5 for Home Assistant
- PoE cameras for the balcony garden timelapse`, 15 * D, false],
  ["Laptop comparison for travel",
`MacBook Air 15 M4: battery king, silent, 24GB max.
Framework 13 (Ryzen AI): repairable, Linux friendly, battery meh.
ThinkPad X1 Carbon: best keyboard, light.
ASUS ROG Zephyrus G14: has a GPU, heavier, louder.

Priority: battery + weight for the Kyoto trip -> MacBook Air.`, 50 * D, false],

  // ── Random
  ["Trip to Lisbon",
`- Stay in Alfama or Príncipe Real
- Tram 28 early morning before crowds
- Pastéis de Belém (go at opening)
- Day trip to Sintra: Pena Palace + Quinta da Regaleira (the initiation well!)
- Fado night in Mouraria
- LX Factory on Sunday
- Sunset at Miradouro da Senhora do Monte`, 8 * D, false],
  ["Shakshuka recipe",
`Olive oil, 1 onion, 1 red pepper, 3 garlic cloves.
Spices: cumin, smoked paprika, chili flakes, pinch of cinnamon.
1 can crushed tomatoes, simmer 10 min, season.
Make wells, crack in 4-5 eggs, cover, cook 6-8 min until whites set.
Top with feta, parsley, cilantro. Serve with crusty bread.`, 6 * D, false],
  ["Book quotes",
`"The sky above the port was the color of television, tuned to a dead channel." (Gibson, Neuromancer)

"We are the universe experiencing itself." (Alan Watts)

"The map is not the territory." (Korzybski)

"Any sufficiently advanced technology is indistinguishable from magic." (Clarke)`, 28 * D, false],
  ["Startup idea: repair marketplace",
`Connect people with broken electronics/furniture to local fixers. Fixers get a reputation score; buyers get a fixed-price quote from photos.

AI angle: photo -> diagnosis -> likely parts + cost estimate.
Business: 12% take rate, plus parts affiliate revenue.
Ties into solarpunk: right to repair, circular economy.`, 18 * D, false],
  ["Half marathon training block",
`Week 1-4: base building, 4 runs/week, all easy except 1 strides session.
Week 5-8: add tempo (20-30 min at HMP+15s) and long run to 16 km.
Week 9-11: intervals 5x1km at 10K pace, long run to 19 km.
Week 12: taper, 2 short sharpening sessions.
Fuel: gel at 7 km and 14 km. Practice it on long runs.`, 10 * D, false],
  ["Meditation notes",
`Day 14 of 20-min sits. Noticed the mind narrates constantly, like a radio host covering my own life.

Labeling ("thinking", "planning", "remembering") makes the radio quieter.

The space between thoughts feels like a screen with nothing on it. Weirdly connects to the gnosticism notes: the observer behind the observed.`, 4 * H, false],
  ["Gift ideas",
`- Priya: ceramic pour-over set, or a pottery class
- Dad: noise-cancelling headphones
- Sam: board game (Wingspan expansion)
- Mom: framed photo book from the summer trip`, 80 * D, false],
];
