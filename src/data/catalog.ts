import type {
  EngineId,
  EngineMeta,
  GameTemplate,
  LightingPresetId,
  MaterialFinishId,
  CameraRigMode,
  TemplatePalette,
} from '../types/game';
import { buildExpandedTemplates, NEW_ENGINE_META } from './expandedTemplates';

const CLASSIC_ENGINE_CATALOG: EngineMeta[] = [
  {
    id: 'velocity-drift',
    name: 'Velocity Drift',
    shortName: 'Velocity',
    dimension: '3D',
    tagline: 'Anti-grav & track racing with drift banking and boost chevrons',
    mechanicsSummary: 'Steer through rival hover-drones, chain speed pads, and trigger boost bursts.',
    accentHex: '#F59E0B',
    controlProfile: 'steer-boost',
  },
  {
    id: 'starfall-vanguard',
    name: 'Starfall Vanguard',
    shortName: 'Starfall',
    dimension: '3D',
    tagline: '3D canyon & orbital rail shooter with dodge rolls and boss cores',
    mechanicsSummary: 'Pilot a twin-cannon fighter, evade red lock-on telegraphs, and shatter formations.',
    accentHex: '#38BDF8',
    controlProfile: 'dual-action',
  },
  {
    id: 'kinetic-labyrinth',
    name: 'Kinetic Labyrinth',
    shortName: 'Labyrinth',
    dimension: '3D',
    tagline: 'Precision 3D marble arenas with moving bumpers and jump ramps',
    mechanicsSummary: 'Guide the weighted alloy sphere across suspended obsidian courses to collect cores.',
    accentHex: '#EAB308',
    controlProfile: 'tilt-precision',
  },
  {
    id: 'aegis-bastion',
    name: 'Aegis Bastion',
    shortName: 'Bastion',
    dimension: '3D',
    tagline: 'Isometric 3D tower defense with live turret forging and waves',
    mechanicsSummary: 'Tap glowing hex pads to deploy Railgun, Cryo, Mortar, or Prism towers before waves breach.',
    accentHex: '#10B981',
    controlProfile: 'tap-tactical',
  },
  {
    id: 'apex-strider',
    name: 'Apex Strider',
    shortName: 'Strider',
    dimension: '3D',
    tagline: 'Floating sky parkour with coyote jumps, air-dash and monoliths',
    mechanicsSummary: 'Leap between shifting architectural spans, dash mid-air, and gather amber shards.',
    accentHex: '#FB923C',
    controlProfile: 'platform-dash',
  },
  {
    id: 'pulse-corridor',
    name: 'Pulse Corridor',
    shortName: 'Pulse',
    dimension: '3D',
    tagline: '360° rotating synth-reflex tunnel with audio-reactive barrier gates',
    mechanicsSummary: 'Rotate around the octagonal conduit in rhythm, phase through gaps, and stack combos.',
    accentHex: '#EC4899',
    controlProfile: 'lane-reflex',
  },
  {
    id: 'iron-crucible',
    name: 'Iron Crucible',
    shortName: 'Crucible',
    dimension: '3D',
    tagline: 'Twin-stick 3D tank arena with articulated turrets and ricochets',
    mechanicsSummary: 'Outmaneuver armored drones behind monolith cover, fire plasma shells, and shock-dash.',
    accentHex: '#EF4444',
    controlProfile: 'twin-stick',
  },
  {
    id: 'thermals-wings',
    name: 'Thermals & Wings',
    shortName: 'Wings',
    dimension: '3D',
    tagline: 'Aerodynamic 3D sky glider slalom through arches and updrafts',
    mechanicsSummary: 'Bank and pitch through canyon arches and golden ring chains while riding thermal lifts.',
    accentHex: '#06B6D4',
    controlProfile: 'flight-pitch',
  },
  {
    id: 'prism-cascade',
    name: 'Prism Cascade',
    shortName: 'Cascade',
    dimension: '3D',
    tagline: 'Kinetic 3D arcade pinball & bumper striker with multi-ball combos',
    mechanicsSummary: 'Snap dual machined flippers to strike glowing turbines, drop targets, and score ramps.',
    accentHex: '#A78BFA',
    controlProfile: 'flipper-dual',
  },
  {
    id: 'monolith-forge',
    name: 'Monolith Forge',
    shortName: 'Monolith',
    dimension: '3D',
    tagline: 'Precision 3D architectural stacker and rhythmic balance sculpture',
    mechanicsSummary: 'Lock sliding obsidian and brass slabs with millimeter precision to build skyward spires.',
    accentHex: '#FBBF24',
    controlProfile: 'one-tap-timing',
  },
];

export const ENGINE_CATALOG: EngineMeta[] = [
  ...NEW_ENGINE_META,
  ...CLASSIC_ENGINE_CATALOG,
];

