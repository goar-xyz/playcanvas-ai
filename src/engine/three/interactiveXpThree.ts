import * as THREE from 'three';
import type { GamePhase, StudioConfig, UnifiedInputState } from '../../types/game';
import { clamp, damp } from '../engineTypes';
import { arcadeAudio } from '../audio';
import { glbVault, type RealCarRig } from './glbVault';
import { createGerstnerOcean, createStudioFloorTexture } from './shaders';
import type { ThreeGameContext, ThreeShowcaseModule } from './openWorldThree';

interface HotspotInfo {
  label: string;
  description: string;
  camTheta: number;
  camPhi: number;
  camDist: number;
  markerPos: THREE.Vector3;
  marker: THREE.Mesh;
  discovered: boolean;
}

const SHOWROOM_PAINTS = ['#DC2626', '#F59E0B', '#0284C7', '#10B981', '#E2E8F0', '#A855F7'];

/**
 * Flagship Interactive 3D Showroom & WebGL2 Shader Experience:
 * - Variant 0/4: Real Ferrari 458 Italia Automotive Studio Configurator (live paint switcher, rev/nitro, wheel inspection)
 * - Variant 1/5: Khronos PBR DamagedHelmet Museum Showcase
 * - Variant 2/6: Rigged RobotExpressive Skeletal Motion Stage (live animation clip switcher)
 * - Variant 3/7: Custom GLSL Gerstner Ocean & Caustic Torus Sculpture Observatory
 */
export class InteractiveXpThreeModule implements ThreeShowcaseModule {
  private ctx!: ThreeGameContext;
  private mode: 'ferrari' | 'helmet' | 'robot' | 'ocean' = 'ferrari';
  private carRig: RealCarRig | null = null;
  private heroGroup = new THREE.Group();
  private turntable = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private robotActions: THREE.AnimationAction[] = [];
  private activeRobotActionIdx = 0;
  private oceanUniforms: Record<string, THREE.IUniform> | null = null;
  private hotspots: HotspotInfo[] = [];
  private paintIndex = 0;
  private revving = 0;
  private disposed = false;

  private orbitTheta = 0.65;
  private orbitPhi = 0.32;
  private orbitDist = 7.4;
  private targetTheta = 0.65;
  private targetPhi = 0.32;
  private targetDist = 7.4;

  private score = 0;
  private activeHotspotIdx = 0;
  private elapsed = 0;
  private hudTimer = 0;

