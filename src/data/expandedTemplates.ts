import type {
  EngineId,
  EngineMeta,
  GameTemplate,
  LightingPresetId,
  MaterialFinishId,
  CameraRigMode,
  TemplatePalette,
} from '../types/game';

export const NEW_ENGINE_META: EngineMeta[] = [
  {
    id: 'htmlz-tactical-warehouse',
    name: 'Warehouse Tactical FPS',
    shortName: 'Warehouse FPS',
    dimension: '3D',
    tagline: 'M4 Carbine tactical shooter inside an industrial shipping yard & warehouse compound',
    mechanicsSummary: 'Use cover behind shipping containers, aim down sights with your M4 carbine, and clear hostile squads.',
    accentHex: '#EF4444',
    controlProfile: 'fps-shooter',
  },
  {
    id: 'htmlz-cyberpunk-drive',
    name: 'Cyberpunk Midnight Drive',
    shortName: 'Cyberpunk Drive',
    dimension: '3D',
    tagline: 'High-speed neon avenue intercept through skyline skyscrapers & hover drones',
    mechanicsSummary: 'Weave through midnight traffic, trigger nitro bursts past neon arches, and chain speed gates.',
    accentHex: '#38BDF8',
    controlProfile: 'steer-boost',
  },
  {
    id: 'htmlz-shinobi-duel',
    name: 'Shinobi Temple Duel',
    shortName: 'Shinobi Duel',
    dimension: '3D',
    tagline: 'Katana showdown beneath vermilion torii gates and pagoda lantern light',
    mechanicsSummary: 'Circle rival samurai, slash with katana combos, dash through strikes, and win duel rounds.',
    accentHex: '#F43F5E',
    controlProfile: 'combat-mma',
  },
  {
    id: 'htmlz-scorch-podracer',
    name: 'Scorch Canyon Podracer',
    shortName: 'Podracer',
    dimension: '3D',
    tagline: 'Twin-turbine desert canyon hover-pod race weaving sandstone arches & rock spires',
    mechanicsSummary: 'Carve wide canyon bends at blistering speed, thread boost gates, and avoid sandstone pillars.',
    accentHex: '#F97316',
    controlProfile: 'steer-boost',
  },
  {
    id: 'htmlz-fjord-seaplane',
    name: 'Fjord Seaplane Flight',
    shortName: 'Seaplane Flight',
    dimension: '3D',
    tagline: 'Low-altitude floatplane flight between alpine fjords, coastal lighthouses & buoys',
    mechanicsSummary: 'Bank smoothly over sunlit fjord water, dive through aerial rings, and skim alpine cliffs.',
    accentHex: '#22D3EE',
    controlProfile: 'flight-pitch',
  },
  {
    id: 'htmlz-ocean-drive',
    name: 'Ocean Drive Sunset',
    shortName: 'Ocean Drive',
    dimension: '3D',
    tagline: 'Miami coastal cruiser along palm boulevards, retro hotels & golden surf',
    mechanicsSummary: 'Cruise the palm-lined coastal strip, drift past beach towers, and collect sunset checkpoints.',
    accentHex: '#F59E0B',
    controlProfile: 'steer-boost',
  },
  {
    id: 'open-world',
    name: 'Horizon Open World',
    shortName: 'Open World',
    dimension: '3D',
    tagline: 'Free-roam 3D terrain, roads, ramps, districts & landmark discovery',
    mechanicsSummary: 'Drive freely across open worlds, launch mega-ramps, and unlock glowing landmark beacons.',
    accentHex: '#F59E0B',
    controlProfile: 'steer-boost',
  },
  {
    id: 'fps-arena',
    name: 'Vanguard FPS',
    shortName: 'FPS',
    dimension: '3D',
    tagline: 'True first-person 3D tactical shooter with viewmodel rifle & enemy bots',
    mechanicsSummary: 'Strafe cover, aim down the reticle, fire pulse bursts, reload, and survive tactical waves.',
    accentHex: '#EF4444',
    controlProfile: 'fps-shooter',
  },
  {
    id: 'skate-park',
    name: 'Vert Skate Atelier',
    shortName: 'Skating',
    dimension: '3D',
    tagline: '3D skatepark bowls, grind rails, ollies, kickflips & vert combos',
    mechanicsSummary: 'Carve concrete bowls, pop ollies onto steel rails, chain kickflips, and stick clean landings.',
    accentHex: '#FB923C',
    controlProfile: 'platform-dash',
  },
  {
    id: 'bike-downhill',
    name: 'Apex Bike & BMX',
    shortName: 'Bike Riding',
    dimension: '3D',
    tagline: '3D downhill mountain bike & BMX jumps, wheelies & canyon slalom',
    mechanicsSummary: 'Lean into high-speed descents, pop wheelies over crests, and thread trail gates.',
    accentHex: '#22C55E',
    controlProfile: 'steer-boost',
  },
  {
    id: 'ufc-octagon',
    name: 'Octagon MMA / UFC',
    shortName: 'UFC / MMA',
    dimension: '3D',
    tagline: '3D caged octagon fighting with strikes, heavy kicks, guard & knockouts',
    mechanicsSummary: 'Step in range, read opponent windup telegraphs, guard counters, and land knockout combos.',
    accentHex: '#E11D48',
    controlProfile: 'combat-mma',
  },
  {
    id: 'bowling-alley',
    name: 'Obsidian Lanes Bowling',
    shortName: 'Bowling',
    dimension: '3D',
    tagline: '3D 10-pin alley bowling with aim, curve spin & domino pin scatter',
    mechanicsSummary: 'Line up your mark, set hook spin, time the power release, and smash 10-pin strikes.',
    accentHex: '#38BDF8',
    controlProfile: 'sports-meter',
  },
  {
    id: 'golf-tour',
    name: 'Links 3D Golf',
    shortName: 'Golf',
    dimension: '3D',
    tagline: '3D fairway & green golf with wind drift, lofted arcs & flagstick holes',
    mechanicsSummary: 'Adjust aim for crosswind, lock sweet-spot swing power, and sink birdies & eagles.',
    accentHex: '#10B981',
    controlProfile: 'sports-meter',
  },
  {
    id: 'basketball-court',
    name: 'Hardwood 3D Hoops',
    shortName: 'Basketball',
    dimension: '3D',
    tagline: '3D court shootout with release timing, glass backboards & 3PT streaks',
    mechanicsSummary: 'Move along the 3-point arc, release at peak green timing, and ignite hot-hand swishes.',
    accentHex: '#F97316',
    controlProfile: 'sports-meter',
  },
  {
    id: 'soccer-stadium',
    name: 'Pitch 3D Soccer',
    shortName: 'Soccer',
    dimension: '3D',
    tagline: '3D floodlit stadium free-kicks & striker shootout vs diving keeper',
    mechanicsSummary: 'Aim corners, bend curve around the wall, beat the diving goalkeeper, and score top bins.',
    accentHex: '#84CC16',
    controlProfile: 'sports-meter',
  },
  {
    id: 'interactive-xp',
    name: 'Interactive Experiences',
    shortName: 'Interactive XP',
    dimension: 'Interactive',
    tagline: 'PlayCanvas-inspired 3D showrooms, Cyber City, Gunsmith, Solar & Water worlds',
    mechanicsSummary: 'Orbit 360°, tap glowing spatial hotspots, trigger exploded mechanical modes & live shaders.',
    accentHex: '#A78BFA',
    controlProfile: 'interactive-orbit',
  },
];

