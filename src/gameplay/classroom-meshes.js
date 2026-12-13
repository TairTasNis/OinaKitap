/**
 * Procedural 3D geometry builders for the WebGL2 Classroom scene.
 * Vertex layout: [x, y, z, nx, ny, nz, u, v, ao] (9 floats per vertex).
 */

export class ClassroomMeshBuilder {
  constructor() {
    this.verts = [];
    this.indices = [];
    this.vCount = 0;
  }

  reset() {
    this.verts.length = 0;
    this.indices.length = 0;
    this.vCount = 0;
  }

  addVertex(x, y, z, nx, ny, nz, u = 0, v = 0, ao = 1) {
    this.verts.push(x, y, z, nx, ny, nz, u, v, ao);
    return this.vCount++;
  }

  addTri(a, b, c) {
    this.indices.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.indices.push(a, d, b, b, d, c);
  }

  addFlatQuad(p00, p10, p11, p01, uv00 = [0, 0], uv10 = [1, 0], uv11 = [1, 1], uv01 = [0, 1], ao = 1) {
    const e1x = p01[0] - p00[0], e1y = p01[1] - p00[1], e1z = p01[2] - p00[2];
    const e2x = p10[0] - p00[0], e2y = p10[1] - p00[1], e2z = p10[2] - p00[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const i0 = this.addVertex(p00[0], p00[1], p00[2], nx, ny, nz, uv00[0], uv00[1], ao);
    const i1 = this.addVertex(p10[0], p10[1], p10[2], nx, ny, nz, uv10[0], uv10[1], ao);
    const i2 = this.addVertex(p11[0], p11[1], p11[2], nx, ny, nz, uv11[0], uv11[1], ao);
    const i3 = this.addVertex(p01[0], p01[1], p01[2], nx, ny, nz, uv01[0], uv01[1], ao);
    this.addQuad(i0, i1, i2, i3);
  }

  addFlatTri(p0, p1, p2, ao = 1) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const i0 = this.addVertex(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0, ao);
    const i1 = this.addVertex(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0, ao);
    const i2 = this.addVertex(p2[0], p2[1], p2[2], nx, ny, nz, 0.5, 1, ao);
    this.addTri(i0, i1, i2);
  }

  /**
   * Axis-aligned box centered at (cx, cy, cz) with size (sx, sy, sz).
   */
  addBox(cx, cy, cz, sx, sy, sz, ao = 1) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;