  public mount(ctx: ThreeGameContext): void {
    this.ctx = ctx;
    this.disposed = false;
    const { worldGroup, template, studio, isSoftwareGl } = ctx;

    const variant = template.params.variantStyle % 4;
    this.mode =
      variant === 0
        ? 'ferrari'
        : variant === 1
          ? 'helmet'
          : variant === 2
            ? 'robot'
            : 'ocean';

    worldGroup.add(this.turntable);
    this.turntable.add(this.heroGroup);

    const accentMat = new THREE.MeshStandardMaterial({
      color: studio.accentHex,
      emissive: new THREE.Color(studio.accentHex),
      emissiveIntensity: 1.35,
      roughness: 0.22,
    });

    if (this.mode === 'ocean') {
      // Custom WebGL2 GLSL Gerstner Ocean Observatory
      const ocean = createGerstnerOcean(
        300,
        isSoftwareGl ? 36 : 96,
        '#031727',
        template.palette.secondary || '#06B6D4',
        '#FFE4B5'
      );
      ocean.mesh.position.y = -0.35;
      worldGroup.add(ocean.mesh);
      this.oceanUniforms = ocean.uniforms;

      const chromeMat = new THREE.MeshPhysicalMaterial({
        color: '#E2E8F0',
        metalness: 0.94,
        roughness: 0.1,
        clearcoat: 0.9,
        envMapIntensity: 0.82,
      });
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.55, 0.42, 128, 24), chromeMat);
      knot.position.y = 2.6;
      knot.castShadow = true;
      this.heroGroup.add(knot);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.08, 16, 64), accentMat);
      halo.position.y = 2.6;
      halo.rotation.x = Math.PI / 2.2;
      this.heroGroup.add(halo);

      // Floating crystalline dragon sculpture & soaring flamingo on the horizon
      glbVault
        .spawnNormalizedAsset('dragon', 2.4, { position: [5.5, 1.4, -4.5], rotationY: -0.6 })
        .then(({ root }) => {
          if (!this.disposed) worldGroup.add(root);
        })
        .catch(() => {});
    } else {
      // Reflective Obsidian Automotive Showroom Turntable & Calibrated Studio Softbox Lightbars
      const floorTex = createStudioFloorTexture(studio.accentHex);
      floorTex.repeat.set(8, 8);
      const floorMat = new THREE.MeshPhysicalMaterial({
        map: floorTex,
        color: '#181E2B',
        metalness: 0.48,
        roughness: 0.28,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
      });
      const floor = new THREE.Mesh(new THREE.CircleGeometry(36, 64), floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      worldGroup.add(floor);

      const plinthMat = new THREE.MeshPhysicalMaterial({
        color: '#141923',
        metalness: 0.78,
        roughness: 0.22,
        clearcoat: 0.8,
      });
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.2, 0.22, 64), plinthMat);
      plinth.position.y = 0.11;
      plinth.receiveShadow = true;
      this.turntable.add(plinth);

      const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(4.02, 0.055, 14, 72), accentMat);
      plinthRing.rotation.x = Math.PI / 2;
      plinthRing.position.y = 0.21;
      this.turntable.add(plinthRing);

      // Calibrated overhead studio softbox strips (clean highlight reflections without whiteout)
      const softboxMat = new THREE.MeshStandardMaterial({
        color: '#F8FAFC',
        emissive: new THREE.Color('#FFF6E3'),
        emissiveIntensity: 1.15,
        roughness: 0.35,
      });
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 8.5), softboxMat);
        bar.position.set(i * 2.1, 6.2, 0);
        worldGroup.add(bar);
      }

      // Curated perimeter showroom gallery installations (luxury lounge, watch, dragon, boombox)
      const galleryProps: Array<{ id: string; size: number; pos: [number, number, number]; rotY: number }> = [
        { id: 'velvet-sofa', size: 2.6, pos: [-9.2, 0, -4.5], rotY: 0.8 },
        { id: 'dragon', size: 2.2, pos: [9.0, 0, -5.0], rotY: -0.9 },
        { id: 'watch', size: 1.3, pos: [-8.5, 1.0, 5.2], rotY: 0.5 },
        { id: 'boombox', size: 1.5, pos: [8.6, 0.8, 4.8], rotY: -0.7 },
        { id: 'tropical-plant', size: 2.3, pos: [-10.5, 0, 0.5], rotY: 0 },
        { id: 'tropical-plant', size: 2.3, pos: [10.5, 0, 0.5], rotY: 1.5 },
      ];
      for (const gp of galleryProps) {
        glbVault
          .spawnNormalizedAsset(gp.id, gp.size, { position: gp.pos, rotationY: gp.rotY })
          .then(({ root }) => {
            if (!this.disposed) worldGroup.add(root);
          })
          .catch(() => {});
      }

      this.heroGroup.position.y = 0.22;
    }

    // Load real bundled GLB hero centerpiece
    if (this.mode === 'ferrari') {
      const startPaint =
        template.palette.primary && template.palette.primary !== '#1A1F2C'
          ? template.palette.primary
          : SHOWROOM_PAINTS[0];
      glbVault
        .buildRealSupercarRig({
          modelId: 'ferrari',
          paintHex: startPaint,
          accentHex: studio.accentHex,
          finishId: studio.finishId,
          scale: 1.05,
        })
        .then((rig) => {
          if (this.disposed) return;
          this.carRig = rig;
          this.heroGroup.add(rig.root);
        })
        .catch(() => {});
    } else if (this.mode === 'helmet') {
      this.targetDist = 5.4;
      this.orbitDist = 5.4;
      glbVault
        .cloneModel('helmet')
        .then(({ scene }) => {
          if (this.disposed) return;
          scene.scale.setScalar(1.75);
          scene.position.y = 2.05;
          this.heroGroup.add(scene);
        })
        .catch(() => {});
    } else if (this.mode === 'robot') {
      this.targetDist = 6.8;
      this.orbitDist = 6.8;
      glbVault
        .cloneModel('robot')
        .then(({ scene, animations }) => {
          if (this.disposed) return;
          scene.scale.setScalar(0.75);
          this.heroGroup.add(scene);
          if (animations.length > 0) {
            this.mixer = new THREE.AnimationMixer(scene);
            const preferred = ['Wave', 'Dance', 'Punch', 'Jump', 'Running', 'Idle'];
            const sorted = preferred
              .map((name) => animations.find((a) => a.name.toLowerCase() === name.toLowerCase()))
              .filter((c): c is THREE.AnimationClip => Boolean(c));
            const clips = sorted.length > 0 ? sorted : animations;
            this.robotActions = clips.map((clip) => this.mixer!.clipAction(clip));
            this.robotActions[0]?.play();
          }
        })
        .catch(() => {});
    }

    // Build Interactive 3D Hotspots
    const specs: Array<{ label: string; desc: string; theta: number; phi: number; dist: number; pos: [number, number, number] }> =
      this.mode === 'ferrari'
        ? [
            { label: 'Aero Front Splitter', desc: 'Sculpted Ferrari 458 clearcoat body · Press Primary to cycle metallic paint', theta: 0.55, phi: 0.24, dist: 6.8, pos: [0, 0.9, -2.3] },
            { label: 'Forged Alloy Wheel & Caliper', desc: 'Independently rigged front steering hubs & ventilated carbon-ceramic discs', theta: 1.55, phi: 0.18, dist: 5.5, pos: [1.15, 0.65, -1.2] },
            { label: 'Rear Diffuser & Twin Exhaust', desc: 'Active GLSL plasma exhaust plumes & LED brake bar · Hold Secondary to rev', theta: 2.65, phi: 0.28, dist: 6.6, pos: [0, 1.0, 2.3] },
            { label: 'Overhead Studio Profile', desc: 'PMREM HDR softbox reflections across clearcoat 1.0 lacquer canopy', theta: 0.9, phi: 0.85, dist: 8.2, pos: [0, 1.8, 0] },
          ]
        : this.mode === 'helmet'
          ? [
              { label: 'Visor Specular Optics', desc: 'Khronos PBR DamagedHelmet GLB · Real metallic-roughness + emissive visor', theta: 0.2, phi: 0.22, dist: 4.8, pos: [0, 2.2, 1.4] },
              { label: 'Battle-Scarred Composite Shell', desc: 'Micro-scratched normal & ambient occlusion mapping under HDR IBL', theta: 1.8, phi: 0.35, dist: 4.8, pos: [1.4, 2.3, 0] },
              { label: 'Rear Neural Conduit', desc: 'Anodized titanium cooling fins with HDR bloom accent emission', theta: 3.1, phi: 0.25, dist: 5.0, pos: [0, 2.1, -1.4] },
            ]
          : this.mode === 'robot'
            ? [
                { label: 'Skeletal Motion Rig', desc: 'Press Primary to cycle real GLTF skeletal clips (Wave, Dance, Punch, Jump)', theta: 0.35, phi: 0.25, dist: 6.4, pos: [0, 2.5, 0.9] },
                { label: 'Articulated Chassis Profile', desc: 'Full smooth skinned mesh deformation with real-time shadow casting', theta: 1.6, phi: 0.22, dist: 6.0, pos: [1.2, 1.6, 0] },
                { label: '360° Arena Turntable', desc: 'Drag/Steer to orbit · Hold Secondary to toggle auto-rotation speed', theta: 2.8, phi: 0.48, dist: 7.4, pos: [0, 1.2, -1.1] },
              ]
            : [
                { label: 'Gerstner Wave Vertex Shader', desc: '3-octave directional GLSL vertex displacement with analytic wave normals', theta: 0.5, phi: 0.28, dist: 8.8, pos: [2.8, 0.8, 0] },
                { label: 'Schlick Fresnel Sky Reflection', desc: 'Real-time grazing-angle sky mirror & solar specular glitter', theta: 2.1, phi: 0.18, dist: 9.2, pos: [-2.8, 0.8, 1.5] },
                { label: 'Liquid Chrome Sculpture', desc: 'PMREM HDR studio reflections over procedural torus knot', theta: 0.9, phi: 0.55, dist: 6.8, pos: [0, 2.9, 0] },
              ];

    this.hotspots = specs.map((s) => {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        accentMat.clone()
      );
      marker.position.set(s.pos[0], s.pos[1], s.pos[2]);
      this.turntable.add(marker);
      return {
        label: s.label,
        description: s.desc,
        camTheta: s.theta,
        camPhi: s.phi,
        camDist: s.dist,
        markerPos: new THREE.Vector3(...s.pos),
        marker,
        discovered: false,
      };
    });

    this.report();
  }

  public startRun(): void {
    this.score = 0;
    this.activeHotspotIdx = 0;
    for (const h of this.hotspots) h.discovered = false;
    this.focusHotspot(0);
    arcadeAudio.playPlaceTower();
  }

  private focusHotspot(idx: number): void {
    const h = this.hotspots[idx];
    if (!h) return;
    this.activeHotspotIdx = idx;
    this.targetTheta = h.camTheta;
    this.targetPhi = h.camPhi;
    this.targetDist = h.camDist;
    if (!h.discovered) {
      h.discovered = true;
      this.score += 250;
    }
    arcadeAudio.playCollect(idx + 1);
    this.report();
  }

  public applyStudio(config: StudioConfig): void {
    this.carRig?.applyFinish(config.accentHex, config.finishId);
  }

  private report(): void {
    const h = this.hotspots[this.activeHotspotIdx];
    const found = this.hotspots.filter((x) => x.discovered).length;
    this.ctx.reportHud({
      score: this.score,
      combo: Math.max(1, found),
      health: Math.max(1, found),
      maxHealth: Math.max(1, this.hotspots.length),
      metricLabel: 'Hotspots',
      metricValue: `${found}/${this.hotspots.length}`,
      secondaryLabel: 'Inspect',
      secondaryValue: h ? h.label : 'Free Orbit',
      interactiveTip: h ? `${h.label} — ${h.description}` : undefined,
    });
  }

  public update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    if (this.oceanUniforms) {
      this.oceanUniforms.uTime.value = this.elapsed;
    }
    this.mixer?.update(dt);

    // Subtle showroom animation on hero piece
    if (this.mode === 'helmet') {
      this.heroGroup.rotation.y = Math.sin(this.elapsed * 0.65) * 0.45;
      this.heroGroup.position.y = 0.22 + Math.sin(this.elapsed * 1.8) * 0.08;
    } else if (this.mode === 'ocean') {
      this.heroGroup.rotation.y += dt * 0.32;
    } else if (this.mode === 'ferrari') {
      const wheelSpeed = this.revving > 0.05 ? 36 * this.revving : phase === 'title' ? 7 : 0;
      const steerDemo = Math.sin(this.elapsed * 0.7) * 0.28;
      this.carRig?.updateDynamics(dt, wheelSpeed, steerDemo, -0.025 * this.revving, 0);
      this.carRig?.setBraking(this.revving > 0.45);
      this.carRig?.setNitro(this.revving * 0.9, this.elapsed);
      this.revving = damp(this.revving, 0, 2.5, dt);
    }

    for (let i = 0; i < this.hotspots.length; i++) {
      const h = this.hotspots[i];
      h.marker.rotation.y += dt * 2.2;
      h.marker.position.y = h.markerPos.y + Math.sin(this.elapsed * 3.0 + i) * 0.09;
      const s = i === this.activeHotspotIdx ? 1.35 : 0.85;
      h.marker.scale.setScalar(s);
    }

    if (phase === 'title') {
      this.orbitTheta += dt * 0.34;
      const camX = Math.sin(this.orbitTheta) * this.orbitDist * Math.cos(0.28);
      const camY = 1.45 + Math.sin(0.28) * this.orbitDist;
      const camZ = Math.cos(this.orbitTheta) * this.orbitDist * Math.cos(0.28);
      this.ctx.camera.position.set(camX, camY, camZ);
      this.ctx.camera.lookAt(0, this.mode === 'helmet' || this.mode === 'ocean' ? 2.1 : 1.0, 0);
      return;
    }

    if (phase !== 'playing') return;

    // Interactive orbit & zoom via joystick/WASD/touch
    this.targetTheta -= input.moveX * 2.0 * dt;
    this.targetPhi = clamp(this.targetPhi + input.moveY * 1.2 * dt, 0.1, 1.15);

    if (input.primaryJustPressed || input.pointerTap) {
      if (this.mode === 'ferrari') {
        this.paintIndex = (this.paintIndex + 1) % SHOWROOM_PAINTS.length;
        this.carRig?.applyFinish(SHOWROOM_PAINTS[this.paintIndex], this.ctx.studio.finishId);
        this.revving = 1.0;
        this.score += 120;
      } else if (this.mode === 'robot' && this.robotActions.length > 1) {
        const prev = this.robotActions[this.activeRobotActionIdx];
        this.activeRobotActionIdx = (this.activeRobotActionIdx + 1) % this.robotActions.length;
        const next = this.robotActions[this.activeRobotActionIdx];
        prev?.fadeOut(0.25);
        next?.reset().fadeIn(0.25).play();
        this.score += 120;
      }
      this.focusHotspot((this.activeHotspotIdx + 1) % this.hotspots.length);
    }

    if (input.secondaryHeld) {
      if (this.mode === 'ferrari') {
        this.revving = Math.min(1, this.revving + dt * 4.5);
      } else {
        this.targetTheta += dt * 1.4;
      }
    }

    this.orbitTheta = damp(this.orbitTheta, this.targetTheta, 6.5, dt);
    this.orbitPhi = damp(this.orbitPhi, this.targetPhi, 6.5, dt);
    this.orbitDist = damp(this.orbitDist, this.targetDist, 5.5, dt);

    const lookY = this.mode === 'helmet' || this.mode === 'ocean' ? 2.0 : 1.05;
    const camX = Math.sin(this.orbitTheta) * this.orbitDist * Math.cos(this.orbitPhi);
    const camY = lookY + Math.sin(this.orbitPhi) * this.orbitDist;
    const camZ = Math.cos(this.orbitTheta) * this.orbitDist * Math.cos(this.orbitPhi);
    this.ctx.camera.position.set(camX, camY, camZ);
    this.ctx.camera.lookAt(0, lookY, 0);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      this.report();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.carRig = null;
  }
}
