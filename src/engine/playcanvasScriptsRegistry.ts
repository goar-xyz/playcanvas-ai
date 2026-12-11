import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { FirstPersonController } from 'playcanvas/scripts/esm/first-person-controller.mjs';
import { ThirdPersonController } from 'playcanvas/scripts/esm/third-person-controller.mjs';
import { Grid } from 'playcanvas/scripts/esm/grid.mjs';
import { AutoExposureEffectScript } from 'playcanvas/scripts/esm/auto-exposure.mjs';
import { SmaaEffectScript } from 'playcanvas/scripts/esm/smaa.mjs';
import { DynamicSkyEffectScript } from 'playcanvas/scripts/esm/dynamic-sky.mjs';
import { ProceduralSky } from 'playcanvas/scripts/esm/sky/procedural-sky.mjs';
import { Water } from 'playcanvas/scripts/esm/water.mjs';
import { BlurredPlanarReflection } from 'playcanvas/scripts/esm/blurred-planar-reflection.mjs';
import { ShadowCatcher } from 'playcanvas/scripts/esm/shadow-catcher.mjs';
import { LensFlareEffectScript, LensFlareScript } from 'playcanvas/scripts/esm/lens-flare.mjs';
import { Annotation, AnnotationManager } from 'playcanvas/scripts/esm/annotations.mjs';
import { GSplatRevealRadial } from 'playcanvas/scripts/esm/gsplat/reveal-radial.mjs';
import { GSplatRevealRain } from 'playcanvas/scripts/esm/gsplat/reveal-rain.mjs';
import { GSplatRevealGridEruption } from 'playcanvas/scripts/esm/gsplat/reveal-grid-eruption.mjs';
import { GSplatRelighting } from 'playcanvas/scripts/esm/gsplat/gsplat-relighting.mjs';
import { GSplatWeather } from 'playcanvas/scripts/esm/gsplat/gsplat-weather.mjs';
import { XrSession } from 'playcanvas/scripts/esm/xr/xr-session.mjs';
import { XrControllers } from 'playcanvas/scripts/esm/xr/xr-controllers.mjs';
import { XrNavigation } from 'playcanvas/scripts/esm/xr/xr-navigation.mjs';
import { XrManipulation } from 'playcanvas/scripts/esm/xr/xr-manipulation.mjs';

export interface PlayCanvasOfficialScriptEntry {
  id: string;
  name: string;
  category: 'camera' | 'rendering' | 'environment' | 'gsplat' | 'character' | 'xr';
  modulePath: string;
  scriptClass: typeof pc.Script;
  liveToggleable?: boolean;
  description: string;
}

/**
 * Full official PlayCanvas Engine v2 ESM Script Suite bundled from `playcanvas/scripts/esm/*`.
 */