    // +Y top
    this.addFlatQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 0], [1, 0], [1, 1], [0, 1], ao);
    // -Y bottom
    this.addFlatQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, 0], [1, 0], [1, 1], [0, 1], ao * 0.72);
    // +Z front
    this.addFlatQuad([x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], [0, 0], [1, 0], [1, 1], [0, 1], ao * 0.94);
    // -Z back
    this.addFlatQuad([x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0], [0, 0], [1, 0], [1, 1], [0, 1], ao * 0.94);
    // +X right
    this.addFlatQuad([x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [0, 0], [1, 0], [1, 1], [0, 1], ao * 0.9);
    // -X left
    this.addFlatQuad([x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0], [0, 0], [1, 0], [1, 1], [0, 1], ao * 0.9);
  }

  /**
   * Vertical cylinder/frustum centered at (cx, y0..y1, cz).
   */
  addCylinder(cx, y0, y1, cz, rBot, rTop, segs = 16, ao = 1) {
    const ringBot = [];
    const ringTop = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      ringBot.push([cx + ca * rBot, y0, cz + sa * rBot, ca, sa]);
      ringTop.push([cx + ca * rTop, y1, cz + sa * rTop, ca, sa]);
    }
    for (let i = 0; i < segs; i++) {
      const b0 = ringBot[i], b1 = ringBot[i + 1];
      const t0 = ringTop[i], t1 = ringTop[i + 1];
      // Outward side quad
      this.addFlatQuad(
        [t1[0], t1[1], t1[2]],
        [t0[0], t0[1], t0[2]],
        [b0[0], b0[1], b0[2]],
        [b1[0], b1[1], b1[2]],
        [0, 0], [1, 0], [1, 1], [0, 1],
        ao
      );
    }
    // Top cap
    if (rTop > 0.001) {
      const cTop = this.addVertex(cx, y1, cz, 0, 1, 0, 0.5, 0.5, ao);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const v0 = this.addVertex(cx + Math.cos(a0) * rTop, y1, cz + Math.sin(a0) * rTop, 0, 1, 0, 0, 0, ao);
        const v1 = this.addVertex(cx + Math.cos(a1) * rTop, y1, cz + Math.sin(a1) * rTop, 0, 1, 0, 1, 0, ao);
        this.addTri(cTop, v1, v0);
      }
    }
    // Bottom cap
    if (rBot > 0.001) {
      const cBot = this.addVertex(cx, y0, cz, 0, -1, 0, 0.5, 0.5, ao * 0.8);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const v0 = this.addVertex(cx + Math.cos(a0) * rBot, y0, cz + Math.sin(a0) * rBot, 0, -1, 0, 0, 0, ao * 0.8);
        const v1 = this.addVertex(cx + Math.cos(a1) * rBot, y0, cz + Math.sin(a1) * rBot, 0, -1, 0, 1, 0, ao * 0.8);
        this.addTri(cBot, v0, v1);
      }
    }
  }

  /**
   * Smooth UV sphere centered at (cx, cy, cz) with radius r.
   */
  addSphere(cx, cy, cz, r, latSegs = 14, lonSegs = 20, ao = 1) {
    this.addEllipsoid(cx, cy, cz, r, r, r, latSegs, lonSegs, ao);
  }

  /**
   * Smooth UV ellipsoid centered at (cx, cy, cz) with radii (rx, ry, rz).
   */
  addEllipsoid(cx, cy, cz, rx, ry, rz, latSegs = 12, lonSegs = 16, ao = 1) {
    const start = this.vCount;
    for (let y = 0; y <= latSegs; y++) {
      const v = y / latSegs;
      const phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let x = 0; x <= lonSegs; x++) {
        const u = x / lonSegs;
        const th = u * Math.PI * 2;
        const dx = sp * Math.cos(th);
        const dy = cp;
        const dz = sp * Math.sin(th);
        let nx = dx / (rx || 1);
        let ny = dy / (ry || 1);
        let nz = dz / (rz || 1);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        this.addVertex(cx + dx * rx, cy + dy * ry, cz + dz * rz, nx, ny, nz, u, v, ao);
      }
    }
    const cols = lonSegs + 1;
    for (let y = 0; y < latSegs; y++) {
      for (let x = 0; x < lonSegs; x++) {
        const a = start + y * cols + x;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        this.addTri(a, b, c);
        this.addTri(b, d, c);
      }
    }
  }

  /**
   * Extrudes a 2D CCW polygon in XY (facing front +Z / back -Z) along Z in [-halfD, +halfD].
   * Used for iconic 3D player head shapes: triangle, star, hexagon!
   */
  addExtrudedXYPolygon(pts2D, halfD, ao = 1) {
    const n = pts2D.length;
    // Front (+Z) fan from center (0, 0, +halfD)
    const fCenter = this.addVertex(0, 0, halfD, 0, 0, 1, 0.5, 0.5, ao);
    for (let i = 0; i < n; i++) {
      const p0 = pts2D[i];
      const p1 = pts2D[(i + 1) % n];
      const v0 = this.addVertex(p0[0], p0[1], halfD, 0, 0, 1, 0, 0, ao);
      const v1 = this.addVertex(p1[0], p1[1], halfD, 0, 0, 1, 1, 0, ao);
      this.addTri(fCenter, v0, v1);
    }

    // Back (-Z) fan from center (0, 0, -halfD)
    const bCenter = this.addVertex(0, 0, -halfD, 0, 0, -1, 0.5, 0.5, ao * 0.92);
    for (let i = 0; i < n; i++) {
      const p0 = pts2D[i];
      const p1 = pts2D[(i + 1) % n];
      const v0 = this.addVertex(p0[0], p0[1], -halfD, 0, 0, -1, 0, 0, ao * 0.92);
      const v1 = this.addVertex(p1[0], p1[1], -halfD, 0, 0, -1, 1, 0, ao * 0.92);
      this.addTri(bCenter, v1, v0);
    }

    // Perimeter side walls (CCW outward)
    for (let i = 0; i < n; i++) {
      const p0 = pts2D[i];
      const p1 = pts2D[(i + 1) % n];
      this.addFlatQuad(
        [p0[0], p0[1], -halfD],
        [p0[0], p0[1], halfD],
        [p1[0], p1[1], halfD],
        [p1[0], p1[1], -halfD],
        [0, 0], [1, 0], [1, 1], [0, 1],
        ao * 0.92
      );
    }
  }

  /**
   * 3D Faceted Octahedron (Diamond head shape!).
   */
  addOctahedron(r, ao = 1) {
    const top = [0, r * 1.18, 0];
    const bot = [0, -r * 1.18, 0];
    const f = [0, 0, r];
    const b = [0, 0, -r];
    const l = [-r, 0, 0];
    const ri = [r, 0, 0];

    // Upper 4 faces (CCW outward)
    this.addFlatTri(top, f, ri, ao);
    this.addFlatTri(top, ri, b, ao);
    this.addFlatTri(top, b, l, ao);
    this.addFlatTri(top, l, f, ao);
    // Lower 4 faces
    this.addFlatTri(bot, ri, f, ao * 0.88);
    this.addFlatTri(bot, b, ri, ao * 0.88);
    this.addFlatTri(bot, l, b, ao * 0.88);
    this.addFlatTri(bot, f, l, ao * 0.88);
  }
}

