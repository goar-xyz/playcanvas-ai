import type { EngineId, GameTemplate } from '../types/game';

export interface EngineSceneManifest {
  engineId: EngineId;
  heroModelIds: string[];
  companionModelIds: string[];
  propModelIds: string[];
  hdriId: string;
  pbrSurfaceId: string;
  lightingMood: string;
  cameraFraming: string;
  /** Exact visual scene description locked 1:1 to what is rendered in-game for Nano Banana covers */
  exactScenePrompt: string;
}

/**
 * Single Source of Truth tying every engine's exact bundled 3D GLB assets, PBR surfaces,
 * photographic HDRI lighting, and environmental props directly to its cover art generation.
 */
export const ENGINE_SCENE_MANIFESTS: Record<EngineId, EngineSceneManifest> = {
  'htmlz-tactical-warehouse': {
    engineId: 'htmlz-tactical-warehouse',
    heroModelIds: ['/htmlz-assets/03_Weapons/m4_carbine.glb', '/htmlz-assets/01_Characters/tactical_soldier_rig.glb'],
    companionModelIds: ['/htmlz-assets/02_Vehicles/warehouse_forklift.glb', '/htmlz-assets/02_Vehicles/burnt_flatbed_truck.glb'],
    propModelIds: ['/htmlz-assets/04_Environments_Buildings/warehouse_building.glb', '/htmlz-assets/04_Environments_Buildings/shipping_container.glb'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'skate-concrete',
    lightingMood: 'crisp sunlit industrial yard lighting with grounded shadows across steel shipping containers',
    cameraFraming: 'first-person M4 carbine tactical sightline down a warehouse yard',
    exactScenePrompt:
      'first-person tactical shooter holding an M4 carbine rifle inside an industrial shipping warehouse yard with red shipping containers, forklifts, wooden crates, concrete barriers, and tactical soldiers taking cover',
  },
  'htmlz-cyberpunk-drive': {
    engineId: 'htmlz-cyberpunk-drive',
    heroModelIds: ['/htmlz-assets/02_Vehicles/cyberpunk_drive_vanta_rig.glb'],
    companionModelIds: ['/htmlz-assets/02_Vehicles/cyberpunk_drive_npc_car.glb', '/htmlz-assets/02_Vehicles/cyberpunk_drive_plane.glb'],
    propModelIds: ['/htmlz-assets/04_Environments_Buildings/cyberpunk_drive_billboards.glb', '/htmlz-assets/04_Environments_Buildings/cyberpunk_drive_cyberpunk_compressed.glb'],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'wet-asphalt',
    lightingMood: 'rain-slicked midnight cyberpunk avenue with cyan and magenta neon reflections',
    cameraFraming: 'low rear-quarter chase camera behind a matte-black cyber sports coupe at high speed',
    exactScenePrompt:
      'sleek futuristic matte-black cyberpunk sports car speeding down a wet midnight neon boulevard lined with glowing holographic skyscrapers, electric cyan arches, and hovering cyber drones',
  },
  'htmlz-shinobi-duel': {
    engineId: 'htmlz-shinobi-duel',
    heroModelIds: ['/htmlz-assets/01_Characters/shinobi_duel_shinobi_character.glb', '/htmlz-assets/03_Weapons/shinobi_duel_katana.glb'],
    companionModelIds: ['/htmlz-assets/01_Characters/shinobi_duel_general_character.glb'],
    propModelIds: ['/htmlz-assets/04_Environments_Buildings/shinobi_duel_arena.glb', '/htmlz-assets/05_Props_Creatures/shinobi_duel_banners.glb'],
    hdriId: 'sunset_fairway',
    pbrSurfaceId: 'skate-concrete',
    lightingMood: 'warm twilight lantern glow beneath vermilion torii gates and misty mountain sky',
    cameraFraming: 'cinematic side-three-quarter martial arts duel camera across stone temple tiles',
    exactScenePrompt:
      'shinobi warrior wielding a gleaming katana clashing with an armored samurai inside a stone temple courtyard framed by vermilion banners, snow-dusted ridges, and twilight mist',
  },
  'htmlz-scorch-podracer': {
    engineId: 'htmlz-scorch-podracer',
    heroModelIds: ['/htmlz-assets/02_Vehicles/scorch_podracer_twin_turbine.glb'],
    companionModelIds: ['/htmlz-assets/01_Characters/scorch_podracer_pilot.glb'],
    propModelIds: ['/htmlz-assets/04_Environments_Buildings/scorch_podracer_canyon_arch.glb'],
    hdriId: 'golden_coast',
    pbrSurfaceId: 'mountain-dirt',
    lightingMood: 'scorching sunlit red-rock canyon daylight with warm golden dust haze and plasma exhaust glow',
    cameraFraming: 'wide high-speed chase camera banking behind twin podracer turbines',
    exactScenePrompt:
      'twin-turbine desert hover podracer skimming low above crimson canyon sand and weaving under giant sandstone rock arches and sunbaked mesas with glowing amber afterburners',
  },
  'htmlz-fjord-seaplane': {
    engineId: 'htmlz-fjord-seaplane',
    heroModelIds: ['/htmlz-assets/02_Vehicles/fjord_flight_seaplane.glb'],
    companionModelIds: ['/htmlz-assets/02_Vehicles/fjord_flight_ferry.glb', '/htmlz-assets/02_Vehicles/fjord_flight_cabin_boat.glb'],
    propModelIds: ['/htmlz-assets/04_Environments_Buildings/fjord_flight_nordic_house.glb', '/htmlz-assets/04_Environments_Buildings/fjord_flight_coastal_church.glb'],
    hdriId: 'alpine_peak',
    pbrSurfaceId: 'golf-fairway',
    lightingMood: 'crisp sunlit Nordic mountain daylight reflecting off deep blue glacial fjord water',
    cameraFraming: 'sweeping aerial wingman perspective behind a banking twin-float seaplane',
    exactScenePrompt:
      'classic red-and-white twin-float seaplane banking gracefully over sparkling blue Nordic fjord water between pine-covered mountain cliffs, coastal wooden houses, and glowing aerial flight rings',
  },
  'htmlz-ocean-drive': {
    engineId: 'htmlz-ocean-drive',
    heroModelIds: ['/htmlz-assets/02_Vehicles/ocean_drive_convertible.glb'],
    companionModelIds: ['/htmlz-assets/02_Vehicles/ocean_drive_classic_car.glb', '/htmlz-assets/02_Vehicles/ocean_drive_lifeguard_atv.glb'],
    propModelIds: ['/htmlz-assets/02_Vehicles/ocean_drive_parked_fleet.glb'],
    hdriId: 'golden_coast',
    pbrSurfaceId: 'wet-asphalt',
    lightingMood: 'golden-hour Miami sunset glow with pastel Art Deco reflections and shimmering surf',
    cameraFraming: 'low cinematic rear-quarter boulevard cruise angle along swaying palm trees',
    exactScenePrompt:
      'glossy retro sports convertible cruising down sunlit Miami Ocean Drive boulevard lined with swaying palm trees, pastel Art Deco beachfront hotels, lifeguard towers, and turquoise coastal surf',
  },
  'open-world': {
    engineId: 'open-world',
    heroModelIds: ['ferrari', 'car-concept', 'toycar'],
    companionModelIds: ['milk-truck', 'flamingo', 'parrot'],
    propModelIds: ['littlest-tokyo', 'lantern', 'tropical-plant'],
    hdriId: 'golden_coast',
    pbrSurfaceId: 'wet-asphalt',
    lightingMood: 'balanced golden-hour coastal HDRI daylight with crisp soft shadows and zero blown-out glare',
    cameraFraming: 'low three-quarter automotive hero shot curving along coastal boulevard',
    exactScenePrompt:
      'sleek metallic Ferrari 458 Italia supercar and concept GT cruising a wet-asphalt coastal ring road overlooking a sparkling Gerstner ocean, miniature Tokyo architectural plaza and wrought-iron street lanterns along the curb, pine groves and soaring flamingos overhead',
  },
  'velocity-drift': {
    engineId: 'velocity-drift',
    heroModelIds: ['ferrari', 'car-concept', 'toycar'],
    companionModelIds: ['toycar', 'car-concept', 'milk-truck'],
    propModelIds: ['virtual-city', 'lantern', 'watch'],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'wet-asphalt',
    lightingMood: 'cinematic dusk highway HDRI with balanced reflections, glowing tail lights, and clean selective bloom',
    cameraFraming: 'dynamic rear-quarter chase perspective mid-drift on a multi-lane expressway',
    exactScenePrompt:
      'clearcoat Ferrari 458 and concept hypercar drifting at high speed down a 4-lane wet tarmac expressway flanked by futuristic city skyline towers, overhead gantry arches, glowing boost chevrons, rival traffic coupes, and blue plasma nitro exhaust plumes',
  },
  'fps-arena': {
    engineId: 'fps-arena',
    heroModelIds: ['soldier', 'helmet'],
    companionModelIds: ['robot', 'brainstem'],
    propModelIds: ['collision-world', 'barn-lamp', 'pot-of-coals'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'tactical indoor killhouse HDRI with crisp directional spotlights and grounded dark shadows',
    cameraFraming: 'first-person tactical rifle sightline down an illuminated industrial arena',
    exactScenePrompt:
      'tactical armored soldier and battle-scarred exo helmet inside a multi-level concrete and brushed steel killhouse arena, facing expressive combat mechs and cybernetic android drones behind glowing cover barricades and hanging barn lamps',
  },
  'ufc-octagon': {
    engineId: 'ufc-octagon',
    heroModelIds: ['xbot', 'michelle', 'robot'],
    companionModelIds: ['robot', 'soldier', 'brainstem'],
    propModelIds: ['barn-lamp', 'water-bottle', 'royal-chair'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'octagon-mat',
    lightingMood: 'dramatic championship arena overhead spotlight rig with rich shadow contrast and moody crowd backdrop',
    cameraFraming: 'ringside low-angle action shot looking into the chain-link octagon',
    exactScenePrompt:
      'two athletic humanoid and cyber mech MMA fighters clashing inside an authentic eight-sided chain-link UFC octagon on a woven canvas mat, overhead arena floodlight truss, corner stools, hydration bottles, and glowing jumbotron stadium stands',
  },
  'skate-park': {
    engineId: 'skate-park',
    heroModelIds: ['xbot', 'pro-shoe'],
    companionModelIds: ['cesium-man', 'flamingo'],
    propModelIds: ['boombox', 'virtual-city', 'lantern'],
    hdriId: 'golden_coast',
    pbrSurfaceId: 'skate-concrete',
    lightingMood: 'warm late-afternoon coastal sun HDRI casting long shadows across troweled concrete bowls',
    cameraFraming: 'wide fisheye-inspired low angle capturing mid-air skateboard grab over quarterpipe',
    exactScenePrompt:
      'rigged athletic skater carving a detailed troweled-concrete skatepark with steel coping quarterpipes, grind rails, stair sets, weathered street boombox beside the deck, palm trees, and sunset city skyline backdrop',
  },
  'bike-downhill': {
    engineId: 'bike-downhill',
    heroModelIds: ['xbot', 'soldier'],
    companionModelIds: ['horse', 'fox', 'stork'],
    propModelIds: ['lantern', 'flower', 'tropical-plant'],
    hdriId: 'alpine_peak',
    pbrSurfaceId: 'mountain-dirt',
    lightingMood: 'crisp alpine daylight HDRI filtering through mountain pine canopies with natural earthy contrast',
    cameraFraming: 'steep downhill chase angle leaning through a dirt berm jump',
    exactScenePrompt:
      'downhill mountain biker leaning hard on a detailed suspension MTB along a packed alpine dirt trail with wooden jump bridges, rocky cliffs, dense evergreen pine forests, red trail flags, and a galloping mountain horse beside the ridge',
  },
  'bowling-alley': {
    engineId: 'bowling-alley',
    heroModelIds: ['shader-ball', 'xbot'],
    companionModelIds: ['michelle'],
    propModelIds: ['barn-lamp', 'iridescence-lamp', 'velvet-sofa', 'coffeemat', 'refrigerator'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'bowling-lane',
    lightingMood: 'warm boutique bowling alley lighting with glossy oiled maple reflections and subtle neon lane trim',
    cameraFraming: 'low lane-level tracking camera behind a gleaming alloy bowling ball rolling toward 10 pins',
    exactScenePrompt:
      'polished anodized bowling ball rolling down an oiled maple wood bowling lane with alignment arrows toward ten crisp white-and-red pins, glowing overhead score monitors, hanging pendant barn lamps, velvet lounge sofas, and espresso bar behind',
  },
  'golf-tour': {
    engineId: 'golf-tour',
    heroModelIds: ['xbot', 'watch'],
    companionModelIds: ['fox', 'duck', 'stork'],
    propModelIds: ['lantern', 'sheen-chair', 'flower', 'sunglasses'],
    hdriId: 'sunset_fairway',
    pbrSurfaceId: 'golf-fairway',
    lightingMood: 'balanced partly-cloudy championship links daylight HDRI with crisp greens and soft tree shadows',
    cameraFraming: 'sweeping tee-box camera looking down a manicured striped fairway toward the flagstick green',
    exactScenePrompt:
      'championship golf course with manicured striped green fairways, sculpted white sand bunkers, shimmering pond with floating duck, red flagstick on the putting green, wrought-iron clubhouse lanterns, pine groves, and soaring birds',
  },
  'basketball-court': {
    engineId: 'basketball-court',
    heroModelIds: ['xbot', 'pro-shoe'],
    companionModelIds: ['michelle', 'cesium-man'],
    propModelIds: ['boombox', 'water-bottle', 'barn-lamp', 'virtual-city'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'maple-court',
    lightingMood: 'crisp indoor/twilight arena floodlights reflecting cleanly off varnished maple hardwood planks',
    cameraFraming: 'dramatic baseline low-angle shot looking up at the glass backboard and orange rim',
    exactScenePrompt:
      'rigged athletic basketball shooter launching a high-arc shot toward a transparent glass backboard and orange steel rim on a gleaming varnished maple hardwood court with painted 3-point lines, scoreboard clock, sideline water bottles, boombox, and tiered arena stands',
  },
  'soccer-stadium': {
    engineId: 'soccer-stadium',
    heroModelIds: ['xbot', 'pro-shoe'],
    companionModelIds: ['soldier', 'cesium-man'],
    propModelIds: ['water-bottle', 'barn-lamp', 'watch'],
    hdriId: 'sunset_fairway',
    pbrSurfaceId: 'stadium-turf',
    lightingMood: 'evening championship stadium floodlights against a rich twilight sky with crisp turf contrast',
    cameraFraming: 'penalty-spot action camera looking past the soccer ball toward the diving goalkeeper and net',
    exactScenePrompt:
      'detailed soccer ball lined up on mowed striped emerald stadium grass facing a white netted goal and articulated goalkeeper, surrounded by LED perimeter boards, towering floodlight pylons, tiered spectator grandstands, and twilight clouds',
  },
  'interactive-xp': {
    engineId: 'interactive-xp',
    heroModelIds: ['littlest-tokyo', 'ferrari', 'dragon', 'helmet', 'ion-drive'],
    companionModelIds: ['robot', 'nefertiti', 'watch'],
    propModelIds: ['velvet-sofa', 'iridescence-lamp', 'tropical-plant', 'shader-ball'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'museum-grade architectural HDRI spotlighting with rich dark anodized reflections',
    cameraFraming: 'wide architectural gallery orbit framing illuminated turntable plinths',
    exactScenePrompt:
      'museum-grade interactive 3D exhibition hall featuring a clearcoat Ferrari 458, crystalline dragon sculpture, battle-scarred sci-fi helmet, and animated miniature Tokyo diorama on lit dark-titanium turntables with glass balustrades and velvet seating',
  },
  'starfall-vanguard': {
    engineId: 'starfall-vanguard',
    heroModelIds: ['ion-drive', 'helmet'],
    companionModelIds: ['brainstem', 'robot'],
    propModelIds: ['carbon-fibre', 'spec-gloss', 'transmission-test'],
    hdriId: 'night_neon',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'deep starlit orbital HDRI with crisp laser rim lights and restrained emissive plasma bloom',
    cameraFraming: 'behind-the-thrusters banking action view slicing through a metallic canyon',
    exactScenePrompt:
      'high-detail twin-wing sci-fi starfighter powered by a glowing Primary Ion Drive engine banking through a dark metallic orbital trench canyon, firing plasma bolts at armored drone formations beneath starlit clouds',
  },
  'kinetic-labyrinth': {
    engineId: 'kinetic-labyrinth',
    heroModelIds: ['shader-ball', 'clearcoat-paint'],
    companionModelIds: ['iridescence-suzanne'],
    propModelIds: ['lantern', 'transmission-test', 'ao-sculpture'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'forge-stone',
    lightingMood: 'focused architectural studio HDRI with crisp metallic reflections and grounded drop shadows',
    cameraFraming: 'elevated three-quarter precision view over a suspended stone-and-brass maze',
    exactScenePrompt:
      'machined anodized alloy calibration sphere rolling through a suspended dark basalt and brushed-brass 3D labyrinth course with tilting bridges, glowing prism collectibles, wrought-iron corner lanterns, and kinetic bumpers',
  },
  'aegis-bastion': {
    engineId: 'aegis-bastion',
    heroModelIds: ['ion-drive', 'carbon-fibre'],
    companionModelIds: ['brainstem', 'robot', 'milk-truck'],
    propModelIds: ['pot-of-coals', 'collision-world', 'lantern'],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'forge-stone',
    lightingMood: 'dramatic tactical dusk HDRI with warm forge braziers and cool cyan turret beams',
    cameraFraming: 'elevated isometric command camera overlooking the fortified hex defense valley',
    exactScenePrompt:
      'fortified basalt canyon bastion with glowing hex defense pads, armored railgun and ion-drive turrets firing energy beams at advancing cybernetic android and battle mech waves, framed by glowing coal braziers and stone ramparts',
  },
  'apex-strider': {
    engineId: 'apex-strider',
    heroModelIds: ['xbot', 'rigged-figure'],
    companionModelIds: ['stork', 'parrot'],
    propModelIds: ['virtual-city', 'collision-world', 'lantern'],
    hdriId: 'alpine_peak',
    pbrSurfaceId: 'skate-concrete',
    lightingMood: 'crisp high-altitude daylight HDRI with sunlit rooftop edges and deep skyline depth',
    cameraFraming: 'dynamic mid-leap parkour camera vaulting across suspended sky monoliths',
    exactScenePrompt:
      'agile athletic cyber strider vaulting mid-air across floating concrete and titanium sky rooftops above a sprawling metro skyline, glowing amber jump pads, soaring storks, rooftop vents, and distant sunlit mountain haze',
  },
  'pulse-corridor': {
    engineId: 'pulse-corridor',
    heroModelIds: ['ion-drive', 'iridescence-suzanne'],
    companionModelIds: ['box-animated'],
    propModelIds: ['transmission-test', 'clearcoat-test'],
    hdriId: 'night_neon',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'sleek midnight synth-tunnel HDRI with dark matte conduit walls and crisp selective neon gate bloom',
    cameraFraming: 'hyper-speed first-person tunnel perspective plunging into rotating octagonal rings',
    exactScenePrompt:
      'sleek ion-drive craft banking around the interior of a dark anodized titanium octagonal hyper-tunnel lined with rotating magenta and cyan equalizer barrier gates and iridescent crystal beacons',
  },
  'iron-crucible': {
    engineId: 'iron-crucible',
    heroModelIds: ['robot', 'carbon-fibre'],
    companionModelIds: ['brainstem', 'soldier', 'milk-truck'],
    propModelIds: ['pot-of-coals', 'collision-world', 'barn-lamp'],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'industrial foundry dusk HDRI with warm coal-brazier rim lighting and sharp combat shadows',
    cameraFraming: 'elevated twin-stick combat angle over an armored arena courtyard',
    exactScenePrompt:
      'heavy armored battle mech and composite steel turret tank dueling cybernetic drone squads inside a dark industrial foundry crucible with glowing coal braziers, steel cover monoliths, ricocheting plasma bolts, and hanging arena lamps',
  },
  'thermals-wings': {
    engineId: 'thermals-wings',
    heroModelIds: ['stork', 'flamingo', 'parrot'],
    companionModelIds: ['horse', 'fox'],
    propModelIds: ['flower', 'lantern', 'tropical-plant'],
    hdriId: 'alpine_peak',
    pbrSurfaceId: 'golf-fairway',
    lightingMood: 'clear high-altitude alpine daylight HDRI with shimmering valley water and soft cloud bands',
    cameraFraming: 'sweeping wingtip follow camera banking through golden sky rings over alpine canyons',
    exactScenePrompt:
      'sleek carbon-wing alpine glider soaring alongside animated storks and flamingos through sunlit mountain canyon arches and golden thermal updraft rings above pine-covered cliffs and a winding river valley',
  },
  'prism-cascade': {
    engineId: 'prism-cascade',
    heroModelIds: ['dragon', 'shader-ball'],
    companionModelIds: ['iridescence-suzanne', 'duck'],
    propModelIds: ['transmission-test', 'iridescence-lamp', 'candle-holder'],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'rich arcade cabinet studio HDRI with refractive crystal speculars and controlled neon glow',
    cameraFraming: 'classic inclined pinball playfield perspective framing chrome flippers and crystal centerpiece',
    exactScenePrompt:
      'luxury 3D obsidian and brushed-titanium pinball playfield featuring dual machined flippers, a glowing crystalline dragon centerpiece, refractive prism bumpers, gleaming alloy pinballs, and iridescent arcade ramps',
  },
  'monolith-forge': {
    engineId: 'monolith-forge',
    heroModelIds: ['dragon', 'nefertiti', 'ao-sculpture'],
    companionModelIds: ['stork'],
    propModelIds: ['pot-of-coals', 'candle-holder', 'lantern'],
    hdriId: 'golden_coast',
    pbrSurfaceId: 'forge-stone',
    lightingMood: 'golden-hour temple forge HDRI with warm brass speculars and deep obsidian stone shadows',
    cameraFraming: 'isometric architectural camera climbing alongside a rising tower of obsidian and gold slabs',
    exactScenePrompt:
      'towering precision stack of carved obsidian basalt and anodized brass monolith slabs rising from an ancient temple courtyard flanked by glowing coal braziers, crystalline dragon statues, and golden sunset clouds',
  },
  '2d-rally': {
    engineId: '2d-rally',
    heroModelIds: ['ferrari'],
    companionModelIds: ['toycar'],
    propModelIds: [],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'wet-asphalt',
    lightingMood: 'crisp top-down night/dusk rally lighting with headlight cones and skid marks',
    cameraFraming: 'stylized overhead 2D circuit framing hairpin drift',
    exactScenePrompt:
      'crisp stylized 2D top-down rally racing key art showing a sleek sports coupe drifting around a dark asphalt hairpin with glowing tire smoke, red-and-white curbs, pine forest border, and bright dual headlight beams',
  },
  '2d-breaker': {
    engineId: '2d-breaker',
    heroModelIds: ['shader-ball'],
    companionModelIds: [],
    propModelIds: [],
    hdriId: 'night_neon',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'high-contrast obsidian arcade lighting with clean luminous crystal bricks',
    cameraFraming: 'bold vertical 2D arcade playfield composition',
    exactScenePrompt:
      'high-craft 2D arcade brick breaker key art featuring a machined metallic deflector paddle launching a blazing energy orb through faceted jewel and anodized gold prism bricks with sparks on a deep obsidian grid',
  },
  '2d-fighter': {
    engineId: '2d-fighter',
    heroModelIds: ['xbot'],
    companionModelIds: ['robot'],
    propModelIds: [],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'octagon-mat',
    lightingMood: 'dramatic side-view dojo dusk rim lighting with crisp motion slashes',
    cameraFraming: 'classic 2D side-scrolling arena fighter clash',
    exactScenePrompt:
      'dynamic stylized 2D arena fighter key art depicting two agile cyber martial artists clashing mid-air with golden energy strike arcs on a lantern-lit rooftop dojo platform against a dramatic sunset skyline',
  },
  '2d-hockey': {
    engineId: '2d-hockey',
    heroModelIds: ['shader-ball'],
    companionModelIds: [],
    propModelIds: [],
    hdriId: 'studio_arena',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'polished neon rink table lighting with crisp puck motion trail',
    cameraFraming: 'sleek overhead 2D air hockey table battle',
    exactScenePrompt:
      'crisp stylized 2D air hockey table key art showing machined cyan and gold strikers deflecting a blazing neon puck across a sleek dark glass rink with glowing goal creases and impact ripples',
  },
  '2d-dungeon': {
    engineId: '2d-dungeon',
    heroModelIds: ['soldier'],
    companionModelIds: ['brainstem'],
    propModelIds: [],
    hdriId: 'night_neon',
    pbrSurfaceId: 'forge-stone',
    lightingMood: 'atmospheric cyber dungeon torch and plasma glow with crisp dark stone contrast',
    cameraFraming: 'top-down 2D twin-stick roguelike action arena',
    exactScenePrompt:
      'stylized 2D top-down cyber dungeon survival key art showing an armored tactical ranger firing twin plasma bolts at approaching mechanical drones inside a dark basalt vault with glowing rune pillars',
  },
  '2d-cascade': {
    engineId: '2d-cascade',
    heroModelIds: ['rigged-figure'],
    companionModelIds: [],
    propModelIds: [],
    hdriId: 'urban_dusk',
    pbrSurfaceId: 'cyber-grid',
    lightingMood: 'vibrant high-contrast retro-modern twilight lighting with glowing power cells',
    cameraFraming: 'dynamic side-view vertical ladder & platform runner action',
    exactScenePrompt:
      'crisp stylized 2D gravity runner key art showing a nimble neon climber leaping between metallic scaffolds and ladders while dodging laser spikes and collecting glowing golden power batteries over a twilight city',
  },
};

export const COVER_MANIFEST_VERSION = 'v3';

export function getSceneManifest(engineId: EngineId): EngineSceneManifest {
  return ENGINE_SCENE_MANIFESTS[engineId] ?? ENGINE_SCENE_MANIFESTS['open-world'];
}

export function buildLockedCoverArtCue(template: GameTemplate): string {
  const manifest = getSceneManifest(template.engineId);
  return `${manifest.exactScenePrompt}. Variant theme: ${template.artCue || template.subtitle}. Camera: ${manifest.cameraFraming}. Lighting: ${manifest.lightingMood}.`;
}
