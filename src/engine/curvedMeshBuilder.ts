import * as pc from 'playcanvas';

export interface LoftSection {
  z: number;
  rx: number;
  ry: number;
  yOff?: number;
  /** 0 = pure ellipse, 1 = flat bottom aerodynamic fuselage/car silhouette */
  flatBottom?: number;
}

/**
 * Generates a smooth lathe-turned 3D mesh (surface of revolution around Y axis).
 * Ideal for contoured bowling pins, jet engine nacelles, helmets, domes, and curved rims.
 */
export function createLatheMesh(
  device: pc.GraphicsDevice,
  profile: Array<[number, number]>,
  segments = 24
): pc.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rows = profile.length;
  for (let r = 0; r < rows; r++) {
    const [radius, y] = profile[r];
    const v = r / Math.max(1, rows - 1);
    for (let s = 0; s <= segments; s++) {
      const u = s / segments;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segments + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const normals = pc.calculateNormals(positions, indices);
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/**
 * Generates a smooth lofted aerodynamic hull along the Z axis from an ordered array of cross-sections.
 * Eliminates blocky boxes on supercars, hovercraft, fighter jets, gliders, and curved skate decks.
 */
export function createLoftedHullMesh(
  device: pc.GraphicsDevice,
  sections: LoftSection[],
  radialSegments = 20
): pc.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rows = sections.length;
  for (let r = 0; r < rows; r++) {
    const sec = sections[r];
    const yOff = sec.yOff ?? 0;
    const flat = sec.flatBottom ?? 0;
    const v = r / Math.max(1, rows - 1);

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      let sinT = Math.sin(theta);

      // Gently flatten underside for sleek automotive chassis / airfoil profiles
      if (flat > 0 && sinT < 0) {
        sinT = sinT * (1 - flat * 0.65);
      }

      const x = cosT * sec.rx;
      const y = yOff + sinT * sec.ry;
      positions.push(x, y, sec.z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegments + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const normals = pc.calculateNormals(positions, indices);
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/**
 * Generates a smooth 3D Torus mesh (real curved rubber tires, wheel rims, glowing hoops & trick rings).
 */
export function createTorusMesh(
  device: pc.GraphicsDevice,
  majorRadius: number,
  minorRadius: number,
  radialSegs = 14,
  tubularSegs = 28
): pc.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= radialSegs; j++) {
    const v = j / radialSegs;
    const phi = v * Math.PI * 2;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    for (let i = 0; i <= tubularSegs; i++) {
      const u = i / tubularSegs;
      const theta = u * Math.PI * 2;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);

      const x = (majorRadius + minorRadius * cosPhi) * cosTheta;
      const y = minorRadius * sinPhi;
      const z = (majorRadius + minorRadius * cosPhi) * sinTheta;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = tubularSegs + 1;
  for (let j = 0; j < radialSegs; j++) {
    for (let i = 0; i < tubularSegs; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const normals = pc.calculateNormals(positions, indices);
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setUvs(0, uvs);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}