interface RawTemplateSeed {
  title: string;
  subtitle: string;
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

const PALETTES = {
  obsidianAmber: {
    primary: '#1A1F2B',
    secondary: '#2D3546',
    accent: '#F59E0B',
    ground: '#0E121A',
    sky: '#080B11',
    fog: '#0A0E16',
  },
  cobaltSteel: {
    primary: '#162032',
    secondary: '#2B3F5E',
    accent: '#38BDF8',
    ground: '#0B111C',
    sky: '#060A12',
    fog: '#09101C',
  },
  crimsonForge: {
    primary: '#23161B',
    secondary: '#3D222B',
    accent: '#F43F5E',
    ground: '#120B0E',
    sky: '#0A0608',
    fog: '#140A0E',
  },
  emeraldVault: {
    primary: '#132220',
    secondary: '#1F3A36',
    accent: '#10B981',
    ground: '#0A1412',
    sky: '#050B0A',
    fog: '#091513',
  },
  solarSandstone: {
    primary: '#2A1F18',
    secondary: '#4A3426',
    accent: '#FB923C',
    ground: '#17110D',
    sky: '#100A07',
    fog: '#1B120C',
  },
  platinumIce: {
    primary: '#212A36',
    secondary: '#3B4A5E',
    accent: '#67E8F9',
    ground: '#10161E',
    sky: '#090D14',
    fog: '#0F1620',
  },
  amethystPulse: {
    primary: '#1D182B',
    secondary: '#33294D',
    accent: '#C084FC',
    ground: '#0F0C18',
    sky: '#080610',
    fog: '#110C1E',
  },
  brassAtelier: {
    primary: '#242018',
    secondary: '#403828',
    accent: '#FBBF24',
    ground: '#13110C',
    sky: '#0A0906',
    fog: '#14110B',
  },
  roseTungsten: {
    primary: '#241822',
    secondary: '#3D273A',
    accent: '#EC4899',
    ground: '#120B11',
    sky: '#090609',
    fog: '#140B13',
  },
  jadeMonolith: {
    primary: '#162524',
    secondary: '#264240',
    accent: '#2DD4BF',
    ground: '#0B1414',
    sky: '#060B0B',
    fog: '#0A1515',
  },
  graphiteVolt: {
    primary: '#1B1F24',
    secondary: '#303740',
    accent: '#A3E635',
    ground: '#0E1013',
    sky: '#08090B',
    fog: '#0E1114',
  },
} satisfies Record<string, TemplatePalette>;

const RAW_TEMPLATES: Partial<Record<EngineId, RawTemplateSeed[]>> = {
  'velocity-drift': [
    { title: 'Hyper Drift Highway', subtitle: 'Ferrari 458 & Concept Hypercar expressway framed by Virtual City, Littlest Tokyo & Portal arches', difficulty: 1, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.7, waves: 3, bonus: 1.1 },
    { title: 'Solar Canyon Run', subtitle: 'Sun-scorched sandstone gorge with blind ridge switchbacks', difficulty: 2, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.1, hazard: 0.95, gravity: 1.0, width: 0.96, turn: 0.9, waves: 3, bonus: 1.0 },
    { title: 'Glacier Velodrome', subtitle: 'High-gloss cryogenic track with low-friction drift arcs', difficulty: 2, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.15, hazard: 0.9, gravity: 0.9, width: 1.05, turn: 1.1, waves: 3, bonus: 1.2 },
    { title: 'Kyoto Rainway', subtitle: 'Midnight express deck with wet mirror reflections and traffic', difficulty: 3, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.1, gravity: 1.0, width: 0.92, turn: 0.85, waves: 4, bonus: 1.15 },
    { title: 'Foundry Crucible Loop', subtitle: 'Molten steel overpass lined with twin furnace boost pads', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.22, hazard: 1.15, gravity: 1.05, width: 0.9, turn: 1.0, waves: 4, bonus: 1.0 },
    { title: 'Emerald Maglev', subtitle: 'Elevated suspension rail with hyper-boost chevron chains', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.25, hazard: 0.95, gravity: 0.95, width: 0.95, turn: 0.75, waves: 3, bonus: 1.3 },
    { title: 'Orbital Ring Zero', subtitle: 'Low-gravity station highway with sweeping banking walls', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.3, hazard: 1.2, gravity: 0.8, width: 0.9, turn: 1.2, waves: 4, bonus: 1.2 },
    { title: 'Brass Autobahn', subtitle: 'Machined brass trestle engineered for sustained top speed', difficulty: 3, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.32, hazard: 1.1, gravity: 1.0, width: 0.94, turn: 0.8, waves: 4, bonus: 1.1 },
    { title: 'Rose Quartz Hairpin', subtitle: 'Technical alpine ascent with staggered drone convoys', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.28, gravity: 1.0, width: 0.86, turn: 1.3, waves: 5, bonus: 1.25 },
    { title: 'Jade Conduit Sprint', subtitle: 'Narrow hydroelectric spillway with rapid lane weaves', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.35, hazard: 1.3, gravity: 1.0, width: 0.84, turn: 1.15, waves: 5, bonus: 1.15 },
    { title: 'Apex Volt Endurance', subtitle: 'Flagship championship hyperway at maximum drone density', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.45, hazard: 1.42, gravity: 1.05, width: 0.82, turn: 1.35, waves: 5, bonus: 1.4 },
  ],
  'starfall-vanguard': [
    { title: 'Ace Jet Dogfight', subtitle: 'Supersonic PlayCanvas Jet Fighter aerial combat over Tropical Island against Drones & Stealth Frigate', difficulty: 1, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.7, waves: 4, bonus: 1.1 },
    { title: 'Amber Trench Run', subtitle: 'Canyon trench assault with twin turret emplacements', difficulty: 2, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.08, hazard: 0.95, gravity: 1.0, width: 0.95, turn: 0.85, waves: 4, bonus: 1.0 },
    { title: 'Crimson Armada', subtitle: 'Heavy interceptor squadron with synchronized volley fire', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.12, hazard: 1.15, gravity: 1.0, width: 1.0, turn: 0.9, waves: 5, bonus: 1.15 },
    { title: 'Cryo Nebula Drift', subtitle: 'Crystalline ice-asteroid corridor with sniper probes', difficulty: 2, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.05, hazard: 1.0, gravity: 0.9, width: 1.05, turn: 0.8, waves: 4, bonus: 1.2 },
    { title: 'Solaris Reactor Core', subtitle: 'Descent into an active fusion spire guarded by drones', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.18, hazard: 1.18, gravity: 1.0, width: 0.9, turn: 1.0, waves: 5, bonus: 1.1 },
    { title: 'Emerald Relay Siege', subtitle: 'Communications ring overrun by swarm carrier pods', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.1, hazard: 1.05, gravity: 1.0, width: 1.0, turn: 0.85, waves: 4, bonus: 1.25 },
    { title: 'Amethyst Rift', subtitle: 'Deep-space anomaly filled with flanking stealth darts', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.24, hazard: 1.28, gravity: 0.95, width: 0.94, turn: 1.15, waves: 5, bonus: 1.2 },
    { title: 'Gilded Dreadnought', subtitle: 'Broadside strike along a golden orbital cruiser hull', difficulty: 4, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.2, hazard: 1.3, gravity: 1.0, width: 0.92, turn: 1.05, waves: 6, bonus: 1.3 },
    { title: 'Rose Pulsar Gauntlet', subtitle: 'High-tempo beam corridor demanding tight barrel rolls', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.32, gravity: 1.0, width: 0.9, turn: 1.2, waves: 6, bonus: 1.2 },
    { title: 'Jade Horizon Sweep', subtitle: 'Atmospheric skim above monolithic ocean defense spires', difficulty: 3, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.18, hazard: 1.15, gravity: 1.0, width: 1.02, turn: 0.95, waves: 5, bonus: 1.15 },
    { title: 'Omega Citadel Finale', subtitle: 'Elite command fortress with rapid-cycle boss cores', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.36, hazard: 1.45, gravity: 1.0, width: 0.88, turn: 1.3, waves: 6, bonus: 1.4 },
  ],
  'kinetic-labyrinth': [
    { title: 'Atelier Slate Table', subtitle: 'Balanced obsidian gallery board with brass corner rails', difficulty: 1, palette: PALETTES.brassAtelier, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.8, gravity: 1.0, width: 1.0, turn: 0.7, waves: 3, bonus: 1.1 },
    { title: 'Cobalt Pendulum', subtitle: 'Sweeping magnetic bumpers across a split steel deck', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.05, hazard: 0.95, gravity: 1.05, width: 0.96, turn: 0.85, waves: 3, bonus: 1.1 },
    { title: 'Amber Vault Terrace', subtitle: 'Stepped architectural maze with recessed void cutouts', difficulty: 2, palette: PALETTES.obsidianAmber, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.08, hazard: 1.0, gravity: 1.0, width: 0.94, turn: 0.9, waves: 4, bonus: 1.15 },
    { title: 'Ceramic Ice Rink', subtitle: 'Ultra-low drag porcelain labyrinth demanding soft touches', difficulty: 3, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.15, hazard: 1.05, gravity: 0.88, width: 0.98, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Crimson Piston Grid', subtitle: 'Rhythmic sliding blocks and high-impulse bumper pillars', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.14, hazard: 1.18, gravity: 1.1, width: 0.9, turn: 1.0, waves: 4, bonus: 1.1 },
    { title: 'Emerald Cloister', subtitle: 'Concentric courtyard rings connected by narrow bridges', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.04, hazard: 0.95, gravity: 1.0, width: 0.92, turn: 0.85, waves: 3, bonus: 1.25 },
    { title: 'Solar Sundial', subtitle: 'Radial sandstone disc with orbiting bronze sweep arms', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.16, hazard: 1.15, gravity: 1.05, width: 0.95, turn: 1.05, waves: 4, bonus: 1.2 },
    { title: 'Amethyst Gyro', subtitle: 'Dual-axis counter-rotating hazards around a central core', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.22, hazard: 1.26, gravity: 0.95, width: 0.88, turn: 1.2, waves: 5, bonus: 1.25 },
    { title: 'Rose Escapement', subtitle: 'Watchmaker precision grid with rhythmic oscillating gates', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'overhead', speed: 1.24, hazard: 1.3, gravity: 1.08, width: 0.86, turn: 1.15, waves: 5, bonus: 1.2 },
    { title: 'Jade Cantilever', subtitle: 'Minimalist suspended walkways with tight edge clearance', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.26, hazard: 1.28, gravity: 1.02, width: 0.84, turn: 1.25, waves: 5, bonus: 1.3 },
    { title: 'Chronometer Master', subtitle: 'Grandmaster labyrinth combining moving gates and high gravity', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.34, hazard: 1.4, gravity: 1.18, width: 0.82, turn: 1.35, waves: 6, bonus: 1.4 },
  ],
  'aegis-bastion': [
    { title: 'Castle Siege Artillery', subtitle: 'Highland citadel defense with PlayCanvas Catapults, marching Knights & Boss Dragon', difficulty: 1, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.7, waves: 5, bonus: 1.15 },
    { title: 'Obsidian Citadel', subtitle: 'Fortified central nexus flanked by crossfire chokepoints', difficulty: 2, palette: PALETTES.obsidianAmber, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.05, hazard: 0.95, gravity: 1.0, width: 1.0, turn: 0.85, waves: 6, bonus: 1.1 },
    { title: 'Cobalt Causeway', subtitle: 'Rapid hover-scout lane demanding early Cryo slows', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.15, hazard: 1.0, gravity: 1.0, width: 0.95, turn: 0.8, waves: 6, bonus: 1.1 },
    { title: 'Crimson Foundry Gate', subtitle: 'Armored siege walkers marching across a split iron floor', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.05, hazard: 1.18, gravity: 1.0, width: 1.0, turn: 0.9, waves: 7, bonus: 1.2 },
    { title: 'Glacier Outpost', subtitle: 'Open crystalline plateau with long-range railgun sightlines', difficulty: 2, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.1, hazard: 1.02, gravity: 1.0, width: 1.05, turn: 0.85, waves: 6, bonus: 1.2 },
    { title: 'Solaris Redoubt', subtitle: 'Tight canyon hairpin built for splash-damage mortars', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.12, hazard: 1.15, gravity: 1.0, width: 0.92, turn: 1.05, waves: 7, bonus: 1.15 },
    { title: 'Amethyst Spire', subtitle: 'High-shielded prism waves requiring beam focus fire', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.18, hazard: 1.26, gravity: 1.0, width: 0.95, turn: 1.1, waves: 8, bonus: 1.25 },
    { title: 'Brass Bulwark', subtitle: 'Compact clockwork fortress with high-yield kill zones', difficulty: 3, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'overhead', speed: 1.14, hazard: 1.2, gravity: 1.0, width: 0.94, turn: 1.0, waves: 7, bonus: 1.2 },
    { title: 'Rose Meridian', subtitle: 'Fast-tempo twin-turn corridor with alternating bosses', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.22, hazard: 1.3, gravity: 1.0, width: 0.9, turn: 1.2, waves: 8, bonus: 1.3 },
    { title: 'Jade Bastion IX', subtitle: 'Minimalist water-gate approach with relentless drone swarms', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.25, hazard: 1.32, gravity: 1.0, width: 0.92, turn: 1.15, waves: 8, bonus: 1.25 },
    { title: 'Volt Omega Defense', subtitle: 'Ultimate 10-wave command siege with heavy juggernauts', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.3, hazard: 1.45, gravity: 1.0, width: 0.9, turn: 1.25, waves: 10, bonus: 1.4 },
  ],
  'apex-strider': [
    { title: 'Amber Skybridge', subtitle: 'Wide suspended obsidian slabs with generous jump rhythms', difficulty: 1, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.08, turn: 0.7, waves: 3, bonus: 1.1 },
    { title: 'Solar Monolith Steps', subtitle: 'Rising sandstone terraces with high-arc jump boosters', difficulty: 2, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.08, hazard: 0.95, gravity: 0.95, width: 1.0, turn: 0.85, waves: 3, bonus: 1.15 },
    { title: 'Cobalt Skylines', subtitle: 'Shifting steel girders high above a nocturnal cloud deck', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.12, hazard: 1.0, gravity: 1.0, width: 0.96, turn: 0.9, waves: 4, bonus: 1.1 },
    { title: 'Glacier Spires', subtitle: 'Low-gravity ice platforms with extended air-dash gaps', difficulty: 3, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.15, hazard: 1.08, gravity: 0.82, width: 0.95, turn: 1.0, waves: 4, bonus: 1.25 },
    { title: 'Crimson Catwalk', subtitle: 'Narrow industrial gantries pulsing over a forge chasm', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.18, hazard: 1.15, gravity: 1.06, width: 0.9, turn: 1.05, waves: 4, bonus: 1.15 },
    { title: 'Emerald Hanging Gardens', subtitle: 'Staggered floating terraces with triple-shard bonus arcs', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.1, hazard: 0.96, gravity: 0.96, width: 1.02, turn: 0.85, waves: 3, bonus: 1.3 },
    { title: 'Amethyst Void Walk', subtitle: 'Oscillating dark-glass platforms with pulsing laser hurdles', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.24, hazard: 1.26, gravity: 0.92, width: 0.88, turn: 1.18, waves: 5, bonus: 1.25 },
    { title: 'Brass Aqueduct', subtitle: 'Articulated brass arches combining vertical drops and sprints', difficulty: 3, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.2, hazard: 1.16, gravity: 1.04, width: 0.92, turn: 1.05, waves: 4, bonus: 1.2 },
    { title: 'Rose Horizon Leap', subtitle: 'High-speed air-dash gauntlet over staggered pillars', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.3, gravity: 1.02, width: 0.86, turn: 1.25, waves: 5, bonus: 1.2 },
    { title: 'Jade Cloud Ascent', subtitle: 'Steep ascending blocks with rhythmic lateral shifts', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.26, hazard: 1.28, gravity: 0.94, width: 0.86, turn: 1.2, waves: 5, bonus: 1.3 },
    { title: 'Apex Stratosphere', subtitle: 'Maximum-velocity parkour ribbon for master air-dash control', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.38, hazard: 1.42, gravity: 1.08, width: 0.82, turn: 1.35, waves: 6, bonus: 1.4 },
  ],
  'pulse-corridor': [
    { title: 'Rose Octagon 110', subtitle: 'Clean 110 BPM synth conduit with single-bar rotating gates', difficulty: 1, palette: PALETTES.roseTungsten, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.7, waves: 4, bonus: 1.1 },
    { title: 'Cobalt Syncwave', subtitle: 'Cool tungsten chamber with alternating twin-blade shutters', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.1, hazard: 0.95, gravity: 1.0, width: 1.0, turn: 0.85, waves: 4, bonus: 1.15 },
    { title: 'Amber Bassline', subtitle: 'Warm architectural vault pulsing to deep sub-bass rings', difficulty: 2, palette: PALETTES.obsidianAmber, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.14, hazard: 1.0, gravity: 1.0, width: 1.0, turn: 0.9, waves: 4, bonus: 1.2 },
    { title: 'Amethyst Helix', subtitle: 'Twisting 8-lane vortex with spiral phase-gate sequences', difficulty: 3, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.15, gravity: 1.0, width: 1.0, turn: 1.1, waves: 5, bonus: 1.2 },
    { title: 'Crimson Overdrive', subtitle: 'High-energy percussion tunnel with rapid half-ring sweeps', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.24, hazard: 1.2, gravity: 1.0, width: 1.0, turn: 1.05, waves: 5, bonus: 1.15 },
    { title: 'Emerald Resonance', subtitle: 'Harmonic conduit packed with golden streak rings', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.12, hazard: 0.96, gravity: 1.0, width: 1.0, turn: 0.85, waves: 4, bonus: 1.35 },
    { title: 'Glacier Harmonics', subtitle: 'Crystalline prism tunnel with double-step rotation beats', difficulty: 3, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.22, hazard: 1.18, gravity: 1.0, width: 1.0, turn: 1.15, waves: 5, bonus: 1.2 },
    { title: 'Solar Metronome', subtitle: 'Relentless precision ring gates at 136 BPM tempo', difficulty: 4, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.28, gravity: 1.0, width: 1.0, turn: 1.2, waves: 5, bonus: 1.25 },
    { title: 'Brass Counterpoint', subtitle: 'Counter-rotating inner and outer barriers demanding instant flips', difficulty: 4, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.3, hazard: 1.32, gravity: 1.0, width: 1.0, turn: 1.25, waves: 6, bonus: 1.25 },
    { title: 'Jade Phase Shift', subtitle: 'Tight aperture shutters alternating with triple bonus lanes', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.34, hazard: 1.35, gravity: 1.0, width: 1.0, turn: 1.3, waves: 6, bonus: 1.3 },
    { title: 'Volt Hyper-Conduit', subtitle: 'Maximum-tempo reflex tunnel pushing 160 BPM flow state', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.44, hazard: 1.45, gravity: 1.0, width: 1.0, turn: 1.4, waves: 6, bonus: 1.45 },
  ],
  'iron-crucible': [
    { title: 'Lab Crucible Rover', subtitle: 'PlayCanvas Sci-Fi Laboratory arena with Mars Curiosity Rover, Robot Arm, Turbofan & Portal waves', difficulty: 1, palette: PALETTES.crimsonForge, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.8, waves: 4, bonus: 1.1 },
    { title: 'Obsidian Bunker', subtitle: 'Close-quarters fortified floor with bank-shot alleys', difficulty: 2, palette: PALETTES.obsidianAmber, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.06, hazard: 0.96, gravity: 1.0, width: 0.95, turn: 0.9, waves: 5, bonus: 1.1 },
    { title: 'Cobalt Reactor Deck', subtitle: 'Open steel floor patrolled by fast flanking scout tanks', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.12, hazard: 1.02, gravity: 1.0, width: 1.05, turn: 0.95, waves: 5, bonus: 1.15 },
    { title: 'Solaris Proving Ground', subtitle: 'Heavy artillery monoliths with wide laser-sight telegraphs', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.1, hazard: 1.15, gravity: 1.0, width: 1.0, turn: 1.0, waves: 6, bonus: 1.2 },
    { title: 'Glacier Foundry', subtitle: 'Polished tactical plate with rapid-fire twin-turret drones', difficulty: 3, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.16, hazard: 1.18, gravity: 1.0, width: 1.02, turn: 1.05, waves: 6, bonus: 1.2 },
    { title: 'Emerald Garrison', subtitle: 'Cross-shaped trench cover designed for shock-dash ambushes', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.08, hazard: 1.0, gravity: 1.0, width: 0.98, turn: 0.9, waves: 5, bonus: 1.25 },
    { title: 'Amethyst Prism Ring', subtitle: 'Circular monolith ring with crisscrossing sniper beams', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.22, hazard: 1.28, gravity: 1.0, width: 0.96, turn: 1.15, waves: 7, bonus: 1.25 },
    { title: 'Brass Armory', subtitle: 'Dense machined pillars favoring close-range burst fire', difficulty: 3, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.16, hazard: 1.22, gravity: 1.0, width: 0.92, turn: 1.1, waves: 6, bonus: 1.2 },
    { title: 'Rose Killbox', subtitle: 'High-cadence hunter squads converging from four gates', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'overhead', speed: 1.24, hazard: 1.32, gravity: 1.0, width: 0.94, turn: 1.2, waves: 7, bonus: 1.3 },
    { title: 'Jade Bastion Pit', subtitle: 'Multi-pillar gauntlet with armored command-tank mini-bosses', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.26, hazard: 1.35, gravity: 1.0, width: 0.96, turn: 1.2, waves: 8, bonus: 1.3 },
    { title: 'Iron Apex Gauntlet', subtitle: 'Relentless elite mech waves inside a shrinking hazard ring', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.34, hazard: 1.46, gravity: 1.0, width: 0.94, turn: 1.3, waves: 9, bonus: 1.45 },
  ],
  'thermals-wings': [
    { title: 'Glacier Thermals', subtitle: 'Serene alpine valley lined with wide luminous altitude rings', difficulty: 1, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.0, hazard: 0.8, gravity: 0.9, width: 1.1, turn: 0.75, waves: 3, bonus: 1.15 },
    { title: 'Amber Gorge Glider', subtitle: 'Warm sandstone pillars bridged by golden ring chains', difficulty: 2, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.08, hazard: 0.95, gravity: 0.95, width: 1.02, turn: 0.9, waves: 3, bonus: 1.15 },
    { title: 'Cobalt Archipelago', subtitle: 'Sweeping ocean monoliths with strong vertical updraft columns', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.12, hazard: 1.0, gravity: 0.92, width: 1.0, turn: 0.9, waves: 4, bonus: 1.2 },
    { title: 'Obsidian Cloud Deck', subtitle: 'Night-flight slalom between illuminated architectural towers', difficulty: 3, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.18, hazard: 1.12, gravity: 1.0, width: 0.96, turn: 1.0, waves: 4, bonus: 1.2 },
    { title: 'Emerald Canopy Dive', subtitle: 'Low-altitude canyon weave through emerald pillar clusters', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.14, hazard: 1.04, gravity: 0.96, width: 0.98, turn: 0.95, waves: 4, bonus: 1.25 },
    { title: 'Crimson Caldera', subtitle: 'Superheated thermal chimneys accelerating glider climb rate', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.22, hazard: 1.18, gravity: 1.02, width: 0.92, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Amethyst Stratosphere', subtitle: 'High-altitude twilight corridor with staggered ring spirals', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.26, hazard: 1.26, gravity: 0.88, width: 0.9, turn: 1.2, waves: 5, bonus: 1.25 },
    { title: 'Brass Wind Tunnel', subtitle: 'Architectural sky-arches engineered for razor-close banks', difficulty: 3, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.2, hazard: 1.16, gravity: 0.98, width: 0.94, turn: 1.05, waves: 4, bonus: 1.2 },
    { title: 'Rose Dusk Slalom', subtitle: 'Tight alternating valley gates under warm twilight fog', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.28, hazard: 1.3, gravity: 1.0, width: 0.88, turn: 1.22, waves: 5, bonus: 1.3 },
    { title: 'Jade Skyway', subtitle: 'Precision multi-tier arches testing pitch-and-roll mastery', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.3, hazard: 1.32, gravity: 0.96, width: 0.86, turn: 1.25, waves: 5, bonus: 1.3 },
    { title: 'Mach Jetstream', subtitle: 'Supersonic wing-suit slalom through dense monolith canyons', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.42, hazard: 1.42, gravity: 1.05, width: 0.84, turn: 1.35, waves: 6, bonus: 1.45 },
  ],
  'prism-cascade': [
    { title: 'Atelier Classic Table', subtitle: 'Balanced obsidian pinball deck with three amber pop-bumpers', difficulty: 1, palette: PALETTES.amethystPulse, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.0, turn: 0.8, waves: 3, bonus: 1.15 },
    { title: 'Brass Turbine Deck', subtitle: 'High-rebound machined gold bumpers with upper spinner lane', difficulty: 2, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.06, hazard: 0.95, gravity: 1.04, width: 1.0, turn: 0.9, waves: 3, bonus: 1.2 },
    { title: 'Cobalt Reactor Pinball', subtitle: 'Magnetic slingshots and rapid-combo bank targets', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'dynamic', speed: 1.1, hazard: 1.0, gravity: 1.08, width: 0.98, turn: 0.95, waves: 4, bonus: 1.15 },
    { title: 'Crimson Furnace Table', subtitle: 'Steep-pitch arcade table with blazing bumper multipliers', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'standard', speed: 1.15, hazard: 1.14, gravity: 1.16, width: 0.96, turn: 1.05, waves: 4, bonus: 1.25 },
    { title: 'Glacier Crystal Board', subtitle: 'Fast ceramic playfield with diamond-clustered rebound rings', difficulty: 2, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.12, hazard: 1.02, gravity: 0.96, width: 1.02, turn: 0.9, waves: 4, bonus: 1.25 },
    { title: 'Emerald Jackpot Vault', subtitle: 'Generous bumper orchard tuned for massive chain multipliers', difficulty: 2, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.08, hazard: 0.95, gravity: 1.02, width: 1.04, turn: 0.85, waves: 4, bonus: 1.35 },
    { title: 'Solaris Striker', subtitle: 'Twin kinetic kickers launching spheres through upper arches', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.16, hazard: 1.18, gravity: 1.14, width: 0.96, turn: 1.1, waves: 4, bonus: 1.2 },
    { title: 'Obsidian Midnight Table', subtitle: 'Low-light studio table where hit bumpers ignite warm halos', difficulty: 3, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.18, hazard: 1.2, gravity: 1.12, width: 0.95, turn: 1.1, waves: 5, bonus: 1.25 },
    { title: 'Rose Hyper-Flipper', subtitle: 'High-velocity rebound pins with aggressive center drain guard', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.24, hazard: 1.28, gravity: 1.22, width: 0.94, turn: 1.2, waves: 5, bonus: 1.3 },
    { title: 'Jade Cascade', subtitle: 'Five-bumper staggered matrix rewarding crisp flipper timing', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.26, hazard: 1.3, gravity: 1.2, width: 0.94, turn: 1.2, waves: 5, bonus: 1.3 },
    { title: 'Volt Grand Championship', subtitle: 'Tournament-steep carbon playfield with electric score surges', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.34, hazard: 1.4, gravity: 1.3, width: 0.92, turn: 1.3, waves: 6, bonus: 1.45 },
  ],
  'monolith-forge': [
    { title: 'Obsidian Spire', subtitle: 'Architectural slab stacker with crisp magnetic snap tolerances', difficulty: 1, palette: PALETTES.obsidianAmber, materialPreset: 'obsidian-matte', lightingPreset: 'atelier-warm', cameraPreset: 'standard', speed: 1.0, hazard: 0.85, gravity: 1.0, width: 1.08, turn: 0.8, waves: 4, bonus: 1.1 },
    { title: 'Brass Obelisk', subtitle: 'Warm brushed-gold blocks ascending on alternating X/Z axes', difficulty: 2, palette: PALETTES.brassAtelier, materialPreset: 'anodized-gold', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.08, hazard: 0.95, gravity: 1.0, width: 1.02, turn: 0.9, waves: 4, bonus: 1.15 },
    { title: 'Cobalt Skyscraper', subtitle: 'Brushed titanium beams with accelerating pendulum cadence', difficulty: 2, palette: PALETTES.cobaltSteel, materialPreset: 'brushed-titanium', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.14, hazard: 1.0, gravity: 1.0, width: 1.0, turn: 0.95, waves: 4, bonus: 1.15 },
    { title: 'Ceramic Pagoda', subtitle: 'Glossy white-ice monolith slices with harmonic combo chimes', difficulty: 2, palette: PALETTES.platinumIce, materialPreset: 'ceramic-gloss', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.12, hazard: 1.02, gravity: 1.0, width: 1.04, turn: 0.9, waves: 4, bonus: 1.25 },
    { title: 'Crimson Kiln Tower', subtitle: 'Rapid-tempo foundry slabs tightening with every fifth floor', difficulty: 3, palette: PALETTES.crimsonForge, materialPreset: 'carbon-grid', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.2, hazard: 1.15, gravity: 1.0, width: 0.96, turn: 1.05, waves: 5, bonus: 1.2 },
    { title: 'Emerald Ziggurat', subtitle: 'Wide terraced foundation built for long perfect-drop streaks', difficulty: 1, palette: PALETTES.emeraldVault, materialPreset: 'obsidian-matte', lightingPreset: 'tungsten-cool', cameraPreset: 'standard', speed: 1.05, hazard: 0.9, gravity: 1.0, width: 1.1, turn: 0.85, waves: 4, bonus: 1.3 },
    { title: 'Solaris Sun Pillar', subtitle: 'Sandstone and gold layers with variable speed oscillations', difficulty: 3, palette: PALETTES.solarSandstone, materialPreset: 'anodized-gold', lightingPreset: 'solar-forge', cameraPreset: 'dynamic', speed: 1.22, hazard: 1.18, gravity: 1.0, width: 0.95, turn: 1.1, waves: 5, bonus: 1.2 },
    { title: 'Amethyst Prism Tower', subtitle: 'Tight-tolerance crystal slabs that expand on 5x perfect streaks', difficulty: 4, palette: PALETTES.amethystPulse, materialPreset: 'ceramic-gloss', lightingPreset: 'deep-eclipse', cameraPreset: 'standard', speed: 1.26, hazard: 1.26, gravity: 1.0, width: 0.92, turn: 1.18, waves: 5, bonus: 1.3 },
    { title: 'Rose Needle', subtitle: 'Slender vertical column demanding razor-sharp one-tap timing', difficulty: 4, palette: PALETTES.roseTungsten, materialPreset: 'brushed-titanium', lightingPreset: 'deep-eclipse', cameraPreset: 'dynamic', speed: 1.3, hazard: 1.3, gravity: 1.0, width: 0.88, turn: 1.25, waves: 6, bonus: 1.3 },
    { title: 'Jade Totem', subtitle: 'Rhythmic alternating shifts with shifting camera orbit angles', difficulty: 4, palette: PALETTES.jadeMonolith, materialPreset: 'carbon-grid', lightingPreset: 'tungsten-cool', cameraPreset: 'overhead', speed: 1.32, hazard: 1.34, gravity: 1.0, width: 0.88, turn: 1.25, waves: 6, bonus: 1.35 },
    { title: 'Atelier Zenith', subtitle: 'Master architectural challenge at elite sweep velocity', difficulty: 5, palette: PALETTES.graphiteVolt, materialPreset: 'carbon-grid', lightingPreset: 'atelier-warm', cameraPreset: 'dynamic', speed: 1.42, hazard: 1.44, gravity: 1.0, width: 0.84, turn: 1.35, waves: 6, bonus: 1.5 },
  ],
};

const CONTROL_COPY: Partial<
  Record<
    EngineId,
    {
      controlHint: string;
      mobileHint: string;
      primaryLabel: string;
      secondaryLabel: string;
      baseStars: [number, number, number];
    }
  >
> = {
  'velocity-drift': {
    controlHint: 'A/D or Arrows Steer · Space Boost · Shift Drift · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Boost & Drift',
    primaryLabel: 'Boost',
    secondaryLabel: 'Drift',
    baseStars: [1200, 2800, 5000],
  },
  'starfall-vanguard': {
    controlHint: 'WASD Move · Space Fire · Shift Barrel Roll · Esc Pause',
    mobileHint: 'Thumbstick Fly · Right Fire & Roll',
    primaryLabel: 'Fire',
    secondaryLabel: 'Roll',
    baseStars: [900, 2200, 4200],
  },
  'kinetic-labyrinth': {
    controlHint: 'WASD Tilt / Roll · Space Hop · Shift Brake · Esc Pause',
    mobileHint: 'Thumbstick Roll · Right Hop & Brake',
    primaryLabel: 'Hop',
    secondaryLabel: 'Brake',
    baseStars: [800, 1800, 3400],
  },
  'aegis-bastion': {
    controlHint: 'Click / Tap Hex Pads to Build & Upgrade · Space Pulse · Esc Pause',
    mobileHint: 'Tap Hex Pads to Deploy · Right Overdrive Pulse',
    primaryLabel: 'Pulse',
    secondaryLabel: 'Cycle',
    baseStars: [1000, 2400, 4500],
  },
  'apex-strider': {
    controlHint: 'A/D Move · Space Jump · Shift Air Dash · Esc Pause',
    mobileHint: 'Thumbstick Steer · Right Jump & Air Dash',
    primaryLabel: 'Jump',
    secondaryLabel: 'Dash',
    baseStars: [900, 2100, 3800],
  },
  'pulse-corridor': {
    controlHint: 'A/D or Left/Right Rotate Tunnel · Space Phase Boost · Esc Pause',
    mobileHint: 'Thumbstick / Left-Right Rotate · Right Phase',
    primaryLabel: 'Phase',
    secondaryLabel: 'Flip',
    baseStars: [1100, 2600, 4800],
  },
  'iron-crucible': {
    controlHint: 'WASD Drive · Space / Click Fire · Shift Shock Dash · Esc Pause',
    mobileHint: 'Thumbstick Drive · Right Fire & Dash',
    primaryLabel: 'Fire',
    secondaryLabel: 'Dash',
    baseStars: [1000, 2400, 4400],
  },
  'thermals-wings': {
    controlHint: 'WASD Bank & Pitch · Space Thermal Boost · Shift Air Brake · Esc Pause',
    mobileHint: 'Thumbstick Bank & Pitch · Right Boost & Brake',
    primaryLabel: 'Boost',
    secondaryLabel: 'Flare',
    baseStars: [1000, 2500, 4600],
  },
  'prism-cascade': {
    controlHint: 'A / Left Flipper · D / Right Flipper · Space Plunger · Esc Pause',
    mobileHint: 'Left & Right Transparent Flippers · Launch',
    primaryLabel: 'Right',
    secondaryLabel: 'Left',
    baseStars: [1200, 3000, 5600],
  },
  'monolith-forge': {
    controlHint: 'Space / Click / Tap anywhere to Lock Slab · Esc Pause',
    mobileHint: 'Tap Screen or Right Button to Lock Slab',
    primaryLabel: 'Lock',
    secondaryLabel: 'Focus',
    baseStars: [700, 1600, 3200],
  },
};

export const GAME_TEMPLATES: GameTemplate[] = (() => {
  const expanded = buildExpandedTemplates(1);
  const list: GameTemplate[] = [...expanded];
  let index = list.length + 1;

  for (const engine of CLASSIC_ENGINE_CATALOG) {
    const seeds = (RAW_TEMPLATES[engine.id] ?? []).slice(0, 1);
    const copy = CONTROL_COPY[engine.id];
    if (!copy) continue;
    seeds.forEach((seed, variantIdx) => {
      const slug = seed.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const diffMult = 0.85 + seed.difficulty * 0.14;
      list.push({
        id: `${engine.id}--${slug}`,
        index,
        title: seed.title,
        subtitle: seed.subtitle,
        artCue: `${engine.name} 3D flagship action scene: ${seed.title}, ${seed.subtitle}`,
        dimension: '3D',
        engineId: engine.id,
        engineName: engine.name,
        difficulty: seed.difficulty,
        controlProfile: engine.controlProfile,
        controlHint: copy.controlHint,
        mobileHint: copy.mobileHint,
        primaryActionLabel: copy.primaryLabel,
        secondaryActionLabel: copy.secondaryLabel,
        starThresholds: [
          Math.round((copy.baseStars[0] * diffMult) / 50) * 50,
          Math.round((copy.baseStars[1] * diffMult) / 50) * 50,
          Math.round((copy.baseStars[2] * diffMult) / 50) * 50,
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
})();

export const TEMPLATE_BY_ID: Record<string, GameTemplate> = Object.fromEntries(
  GAME_TEMPLATES.map((t) => [t.id, t])
);

export const ENGINE_BY_ID: Record<EngineId, EngineMeta> = Object.fromEntries(
  ENGINE_CATALOG.map((e) => [e.id, e])
) as Record<EngineId, EngineMeta>;