export const PLAYCANVAS_OFFICIAL_ESM_SCRIPTS: PlayCanvasOfficialScriptEntry[] = [
  {
    id: 'pc-script-grid',
    name: 'World Infinite Reference Grid',
    category: 'environment',
    modulePath: 'playcanvas/scripts/esm/grid.mjs',
    scriptClass: Grid,
    liveToggleable: true,
    description: 'Official PlayCanvas infinite shader reference grid on the XZ ground plane.',
  },
  {
    id: 'pc-script-dynamic-sky',
    name: 'Dynamic Procedural Sky & Clouds',
    category: 'environment',
    modulePath: 'playcanvas/scripts/esm/dynamic-sky.mjs',
    scriptClass: DynamicSkyEffectScript,
    liveToggleable: true,
    description: 'Real-time PlayCanvas atmospheric scattering, sun disc, volumetric clouds, and dynamic IBL.',
  },
  {
    id: 'pc-script-procedural-sky',
    name: 'Physical Atmospheric Sky',
    category: 'environment',
    modulePath: 'playcanvas/scripts/esm/sky/procedural-sky.mjs',
    scriptClass: ProceduralSky,
    liveToggleable: true,
    description: 'Physically based Rayleigh/Mie procedural sky dome generator.',
  },
  {
    id: 'pc-script-auto-exposure',
    name: 'Histogram Auto-Exposure',
    category: 'rendering',
    modulePath: 'playcanvas/scripts/esm/auto-exposure.mjs',
    scriptClass: AutoExposureEffectScript,
    liveToggleable: true,
    description: 'Automatic luminance adaptation script adjusting camera HDR exposure dynamically.',
  },
  {
    id: 'pc-script-smaa',
    name: 'SMAA Subpixel Anti-Aliasing',
    category: 'rendering',
    modulePath: 'playcanvas/scripts/esm/smaa.mjs',
    scriptClass: SmaaEffectScript,
    liveToggleable: true,
    description: 'Enhanced Subpixel Morphological Anti-Aliasing camera post-effect.',
  },
  {
    id: 'pc-script-water',
    name: 'Planar Caustics & Water Surface',
    category: 'environment',
    modulePath: 'playcanvas/scripts/esm/water.mjs',
    scriptClass: Water,
    description: 'Official PlayCanvas water surface shader with underwater height fog and caustics.',
  },
  {
    id: 'pc-script-planar-reflection',
    name: 'Blurred Planar Mirror Reflection',
    category: 'rendering',
    modulePath: 'playcanvas/scripts/esm/blurred-planar-reflection.mjs',
    scriptClass: BlurredPlanarReflection,
    description: 'Real-time blurred mirror floor reflections for automotive showrooms and courts.',
  },
  {
    id: 'pc-script-shadow-catcher',
    name: 'AR/Studio Shadow Catcher',
    category: 'rendering',
    modulePath: 'playcanvas/scripts/esm/shadow-catcher.mjs',
    scriptClass: ShadowCatcher,
    liveToggleable: true,
    description: 'Transparent studio ground plane that catches soft directional contact shadows.',
  },
  {
    id: 'pc-script-lens-flare',
    name: 'Anamorphic Optical Lens Flare',
    category: 'rendering',
    modulePath: 'playcanvas/scripts/esm/lens-flare.mjs',
    scriptClass: LensFlareEffectScript,
    liveToggleable: true,
    description: 'Multi-element optical lens flare camera effect reacting to bright light sources.',
  },
  {
    id: 'pc-script-camera-controls',
    name: 'Orbit / Pan / Fly CameraControls',
    category: 'camera',
    modulePath: 'playcanvas/scripts/esm/camera-controls.mjs',
    scriptClass: CameraControls,
    description: 'Official PlayCanvas damped multi-touch, mouse, and wheel camera controller.',
  },
  {
    id: 'pc-script-fps-controller',
    name: 'RigidBody First-Person Controller',
    category: 'character',
    modulePath: 'playcanvas/scripts/esm/first-person-controller.mjs',
    scriptClass: FirstPersonController,
    description: 'Official PlayCanvas Ammo.js physics-driven first-person locomotion & mouselook script.',
  },
  {
    id: 'pc-script-tps-controller',
    name: 'RigidBody Third-Person Controller',
    category: 'character',
    modulePath: 'playcanvas/scripts/esm/third-person-controller.mjs',
    scriptClass: ThirdPersonController,
    description: 'Official PlayCanvas spring-arm third-person character locomotion controller.',
  },
  {
    id: 'pc-script-gsplat-radial',
    name: '3D Gaussian Splat Radial Wave Reveal',
    category: 'gsplat',
    modulePath: 'playcanvas/scripts/esm/gsplat/reveal-radial.mjs',
    scriptClass: GSplatRevealRadial,
    description: 'Expanding particle wave shader reveal for PlayCanvas 3D Gaussian Splats.',
  },
  {
    id: 'pc-script-gsplat-rain',
    name: '3D Gaussian Splat Rain Reveal',
    category: 'gsplat',
    modulePath: 'playcanvas/scripts/esm/gsplat/reveal-rain.mjs',
    scriptClass: GSplatRevealRain,
    description: 'Cascading particle rain materialization effect for 3D Gaussian Splats.',
  },
  {
    id: 'pc-script-gsplat-eruption',
    name: '3D Gaussian Splat Grid Eruption',
    category: 'gsplat',
    modulePath: 'playcanvas/scripts/esm/gsplat/reveal-grid-eruption.mjs',
    scriptClass: GSplatRevealGridEruption,
    description: 'Voxel-grid eruption reveal shader for 3D Gaussian Splats.',
  },
  {
    id: 'pc-script-gsplat-relighting',
    name: '3D Gaussian Splat Dynamic Relighting',
    category: 'gsplat',
    modulePath: 'playcanvas/scripts/esm/gsplat/gsplat-relighting.mjs',
    scriptClass: GSplatRelighting,
    description: 'Dynamic scene point/spot light interaction for 3D Gaussian Splats.',
  },
  {
    id: 'pc-script-gsplat-weather',
    name: '3D Gaussian Splat Atmospheric Weather',
    category: 'gsplat',
    modulePath: 'playcanvas/scripts/esm/gsplat/gsplat-weather.mjs',
    scriptClass: GSplatWeather,
    description: 'Snow, rain, and wind particle shader overlay tailored for Gaussian Splat scenes.',
  },
  {
    id: 'pc-script-annotations',
    name: '3D Spatial Hotspot Annotations',
    category: 'environment',
    modulePath: 'playcanvas/scripts/esm/annotations.mjs',
    scriptClass: AnnotationManager,
    description: 'Interactive 3D world-space callout markers for showroom exhibits.',
  },
  {
    id: 'pc-script-xr-session',
    name: 'WebXR VR/AR Session Manager',
    category: 'xr',
    modulePath: 'playcanvas/scripts/esm/xr/xr-session.mjs',
    scriptClass: XrSession,
    description: 'Official PlayCanvas immersive-vr & immersive-ar WebXR session lifecycle script.',
  },
  {
    id: 'pc-script-xr-controllers',
    name: 'WebXR Tracked Motion Controllers',
    category: 'xr',
    modulePath: 'playcanvas/scripts/esm/xr/xr-controllers.mjs',
    scriptClass: XrControllers,
    description: 'Automatic 6DoF WebXR hand and motion controller model tracking.',
  },
  {
    id: 'pc-script-xr-navigation',
    name: 'WebXR Teleport & Snap-Turn Navigation',
    category: 'xr',
    modulePath: 'playcanvas/scripts/esm/xr/xr-navigation.mjs',
    scriptClass: XrNavigation,
    description: 'Comfort locomotion, parabolic teleport arc, and snap rotation for WebXR.',
  },
  {
    id: 'pc-script-xr-manipulation',
    name: 'WebXR Ray & Grab Manipulation',
    category: 'xr',
    modulePath: 'playcanvas/scripts/esm/xr/xr-manipulation.mjs',
    scriptClass: XrManipulation,
    description: 'Direct 6DoF object grabbing and pointer-ray manipulation in WebXR.',
  },
];

