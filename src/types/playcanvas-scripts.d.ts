declare module 'playcanvas/scripts/esm/camera-controls.mjs' {
  import type { Script, Vec2, Vec3 } from 'playcanvas';
  export class CameraControls extends Script {
    enableOrbit: boolean;
    enablePan: boolean;
    enableFly: boolean;
    focusPoint: Vec3;
    pitchRange: Vec2;
    zoomRange: Vec2;
    rotateDamping: number;
    moveDamping: number;
    zoomDamping: number;
  }
}

declare module 'playcanvas/scripts/esm/camera-frame.mjs' {
  import type { Script } from 'playcanvas';
  export class CameraFrame extends Script {}
}

declare module 'playcanvas/scripts/esm/first-person-controller.mjs' {
  import type { Script } from 'playcanvas';
  export class FirstPersonController extends Script {}
}

declare module 'playcanvas/scripts/esm/third-person-controller.mjs' {
  import type { Script } from 'playcanvas';
  export class ThirdPersonController extends Script {}
}

declare module 'playcanvas/scripts/esm/grid.mjs' {
  import type { Script } from 'playcanvas';
  export class Grid extends Script {
    resolution: number;
  }
}

declare module 'playcanvas/scripts/esm/auto-exposure.mjs' {
  import type { Script } from 'playcanvas';
  export class AutoExposureEffectScript extends Script {}
}

declare module 'playcanvas/scripts/esm/smaa.mjs' {
  import type { Script } from 'playcanvas';
  export class SmaaEffectScript extends Script {}
}

declare module 'playcanvas/scripts/esm/dynamic-sky.mjs' {
  import type { Script } from 'playcanvas';
  export class DynamicSkyEffectScript extends Script {}
}

declare module 'playcanvas/scripts/esm/sky/procedural-sky.mjs' {
  import type { Script } from 'playcanvas';
  export class ProceduralSky extends Script {}
}

declare module 'playcanvas/scripts/esm/water.mjs' {
  import type { Script } from 'playcanvas';
  export class Water extends Script {}
}

declare module 'playcanvas/scripts/esm/blurred-planar-reflection.mjs' {
  import type { Script } from 'playcanvas';
  export class BlurredPlanarReflection extends Script {}
}

declare module 'playcanvas/scripts/esm/planar-renderer.mjs' {
  import type { Script } from 'playcanvas';
  export class PlanarRenderer extends Script {}
}

declare module 'playcanvas/scripts/esm/shadow-catcher.mjs' {
  import type { Script, Vec3 } from 'playcanvas';
  export class ShadowCatcher extends Script {
    scale: Vec3;
    intensity: number;
  }
}

declare module 'playcanvas/scripts/esm/lens-flare.mjs' {
  import type { Script } from 'playcanvas';
  export class LensFlareEffectScript extends Script {}
  export class LensFlareScript extends Script {}
}

declare module 'playcanvas/scripts/esm/annotations.mjs' {
  import type { Script } from 'playcanvas';
  export class AnnotationManager extends Script {}
  export class Annotation extends Script {}
}

declare module 'playcanvas/scripts/esm/gsplat/reveal-radial.mjs' {
  import type { Color, Script, Vec3 } from 'playcanvas';
  export class GSplatRevealRadial extends Script {
    center: Vec3;
    speed: number;
    acceleration: number;
    delay: number;
    dotTint: Color;
    waveTint: Color;
    oscillationIntensity: number;
    endRadius: number;
  }
}

declare module 'playcanvas/scripts/esm/gsplat/reveal-rain.mjs' {
  import type { Script } from 'playcanvas';
  export class GSplatRevealRain extends Script {}
}

declare module 'playcanvas/scripts/esm/gsplat/reveal-grid-eruption.mjs' {
  import type { Script } from 'playcanvas';
  export class GSplatRevealGridEruption extends Script {}
}

declare module 'playcanvas/scripts/esm/gsplat/gsplat-relighting.mjs' {
  import type { Script } from 'playcanvas';
  export class GSplatRelighting extends Script {}
}

declare module 'playcanvas/scripts/esm/gsplat/gsplat-weather.mjs' {
  import type { Script } from 'playcanvas';
  export class GSplatWeather extends Script {}
}

declare module 'playcanvas/scripts/esm/xr/xr-session.mjs' {
  import type { Script } from 'playcanvas';
  export class XrSession extends Script {}
}

declare module 'playcanvas/scripts/esm/xr/xr-controllers.mjs' {
  import type { Script } from 'playcanvas';
  export class XrControllers extends Script {}
}

declare module 'playcanvas/scripts/esm/xr/xr-navigation.mjs' {
  import type { Script } from 'playcanvas';
  export class XrNavigation extends Script {}
}

declare module 'playcanvas/scripts/esm/xr/xr-manipulation.mjs' {
  import type { Script } from 'playcanvas';
  export class XrManipulation extends Script {}
}