interface ExpandedSeed {
  title: string;
  subtitle: string;
  artCue: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  palette: TemplatePalette;
  materialPreset: MaterialFinishId;
  lightingPreset: LightingPresetId;
  cameraPreset: CameraRigMode;
  speed: number;
  hazard: number;
  gravity: number;
  width: number;
  turn: number;
  waves: number;
  bonus: number;
}

const P = {
  sunset: { primary: '#261D17', secondary: '#453124', accent: '#F59E0B', ground: '#1A1612', sky: '#0C0908', fog: '#1A120D' },
  cyber: { primary: '#141B29', secondary: '#24344F', accent: '#38BDF8', ground: '#0A0F18', sky: '#05080F', fog: '#0B1220' },
  crimson: { primary: '#241418', secondary: '#401F28', accent: '#E11D48', ground: '#130A0D', sky: '#090507', fog: '#160B0F' },
  turf: { primary: '#13261C', secondary: '#214231', accent: '#10B981', ground: '#0D2116', sky: '#07110C', fog: '#0C1A13' },
  hardwood: { primary: '#2A1D13', secondary: '#4C3320', accent: '#F97316', ground: '#241810', sky: '#0D0906', fog: '#19110B' },
  ice: { primary: '#1A2433', secondary: '#2F435E', accent: '#67E8F9', ground: '#0E1520', sky: '#070B12', fog: '#0F1824' },
  violet: { primary: '#1C162B', secondary: '#342752', accent: '#A78BFA', ground: '#0F0B19', sky: '#07050F', fog: '#130D21' },
  lime: { primary: '#162417', secondary: '#29422B', accent: '#84CC16', ground: '#0E1C10', sky: '#060D07', fog: '#0D190F' },
  brass: { primary: '#241F15', secondary: '#403622', accent: '#FBBF24', ground: '#14110B', sky: '#090805', fog: '#17130C' },
} satisfies Record<string, TemplatePalette>;