/**
 * Builds the 6 selectable 3D player head geometries matching SKIN_SHAPES!
 */
export function buildHeadGeometry(shapeId) {
  const b = new ClassroomMeshBuilder();
  const R = 0.165;

  if (shapeId === "square") {
    b.addBox(0, 0, 0, R * 1.78, R * 1.78, R * 1.78, 1.0);
  } else if (shapeId === "triangle") {
    // Bold 3D extruded equilateral triangle head
    const pts = [
      [0, R * 1.18],
      [-R * 1.12, -R * 0.86],
      [R * 1.12, -R * 0.86],
    ];
    b.addExtrudedXYPolygon(pts, R * 0.72, 1.0);
  } else if (shapeId === "diamond") {
    b.addOctahedron(R * 1.04, 1.0);
  } else if (shapeId === "star") {
    // 3D extruded 5-pointed star head!
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? R * 1.24 : R * 0.56;
      pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    b.addExtrudedXYPolygon(pts, R * 0.56, 1.0);
  } else if (shapeId === "hexagon") {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI / 2 + (i * Math.PI) / 3;
      pts.push([Math.cos(ang) * R * 1.12, Math.sin(ang) * R * 1.12]);
    }
    b.addExtrudedXYPolygon(pts, R * 0.72, 1.0);
  } else {
    // circle -> smooth 3D sphere head
    b.addSphere(0, 0, 0, R * 1.04, 14, 20, 1.0);
  }
  return b;
}

/**
 * Builds the 3D open hardcover book geometry placed on the desk (local Y = 0 sits flush on desktop!).
 * Returns { cover, pageEdges, leftPage, rightPage, ribbon } builders.
 */