export {
  CameraControls,
  FirstPersonController,
  ThirdPersonController,
  Grid,
  AutoExposureEffectScript,
  SmaaEffectScript,
  DynamicSkyEffectScript,
  ProceduralSky,
  Water,
  BlurredPlanarReflection,
  ShadowCatcher,
  LensFlareEffectScript,
  LensFlareScript,
  Annotation,
  AnnotationManager,
  GSplatRevealRadial,
  GSplatRevealRain,
  GSplatRevealGridEruption,
  GSplatRelighting,
  GSplatWeather,
  XrSession,
  XrControllers,
  XrNavigation,
  XrManipulation,
};

/**
 * Attaches PlayCanvas's official radial wave shader reveal onto a 3D Gaussian Splat entity.
 */
export function attachGSplatRadialReveal(entity: pc.Entity, accentHex = '#FACC15'): void {
  try {
    if (!entity.script) {
      entity.addComponent('script');
    }
    const inst = entity.script?.create(GSplatRevealRadial) as GSplatRevealRadial | null;
    if (inst) {
      inst.speed = 3.2;
      inst.acceleration = 2.4;
      inst.delay = 0.25;
      inst.oscillationIntensity = 0.16;
      inst.endRadius = 18;
      if (inst.waveTint) inst.waveTint.fromString(accentHex);
    }
  } catch {
    // Splat still renders cleanly without shader reveal
  }
}
