import * as THREE from 'three';

export interface ClothOptions {
  side: -1 | 1;
  cols?: number;
  rows?: number;
  topY?: number;
  bottomY?: number;
  z?: number;
  xOuter?: number;
  xInnerClosed?: number;
  xInnerOpen?: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Pinned Verlet curtain. The top row is pinned to the draw rail; the rest of
 * each 24 by 12 cloth responds to gravity, wind and distance constraints.
 */
export class ClothModel {
  readonly cols: number;
  readonly rows: number;
  readonly count: number;
  readonly pos: Float32Array;
  readonly prev: Float32Array;
  readonly side: -1 | 1;
  readonly topY: number;
  readonly bottomY: number;
  readonly zBase: number;
  readonly xOuter: number;
  readonly xInnerClosed: number;
  readonly xInnerOpen: number;
  draw = 0;
  target = 0;
  private time = 0;

  constructor(options: ClothOptions) {
    this.side = options.side;
    this.cols = options.cols ?? 24;
    this.rows = options.rows ?? 12;
    this.count = (this.cols + 1) * (this.rows + 1);
    this.topY = options.topY ?? 2.7;
    this.bottomY = options.bottomY ?? 1.115;
    this.zBase = options.z ?? 0.315;
    this.xOuter = options.xOuter ?? this.side * 0.955;
    this.xInnerClosed = options.xInnerClosed ?? this.side * 0.012;
    this.xInnerOpen = options.xInnerOpen ?? this.side * 0.74;
    this.pos = new Float32Array(this.count * 3);
    this.prev = new Float32Array(this.count * 3);

    for (let r = 0; r <= this.rows; r += 1) {
      const v = r / this.rows;
      for (let c = 0; c <= this.cols; c += 1) {
        const u = c / this.cols;
        const i = (r * (this.cols + 1) + c) * 3;
        const x = THREE.MathUtils.lerp(this.xOuter, this.xInnerClosed, u);
        const y = THREE.MathUtils.lerp(this.bottomY, this.topY, v);
        const z = this.zBase + 0.021 * Math.sin(u * Math.PI * 6 + v * 0.8);
        this.pos[i] = x;
        this.pos[i + 1] = y;
        this.pos[i + 2] = z;
        this.prev[i] = x;
        this.prev[i + 1] = y;
        this.prev[i + 2] = z;
      }
    }
  }

  setOpen(open: boolean): void {
    this.target = open ? 1 : 0;
  }

  get isOpen(): boolean {
    return this.target > 0.5;
  }

  private innerX(): number {
    return THREE.MathUtils.lerp(this.xInnerClosed, this.xInnerOpen, this.draw);
  }

  private pinTopRow(): void {
    const inner = this.innerX();
    const r = this.rows;
    for (let c = 0; c <= this.cols; c += 1) {
      const u = c / this.cols;
      const i = (r * (this.cols + 1) + c) * 3;
      const x = THREE.MathUtils.lerp(this.xOuter, inner, u);
      this.pos[i] = x;
      this.pos[i + 1] = this.topY;
      this.pos[i + 2] = this.zBase + 0.01 * Math.sin(u * Math.PI * 6);
      this.prev[i] = this.pos[i]!;
      this.prev[i + 1] = this.pos[i + 1]!;
      this.prev[i + 2] = this.pos[i + 2]!;
    }
  }

  private constrain(a: number, b: number, rest: number): void {
    const ax = a * 3;
    const bx = b * 3;
    const dx = this.pos[bx]! - this.pos[ax]!;
    const dy = this.pos[bx + 1]! - this.pos[ax + 1]!;
    const dz = this.pos[bx + 2]! - this.pos[ax + 2]!;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const diff = (dist - rest) / dist;
    this.pos[ax] = this.pos[ax]! + dx * diff * 0.5;
    this.pos[ax + 1] = this.pos[ax + 1]! + dy * diff * 0.5;
    this.pos[ax + 2] = this.pos[ax + 2]! + dz * diff * 0.5;
    this.pos[bx] = this.pos[bx]! - dx * diff * 0.5;
    this.pos[bx + 1] = this.pos[bx + 1]! - dy * diff * 0.5;
    this.pos[bx + 2] = this.pos[bx + 2]! - dz * diff * 0.5;
  }