export function buildOpenBookBuilders(scale = 1.0) {
  const PW = 0.21 * scale;
  const PH = 0.295 * scale;
  const HT = 0.018 * scale;
  const CT = 0.005 * scale;
  const S = 0.036 * scale;
  const OV = 0.007 * scale;
  const CW = PW + OV;
  const CH = PH + OV * 2;
  const hz = CH * 0.5;
  const phz = PH * 0.5;

  // 1. Burgundy hardcover boards + flat spine
  const cover = new ClassroomMeshBuilder();
  cover.addBox(-S * 0.5 - CW * 0.5, CT * 0.5, 0, CW, CT, CH, 0.96);
  cover.addBox(S * 0.5 + CW * 0.5, CT * 0.5, 0, CW, CT, CH, 0.96);
  cover.addBox(0, CT * 0.5, 0, S + 0.004, CT, CH, 0.85);

  // 2. Curved gull-wing left & right page surfaces + paper block edges
  const leftPage = new ClassroomMeshBuilder();
  const rightPage = new ClassroomMeshBuilder();
  const pageEdges = new ClassroomMeshBuilder();

  const N = 16;
  const rightPts = [];
  const leftPts = [];
  for (let i = 0; i <= N; i++) {
    const r = i / N;
    const xR = 0.002 + r * (PW + S * 0.45);
    const rise = 1 - Math.pow(1 - r, 4.0);
    const arch = 0.009 * scale * Math.sin(Math.pow(r, 0.75) * Math.PI) * (1 - 0.3 * r);
    const y = CT + 0.005 * scale + (HT - 0.005 * scale) * rise + arch;
    rightPts.push([xR, y]);
    leftPts.push([-xR, y]);
  }

  for (let i = 0; i < N; i++) {
    const r0 = i / N, r1 = (i + 1) / N;
    const p0 = rightPts[i], p1 = rightPts[i + 1];
    const ao0 = 0.56 + 0.44 * Math.min(1, r0 / 0.25);
    const ao1 = 0.56 + 0.44 * Math.min(1, r1 / 0.25);
    // Right page
    rightPage.addFlatQuad(
      [p0[0], p0[1], -phz], [p1[0], p1[1], -phz], [p1[0], p1[1], phz], [p0[0], p0[1], phz],
      [r0, 0], [r1, 0], [r1, 1], [r0, 1], (ao0 + ao1) * 0.5
    );
    // Left page (mirror X, u runs 0 at outer left -> 1 at gutter)
    const lp0 = leftPts[i], lp1 = leftPts[i + 1];
    leftPage.addFlatQuad(
      [lp1[0], lp1[1], -phz], [lp0[0], lp0[1], -phz], [lp0[0], lp0[1], phz], [lp1[0], lp1[1], phz],
      [1 - r1, 0], [1 - r0, 0], [1 - r0, 1], [1 - r1, 1], (ao0 + ao1) * 0.5
    );

    // Front (+Z) & Back (-Z) stacked page edges for both halves
    pageEdges.addFlatQuad(
      [p1[0], p1[1], phz], [p1[0], CT, phz], [p0[0], CT, phz], [p0[0], p0[1], phz],
      [0, 0], [0, 1], [1, 1], [1, 0], 0.9
    );
    pageEdges.addFlatQuad(
      [p0[0], p0[1], -phz], [p0[0], CT, -phz], [p1[0], CT, -phz], [p1[0], p1[1], -phz],
      [0, 0], [0, 1], [1, 1], [1, 0], 0.85
    );
    pageEdges.addFlatQuad(
      [lp0[0], lp0[1], phz], [lp0[0], CT, phz], [lp1[0], CT, phz], [lp1[0], lp1[1], phz],
      [0, 0], [0, 1], [1, 1], [1, 0], 0.9
    );
    pageEdges.addFlatQuad(
      [lp1[0], lp1[1], -phz], [lp1[0], CT, -phz], [lp0[0], CT, -phz], [lp0[0], lp0[1], -phz],
      [0, 0], [0, 1], [1, 1], [1, 0], 0.85
    );
  }

  // Outer left & right vertical page-edge caps
  const prEnd = rightPts[N];
  pageEdges.addFlatQuad(
    [prEnd[0], prEnd[1], -phz], [prEnd[0], CT, -phz], [prEnd[0], CT, phz], [prEnd[0], prEnd[1], phz],
    [0, 0], [0, 1], [1, 1], [1, 0], 0.92
  );
  const plEnd = leftPts[N];
  pageEdges.addFlatQuad(
    [plEnd[0], CT, -phz], [plEnd[0], plEnd[1], -phz], [plEnd[0], plEnd[1], phz], [plEnd[0], CT, phz],
    [0, 0], [0, 1], [1, 1], [1, 0], 0.92
  );

  // 3. Slender crimson bookmark ribbon
  const ribbon = new ClassroomMeshBuilder();
  const rw = 0.004 * scale;
  ribbon.addFlatQuad(
    [-rw, CT + 0.007 * scale, -phz + 0.008],
    [rw, CT + 0.007 * scale, -phz + 0.008],
    [rw, CT + 0.007 * scale, phz + 0.03 * scale],
    [-rw, CT + 0.007 * scale, phz + 0.03 * scale],
    [0, 0], [1, 0], [1, 1], [0, 1], 0.85
  );

  return { cover, pageEdges, leftPage, rightPage, ribbon };
}
