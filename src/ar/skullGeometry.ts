import * as THREE from 'three';

export interface SkullMeshBundle {
  root: THREE.Group;
  volumeMeshes: THREE.Mesh[];
  cavityMeshes: THREE.Mesh[];
  wireMeshes: THREE.LineSegments[];
  sutureLines: THREE.LineSegments[];
  dispose: () => void;
}

/**
 * Procedurally builds an anatomically proportioned human cranium + maxillofacial complex
 * in normalized head coordinates:
 *   Origin (0, 0, 0) ≈ mid-nasion / anterior cranial base center
 *   +X = viewer right, +Y = up (superior), +Z = anterior (toward camera)
 *   Total height ≈ 2.05 units (forehead crown ~+1.05, menton/chin ~-1.00)
 *   Bi-zygomatic width ≈ 1.48 units (-0.74..+0.74)
 */
export function buildProceduralSkull(
  boneMat: THREE.ShaderMaterial,
  cavityMat: THREE.ShaderMaterial,
  wireMat: THREE.LineBasicMaterial,
  sutureMat: THREE.LineBasicMaterial,
): SkullMeshBundle {
  const root = new THREE.Group();
  const volumeMeshes: THREE.Mesh[] = [];
  const cavityMeshes: THREE.Mesh[] = [];
  const wireMeshes: THREE.LineSegments[] = [];
  const sutureLines: THREE.LineSegments[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const addBonePart = (geom: THREE.BufferGeometry, includeWire = true, wireThreshold = 14) => {
    geometries.push(geom);
    const mesh = new THREE.Mesh(geom, boneMat);
    mesh.renderOrder = 2;
    root.add(mesh);
    volumeMeshes.push(mesh);

    if (includeWire) {
      const wireGeom = new THREE.EdgesGeometry(geom, wireThreshold);
      geometries.push(wireGeom);
      const wire = new THREE.LineSegments(wireGeom, wireMat);
      wire.renderOrder = 3;
      root.add(wire);
      wireMeshes.push(wire);
    }
    return mesh;
  };

  const addCavityPart = (geom: THREE.BufferGeometry) => {
    geometries.push(geom);
    const mesh = new THREE.Mesh(geom, cavityMat);
    mesh.renderOrder = 1;
    root.add(mesh);
    cavityMeshes.push(mesh);
    return mesh;
  };

  // 1. Neurocranium (sculpted frontal, parietal, temporal, occipital vault)
  const craniumGeom = new THREE.SphereGeometry(0.76, 40, 28);
  const pos = craniumGeom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongate vertically & slightly anteroposteriorly
    x *= 0.90;
    y *= 1.04;
    z *= 1.08;

    // Flatten lower anterior base so maxilla meets it cleanly
    if (y < -0.15 && z > -0.1) {
      const t = Math.min(1, (-0.15 - y) / 0.5);
      y += t * 0.24;
      x *= 1 - t * 0.18;
    }

    // Temporal fossa indentation behind outer brow
    if (Math.abs(x) > 0.42 && z > -0.15 && z < 0.48 && y > -0.05 && y < 0.45) {
      x *= 0.91;
    }

    // Subtle supraorbital brow ridge (superciliary arch)
    const browFactor =
      Math.exp(-Math.pow((y - 0.16) / 0.11, 2)) *
      Math.exp(-Math.pow((z - 0.62) / 0.26, 2)) *
      (0.55 + 0.45 * Math.cos(Math.min(Math.PI, Math.abs(x) * 3.8)));
    if (z > 0.35 && y > -0.02 && y < 0.35) {
      z += browFactor * 0.10;
    }

    // Subtle frontal flatness above brow
    if (y > 0.22 && z > 0.42) {
      z -= Math.min(0.08, (y - 0.22) * 0.09);
    }

    // Occipital curve taper
    if (z < -0.35) {
      x *= 0.94;
      y -= Math.max(0, (-0.35 - z) * 0.08);
    }

    pos.setXYZ(i, x, y + 0.29, z - 0.14);
  }
  craniumGeom.computeVertexNormals();
  addBonePart(craniumGeom, true, 16);

  // 2. Sculpted Orbital Rims & Deep Recessed Eye Sockets
  for (const side of [-1, 1] as const) {
    const ox = side * 0.325;
    const oy = 0.145;
    const oz = 0.54;

    // Beveled orbital rim (slightly squared-oval like human orbit)
    const rimGeom = new THREE.TorusGeometry(0.19, 0.042, 12, 28);
    const rPos = rimGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i) * 1.12;
      const ry = rPos.getY(i) * 0.90;
      const rz = rPos.getZ(i) * 1.25;
      // Slight lateral downward tilt
      const tilt = side * rx * -0.09;
      rPos.setXYZ(i, rx, ry + tilt, rz - rx * rx * 0.35);
    }
    rimGeom.computeVertexNormals();
    rimGeom.rotateY(side * 0.18);
    rimGeom.translate(ox, oy, oz);
    addBonePart(rimGeom, true, 22);

    // Dark recessed orbital cavity hemisphere
    const socketGeom = new THREE.SphereGeometry(0.182, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.65);
    socketGeom.rotateX(Math.PI * 0.5);
    socketGeom.scale(1.10, 0.88, 1.3);
    socketGeom.rotateY(side * 0.18);
    socketGeom.translate(ox, oy, oz - 0.04);
    addCavityPart(socketGeom);
  }

  // 3. Nasal Bridge Bone & Piriform Aperture (inverted heart opening)
  const nasalBridgeGeom = new THREE.CylinderGeometry(0.065, 0.115, 0.31, 10, 4, false);
  nasalBridgeGeom.scale(0.95, 1.0, 0.72);
  nasalBridgeGeom.rotateX(-0.34);
  nasalBridgeGeom.translate(0, 0.08, 0.625);
  addBonePart(nasalBridgeGeom, true, 18);

  const piriformShape = new THREE.Shape();
  piriformShape.moveTo(0, 0.16);
  piriformShape.bezierCurveTo(0.06, 0.12, 0.14, -0.04, 0.105, -0.14);
  piriformShape.quadraticCurveTo(0.05, -0.17, 0, -0.14);
  piriformShape.quadraticCurveTo(-0.05, -0.17, -0.105, -0.14);
  piriformShape.bezierCurveTo(-0.14, -0.04, -0.06, 0.12, 0, 0.16);

  const piriformGeom = new THREE.ExtrudeGeometry(piriformShape, {
    depth: 0.14,
    bevelEnabled: false,
    curveSegments: 12,
  });
  piriformGeom.translate(0, -0.10, 0.49);
  addCavityPart(piriformGeom);

  // Thin midline nasal septum blade inside aperture
  const septumGeom = new THREE.BoxGeometry(0.018, 0.24, 0.16);
  septumGeom.translate(0, -0.12, 0.56);
  addBonePart(septumGeom, false);

  // 4. Zygomatic Arches & Malar Cheekbones
  for (const side of [-1, 1] as const) {
    const malarGeom = new THREE.SphereGeometry(0.20, 16, 12);
    malarGeom.scale(1.18, 0.78, 0.85);
    malarGeom.translate(side * 0.44, -0.06, 0.41);
    addBonePart(malarGeom, true, 24);

    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.46, -0.06, 0.44),
      new THREE.Vector3(side * 0.68, -0.05, 0.20),
      new THREE.Vector3(side * 0.70, -0.02, -0.08),
      new THREE.Vector3(side * 0.59, 0.01, -0.34),
    ]);
    const archGeom = new THREE.TubeGeometry(archCurve, 20, 0.046, 10, false);
    addBonePart(archGeom, true, 25);
  }

  // 5. Maxilla & Upper Alveolar Arch
  const maxillaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.34, 0.18),
    new THREE.Vector3(-0.30, -0.33, 0.42),
    new THREE.Vector3(-0.16, -0.32, 0.56),
    new THREE.Vector3(0.0, -0.31, 0.60),
    new THREE.Vector3(0.16, -0.32, 0.56),
    new THREE.Vector3(0.30, -0.33, 0.42),
    new THREE.Vector3(0.34, -0.34, 0.18),
  ]);
  const maxillaGeom = new THREE.TubeGeometry(maxillaCurve, 24, 0.125, 10, false);
  maxillaGeom.scale(1.0, 1.32, 1.0);
  maxillaGeom.translate(0, 0.11, 0);
  addBonePart(maxillaGeom, true, 22);

  // Subtle nasal spine / philtrum bridge
  const spineGeom = new THREE.ConeGeometry(0.055, 0.14, 8);
  spineGeom.rotateX(Math.PI * 0.46);
  spineGeom.translate(0, -0.245, 0.635);
  addBonePart(spineGeom, false);

  // 6. Sculpted Dental Arches (upper & lower incisors/canines/premolars)
  const addTeethArc = (yBase: number, radiusX: number, radiusZ: number, zOffset: number, count: number, h: number) => {
    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1) - 0.5;
      const angle = frac * Math.PI * 0.96;
      const tx = Math.sin(angle) * radiusX;
      const tz = Math.cos(angle) * radiusZ + zOffset;
      const isCentral = Math.abs(frac) < 0.14;
      const toothGeom = new THREE.BoxGeometry(
        isCentral ? 0.056 : 0.048,
        h,
        0.048,
      );
      toothGeom.rotateY(angle);
      toothGeom.translate(tx, yBase, tz);
      addBonePart(toothGeom, true, 30);
    }
  };
  addTeethArc(-0.465, 0.255, 0.24, 0.34, 10, 0.082);
  addTeethArc(-0.565, 0.242, 0.225, 0.33, 10, 0.075);

  // 7. Mandible (horseshoe jaw body, chin/menton, ascending rami & condyles)
  const mandibleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.47, -0.28, -0.08), // left condyle/ramus top
    new THREE.Vector3(-0.50, -0.60, 0.02),  // left gonion (jaw angle)
    new THREE.Vector3(-0.37, -0.76, 0.28),  // left body
    new THREE.Vector3(-0.16, -0.84, 0.50),  // left chin border
    new THREE.Vector3(0.0, -0.86, 0.56),    // menton / symphysis
    new THREE.Vector3(0.16, -0.84, 0.50),   // right chin border
    new THREE.Vector3(0.37, -0.76, 0.28),   // right body
    new THREE.Vector3(0.50, -0.60, 0.02),   // right gonion
    new THREE.Vector3(0.47, -0.28, -0.08),  // right condyle/ramus top
  ]);
  const mandibleGeom = new THREE.TubeGeometry(mandibleCurve, 44, 0.095, 12, false);
  // Flatten ramus slightly & sculpt chin prominence
  const mPos = mandibleGeom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mPos.count; i++) {
    let x = mPos.getX(i);
    let y = mPos.getY(i);
    let z = mPos.getZ(i);
    if (z < 0.14 && y > -0.62) {
      x *= 0.96;
    }
    if (y < -0.74 && z > 0.42 && Math.abs(x) < 0.22) {
      z += 0.032; // mental protuberance
      y -= 0.018;
    }
    mPos.setXYZ(i, x, y, z);
  }
  mandibleGeom.computeVertexNormals();
  addBonePart(mandibleGeom, true, 18);

  // Chin/symphysis plate thickening for unmistakable maxillofacial silhouette
  const chinGeom = new THREE.BoxGeometry(0.28, 0.22, 0.14);
  chinGeom.translate(0, -0.73, 0.505);
  addBonePart(chinGeom, true, 22);

  // 8. Cranial Sutures & Volumetric CT Contour Lines
  const sutureVerts: number[] = [];
  const pushPolyline = (points: THREE.Vector3[]) => {
    for (let i = 0; i < points.length - 1; i++) {
      sutureVerts.push(
        points[i].x, points[i].y, points[i].z,
        points[i + 1].x, points[i + 1].y, points[i + 1].z,
      );
    }
  };

  // Sagittal midline suture
  const sagittal: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = -0.35 + (i / 24) * 2.25;
    sagittal.push(
      new THREE.Vector3(
        Math.sin(i * 1.9) * 0.014,
        0.29 + Math.sin(a) * 0.80,
        -0.14 + Math.cos(a) * 0.83,
      ),
    );
  }
  pushPolyline(sagittal);

  // Coronal suture arc across top of cranium
  const coronal: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = -Math.PI * 0.55 + (i / 28) * Math.PI * 1.1;
    coronal.push(
      new THREE.Vector3(
        Math.sin(a) * 0.69,
        0.30 + Math.cos(a) * 0.785,
        -0.02 + Math.sin(i * 2.1) * 0.014,
      ),
    );
  }
  pushPolyline(coronal);

  // Subtle horizontal CT axial reference rings across mid-face/jaw
  for (const ry of [0.58, 0.16, -0.22, -0.60]) {
    const ring: THREE.Vector3[] = [];
    const rx = ry > 0.3 ? 0.64 : ry > 0 ? 0.68 : ry > -0.4 ? 0.56 : 0.44;
    const rz = ry > 0.3 ? 0.74 : ry > 0 ? 0.72 : ry > -0.4 ? 0.62 : 0.54;
    const cz = ry > 0 ? -0.10 : 0.04;
    for (let i = 0; i <= 32; i++) {
      const th = (i / 32) * Math.PI * 2;
      ring.push(new THREE.Vector3(Math.cos(th) * rx, ry, Math.sin(th) * rz + cz));
    }
    pushPolyline(ring);
  }

  const sutureGeom = new THREE.BufferGeometry();
  sutureGeom.setAttribute('position', new THREE.Float32BufferAttribute(sutureVerts, 3));
  geometries.push(sutureGeom);
  const sutureObj = new THREE.LineSegments(sutureGeom, sutureMat);
  sutureObj.renderOrder = 4;
  root.add(sutureObj);
  sutureLines.push(sutureObj);

  return {
    root,
    volumeMeshes,
    cavityMeshes,
    wireMeshes,
    sutureLines,
    dispose: () => {
      for (const g of geometries) {
        g.dispose();
      }
    },
  };
}
