import * as THREE from 'three';
import type { LightingPresetId } from '../../types/game';

/**
 * Custom WebGL2 GLSL Rayleigh/Mie Atmospheric Sky Dome Shader.
 * Renders horizon haze, crisp sun disc + corona halo, drifting clouds, and eclipse stars.
 */
export function createAtmosphericSky(
  skyHex: string,
  accentHex: string,
  lightingId: LightingPresetId
): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const zenithMap: Record<LightingPresetId, string> = {
    'atelier-warm': '#0A1020',
    'tungsten-cool': '#071426',
    'solar-forge': '#190E1A',
    'deep-eclipse': '#050612',
  };
  const horizonMap: Record<LightingPresetId, string> = {
    'atelier-warm': '#24344E',
    'tungsten-cool': '#173E5C',
    'solar-forge': '#5C2C22',
    'deep-eclipse': '#1B1638',
  };
  const sunMap: Record<LightingPresetId, string> = {
    'atelier-warm': '#FFE4B5',
    'tungsten-cool': '#BAE6FD',
    'solar-forge': '#FB923C',
    'deep-eclipse': '#C084FC',
  };

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(zenithMap[lightingId]).lerp(new THREE.Color(skyHex), 0.35) },
    uHorizonColor: { value: new THREE.Color(horizonMap[lightingId]).lerp(new THREE.Color(accentHex), 0.16) },
    uSunColor: { value: new THREE.Color(sunMap[lightingId]) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.26, -0.85).normalize() },
    uStarIntensity: { value: lightingId === 'deep-eclipse' ? 0.95 : 0.35 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uStarIntensity;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);
        float horizonGlow = pow(1.0 - elev, 3.2);

        vec3 col = mix(uZenithColor, uHorizonColor, horizonGlow);

        // Calibrated Mie solar glow + crisp sun disc (stays within natural HDR range without whiteout glare)
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 12.0) * 0.16;
        col += uSunColor * pow(sunAmt, 110.0) * 0.34;
        col += vec3(1.0, 0.96, 0.88) * smoothstep(0.9988, 0.9997, sunAmt) * 0.65;

        // High-altitude drifting volumetric cloud bands
        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
          float cl = fbm(cloudUv * 2.2);
          float cloudMask = smoothstep(0.48, 0.78, cl) * smoothstep(0.03, 0.25, dir.y) * (1.0 - elev * 0.55);
          vec3 cloudTint = mix(uHorizonColor * 1.05, uSunColor * 0.88, pow(sunAmt, 3.0));
          col = mix(col, cloudTint, cloudMask * 0.36);
        }

        // Subtle crisp starfield near zenith
        if (dir.y > 0.14 && uStarIntensity > 0.05) {
          vec2 starGrid = floor(dir.xz / (dir.y + 0.35) * 165.0);
          float rnd = hash21(starGrid);
          if (rnd > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + rnd * 62.8);
            col += vec3(0.85, 0.92, 1.0) * twinkle * uStarIntensity * smoothstep(0.14, 0.5, dir.y);
          }
        }

        // Ground dark reflection skirt below horizon
        if (dir.y < 0.0) {
          col = mix(uHorizonColor * 0.65, vec3(0.03, 0.04, 0.06), smoothstep(0.0, -0.35, dir.y));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(260, 32, 20);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = 'AtmosphericSkyDome';
  return { mesh, uniforms };
}

/**
 * Custom WebGL2 GLSL Gerstner Wave Fresnel Ocean Shader.
 * Displaces vertices along overlapping wave octaves with real-time Fresnel sky reflections & specular sun glints.
 */
export function createGerstnerOcean(
  size: number,
  segments: number,
  deepHex = '#041C2C',
  shallowHex = '#0EA5E9',
  sunHex = '#FFE8C2'
): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(deepHex) },
    uShallowColor: { value: new THREE.Color(shallowHex) },
    uSunColor: { value: new THREE.Color(sunHex) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.32, -0.84).normalize() },
    uWaveScale: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWaveScale;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vCrest;

      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec2 p = world.xz;
        float t = uTime * 1.15;

        float w1 = sin(p.x * 0.14 + p.y * 0.09 + t * 1.2) * 0.34;
        float w2 = cos(p.x * -0.11 + p.y * 0.19 + t * 1.55) * 0.24;
        float w3 = sin((p.x + p.y) * 0.28 - t * 2.1) * 0.11;
        float h = (w1 + w2 + w3) * uWaveScale;

        world.y += h;

        // Analytic partial derivatives for crisp specular water normals
        float dhdx = (cos(p.x * 0.14 + p.y * 0.09 + t * 1.2) * 0.14 * 0.34
                    + sin(p.x * -0.11 + p.y * 0.19 + t * 1.55) * 0.11 * 0.24
                    + cos((p.x + p.y) * 0.28 - t * 2.1) * 0.28 * 0.11) * uWaveScale;
        float dhdz = (cos(p.x * 0.14 + p.y * 0.09 + t * 1.2) * 0.09 * 0.34
                    - sin(p.x * -0.11 + p.y * 0.19 + t * 1.55) * 0.19 * 0.24
                    + cos((p.x + p.y) * 0.28 - t * 2.1) * 0.28 * 0.11) * uWaveScale;

        vNormal = normalize(vec3(-dhdx, 1.0, -dhdz));
        vWorldPos = world.xyz;
        vCrest = clamp(h * 1.2 + 0.35, 0.0, 1.0);

        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vCrest;

      void main() {
        vec3 N = normalize(vNormal);
        // Add fine high-frequency shimmer ripple
        float ripple = sin(vWorldPos.x * 1.6 + uTime * 2.4) * cos(vWorldPos.z * 1.7 - uTime * 2.1) * 0.06;
        N = normalize(N + vec3(ripple, 0.0, -ripple));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Schlick Fresnel reflection
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fresnel = clamp(0.08 + fresnel * 0.92, 0.0, 1.0);

        // Water body color + subsurface crest scattering
        vec3 baseCol = mix(uDeepColor, uShallowColor, vCrest * 0.58 + fresnel * 0.35);

        // Sky reflection tint
        vec3 skyRefl = mix(uShallowColor * 0.85, uSunColor * 0.95, 0.45);
        vec3 col = mix(baseCol, skyRefl, fresnel * 0.65);

        // Crisp controlled sun specular sparkle
        float spec = pow(max(dot(N, H), 0.0), 160.0);
        col += uSunColor * spec * 0.85;

        // Soft foam glint on highest wave crests
        float foam = smoothstep(0.78, 0.96, vCrest);
        col = mix(col, vec3(0.86, 0.92, 0.96), foam * 0.24);

        // Distance atmospheric fade into horizon
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = smoothstep(75.0, 225.0, dist);
        col = mix(col, uDeepColor * 1.25 + uShallowColor * 0.2, fogFactor * 0.72);

        gl_FragColor = vec4(col, 0.93);
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'GerstnerOcean';
  return { mesh, uniforms };
}