const EXPANDED_SEEDS: Partial<Record<EngineId, ExpandedSeed[]>> = {
  'htmlz-tactical-warehouse': [
    { title: 'Warehouse Tactical FPS', subtitle: 'M4 Carbine, rigged tactical soldiers, forklifts & shipping containers from HTMLZ Pack 01', artCue: 'First-person tactical shooter inside a sunlit industrial warehouse yard holding a realistic dark M4 carbine rifle, tactical soldiers taking cover behind red shipping containers, forklifts and wooden crates', difficulty: 2, palette: P.crimson, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.9, gravity: 1.0, width: 1.0, turn: 1.0, waves: 5, bonus: 1.15 },
  ],
  'htmlz-cyberpunk-drive': [
    { title: 'Cyberpunk Midnight Drive', subtitle: 'Sleek cyber-coupe blasting down rain-lit neon skyscraper avenues from HTMLZ Pack 54', artCue: 'Futuristic matte-black cyber sports car speeding down a wet midnight neon highway lined with holographic skyscrapers, pink and cyan glowing arches, and hovering cyber drones', difficulty: 2, palette: P.cyber, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.08, hazard: 0.95, gravity: 1.0, width: 1.0, turn: 1.05, waves: 6, bonus: 1.2 },
  ],
  'htmlz-shinobi-duel': [
    { title: 'Shinobi Temple Duel', subtitle: 'Katana combat beneath vermilion torii arches & pagoda courtyards from HTMLZ Pack 23', artCue: 'Dramatic 3D katana sword duel between a dark shinobi warrior and armored samurai in a stone temple courtyard framed by vermilion torii gates, stone lanterns, and cherry twilight sky', difficulty: 2, palette: P.crimson, materialPreset: 'brushed-titanium', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.0, hazard: 0.95, gravity: 1.0, width: 1.0, turn: 1.0, waves: 5, bonus: 1.2 },
  ],
  'htmlz-scorch-podracer': [
    { title: 'Scorch Canyon Podracer', subtitle: 'Twin-engine hover podracer carving sunbaked sandstone canyons from HTMLZ Pack 50', artCue: 'High-speed sci-fi twin-turbine desert podracer skimming low over crimson Utah canyon sand, blasting through massive sandstone rock arches with glowing amber plasma vents', difficulty: 3, palette: P.hardwood, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.15, hazard: 1.05, gravity: 1.0, width: 1.0, turn: 1.1, waves: 6, bonus: 1.25 },
  ],
  'htmlz-fjord-seaplane': [
    { title: 'Fjord Seaplane Flight', subtitle: 'Twin-float seaplane soaring between Nordic cliff fjords & lighthouses from HTMLZ Pack 05', artCue: 'Crisp sunlit Nordic mountain fjord aerial view of a red-and-white classic twin-float seaplane banking gracefully above sparkling blue water past a coastal lighthouse and pine islands', difficulty: 1, palette: P.ice, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 6, bonus: 1.15 },
  ],
  'htmlz-ocean-drive': [
    { title: 'Ocean Drive Sunset', subtitle: 'Retro sports convertible cruising palm boulevards & Art Deco hotels from HTMLZ Pack 11', artCue: 'Golden hour Miami Ocean Drive coastal boulevard with a glossy retro convertible sports car cruising past swaying palm trees, Art Deco beachfront hotels, lifeguard tower, and shimmering turquoise surf', difficulty: 1, palette: P.sunset, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.02, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 6, bonus: 1.15 },
  ],
  'open-world': [
    { title: 'Tropical Island Supercar', subtitle: 'Free-roam PlayCanvas island archipelago with Ferrari 458, Concrete Pavilion & glowing speed portals', artCue: 'Glossy crimson Ferrari 458 supercar drifting around a lush tropical island coastal tarmac circuit beside a brutalist concrete pavilion, coastal villas, glowing portal checkpoints, and turquoise ocean', difficulty: 1, palette: P.sunset, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.8, gravity: 1.0, width: 1.0, turn: 1.0, waves: 8, bonus: 1.1 },
  ],
  'fps-arena': [
    { title: 'Tactical Compound FPS', subtitle: 'Multi-level PlayCanvas architectural compound with rigged Soldiers, Xbots & hovering Drones', artCue: 'First-person tactical shooter inside a sunlit PlayCanvas concrete military compound courtyard holding a dark titanium carbine rifle, rigged combat soldiers and hovering security drones advancing around an armored supply truck', difficulty: 1, palette: P.crimson, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 5, bonus: 1.1 },
  ],
  'skate-park': [
    { title: 'Obsidian Vert Bowl', subtitle: 'Sculpted dark concrete skate bowl with steel coping & grind rails', artCue: 'Dynamic 3D skateboarding action shot of a skater launching a mid-air kickflip above a sleek dark concrete architectural skatepark bowl under warm amber floodlights', difficulty: 1, palette: P.sunset, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 4, bonus: 1.15 },
    { title: 'Shibuya Midnight Plaza', subtitle: 'Urban marble ledges, long down-rails & glowing street steps', artCue: 'Nighttime street skateboarding in a rain-lit Tokyo marble plaza, sparks flying off a skateboard grinding a brushed steel rail with cyan neon reflections', difficulty: 2, palette: P.cyber, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.12, hazard: 1.0, gravity: 0.95, width: 1.0, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Skyline Rooftop Mega-Ramp', subtitle: 'High-altitude skyscraper deck with massive vert launch kickers', artCue: 'Extreme rooftop mega-ramp skateboarding high above a twilight skyline, dramatic low-angle silhouette catching huge air on a gold-accented deck', difficulty: 3, palette: P.brass, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.15, gravity: 0.88, width: 1.0, turn: 1.15, waves: 5, bonus: 1.25 },
    { title: 'Foundry Warehouse Park', subtitle: 'Indoor industrial skate sanctuary with stacked quarter-pipes', artCue: 'Atmospheric indoor industrial skatepark with raw steel quarter-pipes, dramatic overhead volumetric spotlight beams, skater landing a crisp 360 flip', difficulty: 3, palette: P.crimson, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.16, hazard: 1.1, gravity: 1.0, width: 1.0, turn: 1.1, waves: 5, bonus: 1.2 },
    { title: 'Venice Sunset Boardwalk', subtitle: 'Flowing oceanfront concrete snake-run built for endless trick lines', artCue: 'Iconic golden hour coastal concrete skatepark bowl with palm silhouettes and dramatic orange rim lighting on a carving skateboarder', difficulty: 2, palette: P.hardwood, materialPreset: 'ceramic-gloss', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.08, hazard: 0.95, gravity: 0.96, width: 1.0, turn: 1.05, waves: 4, bonus: 1.2 },
  ],
  'bike-downhill': [
    { title: 'Alpine Ridge Downhill', subtitle: 'Steep mountain singletrack with wooden jump kickers & pine gates', artCue: 'High-octane 3D mountain bike downhill racing, rider launching off a sculpted timber ramp on a misty alpine ridge with dramatic emerald and amber backlighting', difficulty: 1, palette: P.turf, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 4, bonus: 1.15 },
    { title: 'Red Rock BMX Freeride', subtitle: 'Canyon desert dirt jumps with huge airtime & wheelie crests', artCue: 'Extreme BMX freeride mountain biking across crimson Utah sandstone mesas, rider pulling a stylized whip mid-air under sunset golden lighting', difficulty: 2, palette: P.hardwood, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.12, hazard: 1.0, gravity: 0.92, width: 1.0, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Midnight Urban BMX', subtitle: 'Nocturnal city stair-sets, steel kickers & glowing street checkpoints', artCue: 'Sleek carbon BMX bike riding fast through a rain-slicked nocturnal concrete city park, electric cyan rim lights tracing the spinning spokes', difficulty: 3, palette: P.cyber, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.15, gravity: 1.0, width: 0.96, turn: 1.15, waves: 5, bonus: 1.25 },
    { title: 'Glacier Crest Enduro', subtitle: 'High-altitude snow-ridge trail with icy switchbacks & jump gaps', artCue: 'Winter snow-bike enduro rider carving down a dramatic obsidian and ice glacier ridge with crisp studio rim light and flying snow spray', difficulty: 4, palette: P.ice, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.25, hazard: 1.25, gravity: 0.94, width: 0.92, turn: 1.2, waves: 5, bonus: 1.3 },
    { title: 'Volcanic Moto Scramble', subtitle: 'High-speed basalt ridge circuit with dual launch ramps & boost strips', artCue: 'Futuristic dark-titanium enduro dirt bike roaring across black volcanic basalt ridges with fiery amber embers and dramatic dust plume', difficulty: 5, palette: P.crimson, materialPreset: 'brushed-titanium', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.35, hazard: 1.38, gravity: 1.02, width: 0.9, turn: 1.25, waves: 6, bonus: 1.4 },
  ],
  'ufc-octagon': [
    { title: 'Vegas Main Event UFC', subtitle: 'Championship 8-sided steel cage under blazing overhead arena lights', artCue: 'Dramatic championship MMA octagon arena at night, two athletic 3D fighters squaring off under intense overhead spotlight beams, dark obsidian cage mesh and gold trim', difficulty: 1, palette: P.crimson, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 3, bonus: 1.15 },
    { title: 'Tokyo Midnight Fight Night', subtitle: 'High-tempo kickboxing ruleset inside an electric cobalt arena', artCue: 'Stylized martial arts cage bout inside a futuristic Tokyo arena, dynamic spinning kick silhouette with cyan and red spotlight trails cutting through arena haze', difficulty: 2, palette: P.cyber, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.12, hazard: 1.05, gravity: 1.0, width: 1.0, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Obsidian Title Defense', subtitle: 'Five-round heavyweight slugfest with armored golden octagon posts', artCue: 'Luxury championship UFC fight night octagon with brushed gold corner posts and matte black canvas, fighter throwing a powerful counter hook with impact sparks', difficulty: 3, palette: P.brass, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.18, hazard: 1.2, gravity: 1.0, width: 1.0, turn: 1.1, waves: 5, bonus: 1.25 },
    { title: 'Rio Striker Classic', subtitle: 'Aggressive counter-punching showcase with fast clinch breaks', artCue: 'Electric Rio de Janeiro MMA championship cage under emerald and amber stadium lights, dynamic athletic martial arts stance in high-contrast 3D studio render', difficulty: 4, palette: P.turf, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.24, hazard: 1.3, gravity: 1.0, width: 1.0, turn: 1.15, waves: 5, bonus: 1.3 },
    { title: 'Apex Undisputed Belt', subtitle: 'Grandmaster MMA tournament against relentless counter-strikers', artCue: 'Epic championship undisputed MMA title showdown in a monolithic dark steel octagon, dramatic violet and crimson lighting, intense kinetic impact aura', difficulty: 5, palette: P.violet, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.32, hazard: 1.45, gravity: 1.0, width: 1.0, turn: 1.2, waves: 6, bonus: 1.4 },
  ],
  'bowling-alley': [
    { title: 'Obsidian Lanes Pro', subtitle: 'Polished walnut & matte-obsidian 10-pin alley with precision oil pattern', artCue: 'Luxury modern 3D bowling alley at night, glossy metallic amber bowling ball curving down a mirror-polished dark lane toward ten crisp illuminated pins about to explode', difficulty: 1, palette: P.cyber, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 10, bonus: 1.15 },
    { title: 'Brass Heritage Alley', subtitle: 'Boutique architectural bowling hall with brushed gold pinsetters', artCue: 'High-craft boutique architectural bowling hall with dark walnut lanes, brushed brass overhead fixtures, dramatic low-angle shot of a strike scatter', difficulty: 2, palette: P.brass, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.08, hazard: 1.0, gravity: 1.0, width: 1.0, turn: 1.1, waves: 10, bonus: 1.2 },
    { title: 'Shinjuku Cosmic Lanes', subtitle: 'Midnight glowing lane arrows with high-hook urethane ball response', artCue: 'Sleek futuristic Tokyo cosmic bowling alley with glowing cyan lane rails, obsidian glossy ball smashing crystal white pins in dynamic slow-motion burst', difficulty: 2, palette: P.violet, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.12, hazard: 1.05, gravity: 1.0, width: 1.0, turn: 1.2, waves: 10, bonus: 1.2 },
    { title: 'Glacier VIP Strike Club', subtitle: 'Glass-walled alpine bowling lounge with ultra-slick lane speed', artCue: 'Ultra-modern frosted glass and brushed titanium VIP bowling alley, crisp tungsten lighting reflecting off mirror lane surface and flying bowling pins', difficulty: 3, palette: P.ice, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.18, hazard: 1.15, gravity: 1.0, width: 0.96, turn: 1.15, waves: 10, bonus: 1.25 },
    { title: 'Championship 300 Tour', subtitle: 'Pro tournament oil profile rewarding precision pocket hook shots', artCue: 'Grand tournament championship 10-pin bowling arena under dramatic crimson and gold spotlights, dramatic strike impact explosion of pins', difficulty: 4, palette: P.crimson, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.22, hazard: 1.25, gravity: 1.0, width: 0.94, turn: 1.25, waves: 10, bonus: 1.35 },
  ],
  'golf-tour': [
    { title: 'Emerald Links Classic', subtitle: 'Championship par-3 & par-4 fairways with sculpted greens & crosswinds', artCue: 'Cinematic 3D twilight championship golf course, glowing amber ball arcing high over dark emerald manicured fairways and sand bunkers toward a lit flagstick green', difficulty: 1, palette: P.turf, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.8, gravity: 1.0, width: 1.05, turn: 1.0, waves: 9, bonus: 1.15 },
    { title: 'Pebble Cliffside Nine', subtitle: 'Dramatic coastal bluff greens battered by ocean breezes', artCue: 'Dramatic coastal cliffside 3D golf green overlooking dark moonlit ocean waves, sculpted bunker sand, crisp illuminated white flagstick', difficulty: 2, palette: P.cyber, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.08, hazard: 1.0, gravity: 1.0, width: 1.0, turn: 1.1, waves: 9, bonus: 1.2 },
    { title: 'Desert Canyon Mirage', subtitle: 'Target-style sandstone oasis greens surrounded by deep desert traps', artCue: 'Luxury desert canyon golf course at golden sunset, vivid emerald island green framed by dark red sandstone cliffs and golden fairway lights', difficulty: 3, palette: P.sunset, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.12, hazard: 1.15, gravity: 0.96, width: 0.96, turn: 1.15, waves: 9, bonus: 1.25 },
    { title: 'Alpine Summit Fairway', subtitle: 'Thin-air mountain elevation boosting carry distance & loft', artCue: 'High-altitude alpine golf course with dark obsidian mountain peaks, crisp mist, and a luminous titanium driver shot soaring toward an elevated green', difficulty: 3, palette: P.ice, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.15, hazard: 1.15, gravity: 0.88, width: 0.95, turn: 1.1, waves: 9, bonus: 1.25 },
    { title: 'Atelier Night Masters', subtitle: 'Floodlit architectural championship tour with tight pin placements', artCue: 'Ultra-prestigious floodlit night championship golf stadium hole, rich dark velvet green, gold flagstick, dramatic glowing shot tracer arc', difficulty: 4, palette: P.brass, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.2, hazard: 1.3, gravity: 1.0, width: 0.9, turn: 1.2, waves: 9, bonus: 1.35 },
  ],
  'basketball-court': [
    { title: 'Hardwood Arena Shootout', subtitle: 'Regulation glossy maple court with 3-point racks & glass backboard', artCue: 'Dramatic 3D arena basketball court under spotlight beams, textured basketball arcing cleanly toward a glowing orange rim and crystal glass backboard with swish net', difficulty: 1, palette: P.hardwood, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 5, bonus: 1.15 },
    { title: 'Midnight Rucker Blacktop', subtitle: 'Floodlit urban asphalt cage with chain nets & street rhythm', artCue: 'Atmospheric nocturnal urban streetball court surrounded by dark chain-link fence, glowing sodium amber floodlights, basketball sailing toward a steel hoop', difficulty: 2, palette: P.sunset, materialPreset: 'obsidian-matte', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.1, hazard: 1.0, gravity: 1.0, width: 1.0, turn: 1.1, waves: 5, bonus: 1.2 },
    { title: 'Tokyo Neon Halfcourt', subtitle: 'Architectural rooftop LED glass court with moving bonus hotspots', artCue: 'Futuristic Tokyo skyscraper rooftop basketball court made of illuminated dark glass and cyan LED court lines, basketball glowing on a high-arc 3-point shot', difficulty: 3, palette: P.cyber, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.15, hazard: 1.15, gravity: 1.0, width: 1.0, turn: 1.15, waves: 5, bonus: 1.25 },
    { title: 'All-Star 3PT Moneyball', subtitle: 'Five-rack perimeter championship with double-point golden spheres', artCue: 'Championship All-Star three-point basketball shootout arena, rack of black and gold moneyballs gleaming under purple and amber stadium beams', difficulty: 3, palette: P.violet, materialPreset: 'anodized-gold', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.18, hazard: 1.15, gravity: 1.0, width: 1.0, turn: 1.15, waves: 5, bonus: 1.3 },
    { title: 'Clutch Buzzer Finals', subtitle: 'High-pressure final-minute arena shootout with fast timing arcs', artCue: 'Packed dark basketball championship arena with dramatic crimson shot-clock glow, iconic buzzer-beater three-point arc swishing the net', difficulty: 4, palette: P.crimson, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.25, hazard: 1.3, gravity: 1.0, width: 1.0, turn: 1.2, waves: 6, bonus: 1.35 },
  ],
  'soccer-stadium': [
    { title: 'Champions Night Free-Kick', subtitle: 'Floodlit stadium pitch with curling strikes & diving goalkeeper AI', artCue: 'Cinematic 3D floodlit soccer stadium at night, stylized soccer ball bending with glowing lime and amber curve trail past a diving goalkeeper into the top corner net', difficulty: 1, palette: P.lime, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 1.0, waves: 5, bonus: 1.15 },
    { title: 'Madrid Cup Penalty Showdown', subtitle: 'High-stakes golden-goal shootout inside a monolithic grand bowl', artCue: 'Grand European football stadium penalty spot under dramatic dark twilight sky and towering tungsten floodlights, precision strike smashing top bins', difficulty: 2, palette: P.cyber, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.1, hazard: 1.05, gravity: 1.0, width: 1.0, turn: 1.15, waves: 5, bonus: 1.2 },
    { title: 'Rio Street Futsal', subtitle: 'Tight concrete street pitch with fast ricochets & corner targets', artCue: 'Vibrant twilight Rio concrete street soccer cage with warm golden floodlights, sleek matte soccer ball skimming off asphalt toward a steel goal', difficulty: 2, palette: P.sunset, materialPreset: 'obsidian-matte', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.15, hazard: 1.05, gravity: 1.0, width: 0.96, turn: 1.2, waves: 5, bonus: 1.25 },
    { title: 'Tokyo Dome Striker', subtitle: 'Indoor turf arena with armored defensive walls & moving targets', artCue: 'Ultra-modern futuristic indoor soccer dome with precision geometric pitch lines, glowing cyan target rings inside the goal frame', difficulty: 3, palette: P.turf, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.2, gravity: 1.0, width: 0.95, turn: 1.2, waves: 6, bonus: 1.25 },
    { title: 'World Final Golden Boot', subtitle: 'Master-level bending free kicks against elite reflex goalkeepers', artCue: 'World championship soccer final under golden fireworks and dramatic stadium spotlights, curved golden football tearing into the upper ninety net', difficulty: 5, palette: P.brass, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.4, gravity: 1.0, width: 0.92, turn: 1.3, waves: 6, bonus: 1.4 },
  ],
  'interactive-xp': [
    { title: 'Concours PBR Showroom', subtitle: 'Interactive 360° PlayCanvas exhibition hall with 16 switchable hero models & 3D Gaussian Splats', artCue: 'Museum-grade PlayCanvas 3D automotive showroom gallery, glossy Ferrari 458 supercar on a circular illuminated obsidian turntable surrounded by sculptural PBR material pedestals under balanced studio softboxes', difficulty: 1, palette: P.cyber, materialPreset: 'ceramic-gloss', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.5, gravity: 1.0, width: 1.0, turn: 1.0, waves: 6, bonus: 1.2 },
  ],
};

const NEW_CONTROL_COPY: Record<
  string,
  {
    controlHint: string;
    mobileHint: string;
    primaryLabel: string;
    secondaryLabel: string;
    baseStars: [number, number, number];
  }
> = {
  'htmlz-tactical-warehouse': {
    controlHint: 'Mouse Look · Click / Hold Fire M4 · WASD Move · Shift / R Dash & Reload · Esc Pause',
    mobileHint: 'Thumbstick Move & Aim · Right Fire & Reload',
    primaryLabel: 'Fire',
    secondaryLabel: 'Reload',
    baseStars: [1000, 2400, 4600],
  },
  'htmlz-cyberpunk-drive': {
    controlHint: 'A/D Steer Lanes · W/S Speed · Space Nitro Overdrive · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Nitro Boost',
    primaryLabel: 'Nitro',
    secondaryLabel: 'Drift',
    baseStars: [1200, 2800, 5200],
  },
  'htmlz-shinobi-duel': {
    controlHint: 'WASD Footwork · Space Katana Slash · Shift Shadow Dash · Esc Pause',
    mobileHint: 'Thumbstick Move · Right Slash & Dash',
    primaryLabel: 'Slash',
    secondaryLabel: 'Dash',
    baseStars: [900, 2200, 4200],
  },
  'htmlz-scorch-podracer': {
    controlHint: 'A/D Bank & Carve · Space Afterburner Boost · Esc Pause',
    mobileHint: 'Thumbstick Bank · Right Afterburner',
    primaryLabel: 'Burner',
    secondaryLabel: 'Brake',
    baseStars: [1300, 3000, 5600],
  },
  'htmlz-fjord-seaplane': {
    controlHint: 'WASD Pitch & Bank · Space Throttle Surge · Esc Pause',
    mobileHint: 'Thumbstick Pitch & Bank · Right Throttle',
    primaryLabel: 'Boost',
    secondaryLabel: 'Trim',
    baseStars: [1000, 2400, 4500],
  },
  'htmlz-ocean-drive': {
    controlHint: 'WASD Drive & Steer · Space Coastal Boost · Shift Drift · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Boost & Drift',
    primaryLabel: 'Boost',
    secondaryLabel: 'Drift',
    baseStars: [1100, 2600, 4800],
  },
  'open-world': {
    controlHint: 'WASD Drive & Explore · Space Turbo Boost · Shift Handbrake Drift · Esc Pause',
    mobileHint: 'Thumbstick Drive · Right Turbo & Drift',
    primaryLabel: 'Turbo',
    secondaryLabel: 'Drift',
    baseStars: [1000, 2400, 4500],
  },
  'fps-arena': {
    controlHint: 'Mouse Look · Click / Hold Shoot · WASD Move · Shift / R Dash & Reload · Esc Pause',
    mobileHint: 'Thumbstick Move & Turn · Right Shoot & Reload',
    primaryLabel: 'Shoot',
    secondaryLabel: 'Reload',
    baseStars: [900, 2200, 4200],
  },
  'skate-park': {
    controlHint: 'WASD Carve · Space Ollie / Kickflip · Shift Grind / 360 Spin · Esc Pause',
    mobileHint: 'Thumbstick Carve · Right Ollie & Trick',
    primaryLabel: 'Ollie',
    secondaryLabel: 'Trick',
    baseStars: [1100, 2600, 5000],
  },
  'bike-downhill': {
    controlHint: 'A/D Lean & Steer · Space Jump / Wheelie · Shift Sprint · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Jump & Sprint',
    primaryLabel: 'Jump',
    secondaryLabel: 'Sprint',
    baseStars: [1100, 2600, 4800],
  },
  'ufc-octagon': {
    controlHint: 'WASD Footwork · Space Jab/Cross · Shift Heavy Kick / Guard · Esc Pause',
    mobileHint: 'Thumbstick Footwork · Right Strike & Kick',
    primaryLabel: 'Strike',
    secondaryLabel: 'Kick',
    baseStars: [1000, 2400, 4400],
  },
  'bowling-alley': {
    controlHint: 'A/D Aim Position · W/S Curve Spin · Space / Tap Lock Power & Bowl · Esc Pause',
    mobileHint: 'Thumbstick Aim & Spin · Right Bowl',
    primaryLabel: 'Bowl',
    secondaryLabel: 'Hook',
    baseStars: [90, 150, 220],
  },
  'golf-tour': {
    controlHint: 'A/D Aim Fairway · Space / Tap Swing Meter · Shift Club Loft · Esc Pause',
    mobileHint: 'Thumbstick Aim · Right Swing & Loft',
    primaryLabel: 'Swing',
    secondaryLabel: 'Club',
    baseStars: [800, 1800, 3200],
  },
  'basketball-court': {
    controlHint: 'A/D Move Around Arc · Space / Tap Shoot at Peak Meter · Esc Pause',
    mobileHint: 'Thumbstick Spot · Right Shoot Timing',
    primaryLabel: 'Shoot',
    secondaryLabel: 'Arc',
    baseStars: [1200, 2800, 5000],
  },
  'soccer-stadium': {
    controlHint: 'WASD Aim Target & Curve · Space / Tap Strike Kick · Esc Pause',
    mobileHint: 'Thumbstick Aim & Bend · Right Strike',
    primaryLabel: 'Kick',
    secondaryLabel: 'Curve',
    baseStars: [1000, 2400, 4400],
  },
  'interactive-xp': {
    controlHint: 'WASD Orbit 360° · Tap / Click Glowing Hotspots · Space Explode/Animate · Esc Pause',
    mobileHint: 'Thumbstick Orbit · Tap Hotspots · Right Action',
    primaryLabel: 'Animate',
    secondaryLabel: 'Reset',
    baseStars: [400, 900, 1600],
  },
  '2d-rally': {
    controlHint: 'WASD Steer & Throttle · Space Nitro · Shift Drift Brake · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Nitro & Drift',
    primaryLabel: 'Nitro',
    secondaryLabel: 'Drift',
    baseStars: [1000, 2400, 4500],
  },
  '2d-breaker': {
    controlHint: 'A/D or Drag Move Paddle · Space Launch / Fire Laser · Esc Pause',
    mobileHint: 'Thumbstick Paddle · Right Launch / Laser',
    primaryLabel: 'Fire',
    secondaryLabel: 'Boost',
    baseStars: [1100, 2600, 4800],
  },
  '2d-fighter': {
    controlHint: 'A/D Move · W Jump · Space Strike Combo · Shift Super / Block · Esc Pause',
    mobileHint: 'Thumbstick Move · Right Strike & Super',
    primaryLabel: 'Strike',
    secondaryLabel: 'Super',
    baseStars: [1000, 2400, 4400],
  },
  '2d-hockey': {
    controlHint: 'WASD or Drag Striker · Space Power Smash · Esc Pause',
    mobileHint: 'Thumbstick or Drag Striker · Right Smash',
    primaryLabel: 'Smash',
    secondaryLabel: 'Guard',
    baseStars: [700, 1600, 3000],
  },
  '2d-dungeon': {
    controlHint: 'WASD Move · Space Fire Plasma · Shift Blink Dash · Esc Pause',
    mobileHint: 'Thumbstick Move · Right Fire & Dash',
    primaryLabel: 'Fire',
    secondaryLabel: 'Dash',
    baseStars: [1000, 2400, 4400],
  },
  '2d-cascade': {
    controlHint: 'Click / Tap Two Adjacent Gems to Swap · Space Hint Pulse · Esc Pause',
    mobileHint: 'Tap Two Adjacent Gems to Swap · Right Shuffle',
    primaryLabel: 'Hint',
    secondaryLabel: 'Shuffle',
    baseStars: [1000, 2400, 4500],
  },
};

export function buildExpandedTemplates(startIndex: number): GameTemplate[] {
  const list: GameTemplate[] = [];
  let index = startIndex;

  for (const engine of NEW_ENGINE_META) {
    const seeds = (EXPANDED_SEEDS[engine.id] ?? []).slice(0, 1);
    const copy = NEW_CONTROL_COPY[engine.id];
    seeds.forEach((seed, variantIdx) => {
      const slug = seed.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const diffMult = 0.88 + seed.difficulty * 0.12;
      list.push({
        id: `${engine.id}--${slug}`,
        index,
        title: seed.title,
        subtitle: seed.subtitle,
        artCue: seed.artCue,
        dimension: engine.dimension,
        engineId: engine.id,
        engineName: engine.name,
        difficulty: seed.difficulty,
        controlProfile: engine.controlProfile,
        controlHint: copy.controlHint,
        mobileHint: copy.mobileHint,
        primaryActionLabel: copy.primaryLabel,
        secondaryActionLabel: copy.secondaryLabel,
        starThresholds: [
          Math.round((copy.baseStars[0] * diffMult) / 10) * 10,
          Math.round((copy.baseStars[1] * diffMult) / 10) * 10,
          Math.round((copy.baseStars[2] * diffMult) / 10) * 10,
        ],
        palette: seed.palette,
        materialPreset: seed.materialPreset,
        lightingPreset: seed.lightingPreset,
        cameraPreset: seed.cameraPreset,
        params: {
          seed: index * 7919 + variantIdx * 313,
          baseSpeed: seed.speed,
          hazardDensity: seed.hazard,
          gravity: seed.gravity,
          trackWidth: seed.width,
          turnIntensity: seed.turn,
          waveCount: seed.waves,
          bonusRate: seed.bonus,
          variantStyle: variantIdx,
        },
      });
      index += 1;
    });
  }

  return list;
}