  step(dt: number, time: number): void {
    this.time = time;
    const speed = 1 / 4.5;
    const delta = this.target - this.draw;
    if (Math.abs(delta) > 1e-5) {
      this.draw += Math.sign(delta) * Math.min(Math.abs(delta), speed * dt);
    }
    this.draw = clamp(this.draw, 0, 1);

    const gravity = -2.2;
    const damping = 0.986;
    const dt2 = dt * dt;

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c <= this.cols; c += 1) {
        const i = (r * (this.cols + 1) + c) * 3;
        const u = c / this.cols;
        const v = r / this.rows;
        const px = this.pos[i]!;
        const py = this.pos[i + 1]!;
        const pz = this.pos[i + 2]!;
        const vx = (px - this.prev[i]!) * damping;
        const vy = (py - this.prev[i + 1]!) * damping;
        const vz = (pz - this.prev[i + 2]!) * damping;
        const windZ = 0.00012 * Math.sin(time * 1.3 + u * 4.2 + v * 0.7);
        const targetZ = this.zBase + 0.023 * Math.sin(u * Math.PI * 6 + v * 0.8 + this.draw * 1.6) * (0.45 + 0.55 * (1 - v));
        this.prev[i] = px;
        this.prev[i + 1] = py;
        this.prev[i + 2] = pz;
        this.pos[i] = px + vx;
        this.pos[i + 1] = py + vy + gravity * dt2;
        this.pos[i + 2] = pz + vz + windZ + (targetZ - pz) * 0.018;
      }
    }

    this.pinTopRow();
    const width = Math.abs(this.xOuter - this.innerX());
    const restH = width / this.cols;
    const restV = (this.topY - this.bottomY) / this.rows;

    for (let iteration = 0; iteration < 5; iteration += 1) {
      for (let r = 0; r < this.rows; r += 1) {
        for (let c = 0; c < this.cols; c += 1) {
          const a = r * (this.cols + 1) + c;
          this.constrain(a, a + 1, restH);
        }
      }
      for (let r = 0; r < this.rows; r += 1) {
        for (let c = 0; c <= this.cols; c += 1) {
          const a = r * (this.cols + 1) + c;
          this.constrain(a, a + (this.cols + 1), restV);
        }
      }
      this.pinTopRow();
    }
  }
}

export class StageCurtain {
  readonly model: ClothModel;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly fringe: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly geometry: THREE.BufferGeometry;
  private readonly positions: Float32Array;
  private readonly fringePositions: Float32Array;

  constructor(model: ClothModel, material: THREE.Material) {
    this.model = model;
    this.geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array(model.count * 3);
    const uvs = new Float32Array(model.count * 2);
    const indices: number[] = [];
    for (let r = 0; r <= model.rows; r += 1) {
      for (let c = 0; c <= model.cols; c += 1) {
        const i = r * (model.cols + 1) + c;
        uvs[i * 2] = c / model.cols;
        uvs[i * 2 + 1] = r / model.rows;
      }
    }
    for (let r = 0; r < model.rows; r += 1) {
      for (let c = 0; c < model.cols; c += 1) {
        const a = r * (model.cols + 1) + c;
        const b = a + 1;
        const d = a + (model.cols + 1);
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.name = model.side < 0 ? 'LIVE_CurtainL' : 'LIVE_CurtainR';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;

    this.fringePositions = new Float32Array((model.cols + 1) * 3);
    const fringeGeometry = new THREE.BufferGeometry();
    fringeGeometry.setAttribute('position', new THREE.BufferAttribute(this.fringePositions, 3));
    this.fringe = new THREE.Line(
      fringeGeometry,
      new THREE.LineBasicMaterial({ color: 0xe2b45f, transparent: true, opacity: 0.85 }),
    );
    this.fringe.frustumCulled = false;
    this.copyPositions();
  }

  addTo(parent: THREE.Object3D): void {
    parent.add(this.mesh);
    parent.add(this.fringe);
  }

  copyPositions(): void {
    const { count, cols, pos } = this.model;
    this.positions.set(pos);
    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
    for (let c = 0; c <= cols; c += 1) {
      const src = c * 3;
      const dst = c * 3;
      this.fringePositions[dst] = pos[src]!;
      this.fringePositions[dst + 1] = pos[src + 1]! - 0.006;
      this.fringePositions[dst + 2] = pos[src + 2]! + 0.008;
    }
    const fringeAttr = this.fringe.geometry.getAttribute('position') as THREE.BufferAttribute;
    fringeAttr.needsUpdate = true;
    void count;
  }
}