/**
 * Custom WebGL2 Additive Plasma Nitro Exhaust Plume Shader.
 */
export function createNitroPlumeMaterial(accentHex: string): {
  material: THREE.ShaderMaterial;
  uniforms: Record<string, THREE.IUniform>;
} {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uIntensity: { value: 0.4 },
    uColor: { value: new THREE.Color(accentHex) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        // vUv.y goes 0 (tip) -> 1 (exhaust nozzle)
        float along = smoothstep(0.0, 1.0, vUv.y);
        float flicker = 0.8 + 0.2 * sin(uTime * 42.0 + vUv.y * 16.0);
        float core = pow(along, 2.2) * flicker;
        vec3 col = mix(uColor * 1.6, vec3(1.0, 0.97, 0.88), pow(along, 3.0));
        float alpha = core * uIntensity;
        gl_FragColor = vec4(col * 1.5, clamp(alpha, 0.0, 0.95));
      }
    `,
  });

  return { material, uniforms };
}

/**
 * Generates high-detail procedural CanvasTexture asphalt (albedo + roughness + bump) for real highways & circuits.
 */
export function createAsphaltTextures(accentHex: string): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cAlbedo = document.createElement('canvas');
  cAlbedo.width = size;
  cAlbedo.height = size;
  const ctx = cAlbedo.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const rCtx = cRough.getContext('2d')!;

  // Base dark obsidian tarmac
  ctx.fillStyle = '#1D222D';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#B0B0B0';
  rCtx.fillRect(0, 0, size, size);

  // Fine asphalt stone aggregate
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2.2;
    const bright = Math.random() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.065)' : 'rgba(6,8,14,0.16)';
    ctx.fillRect(x, y, s, s);
    rCtx.fillStyle = bright ? 'rgba(220,220,220,0.22)' : 'rgba(60,60,60,0.22)';
    rCtx.fillRect(x, y, s, s);
  }

  // Polished wet tire tracks (darker albedo, smoother roughness = glossy reflection!)
  ctx.fillStyle = 'rgba(10, 14, 22, 0.34)';
  ctx.fillRect(size * 0.22, 0, size * 0.14, size);
  ctx.fillRect(size * 0.64, 0, size * 0.14, size);

  rCtx.fillStyle = 'rgba(55, 55, 55, 0.55)';
  rCtx.fillRect(size * 0.22, 0, size * 0.14, size);
  rCtx.fillRect(size * 0.64, 0, size * 0.14, size);

  // Crisp glowing racing shoulders
  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 0, 12, size);
  ctx.fillRect(size - 26, 0, 12, size);

  // Subtle white edge borders
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.fillRect(32, 0, 4, size);
  ctx.fillRect(size - 36, 0, 4, size);

  // Dashed highway lane dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.76)';
  for (let y = 16; y < size; y += 96) {
    ctx.fillRect(size * 0.36 - 2, y, 4, 46);
    ctx.fillRect(size * 0.64 - 2, y, 4, 46);
  }

  const configure = (tex: THREE.CanvasTexture, isColor: boolean) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(new THREE.CanvasTexture(cAlbedo), true),
    roughnessMap: configure(new THREE.CanvasTexture(cRough), false),
    bumpMap: configure(new THREE.CanvasTexture(cRough), false),
  };
}

/**
 * Generates a soft radial contact shadow texture for grounding cars, fighters & showcase props.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.1)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a reflective dark architectural grid floor texture for showrooms, arenas, & octagons.
 */
export function createStudioFloorTexture(accentHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#10151F';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Subtle accent micro-intersection ticks
  ctx.fillStyle = accentHex + '66';
  for (let y = 0; y < size; y += 128) {
    for (let x = 0; x < size; x += 128) {
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
