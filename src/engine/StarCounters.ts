import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

const FIXED_STEP = 1 / 120;
const RADIUS = 0.028;

interface Spawn {
  offset: [number, number, number];
  velocity: [number, number, number];
}

const SPAWNS: readonly Spawn[] = [
  { offset: [-0.065, 0.02, 0.02], velocity: [-0.32, 0.35, 0.12] },
  { offset: [0.0, 0.06, -0.01], velocity: [0.09, 0.48, 0.22] },
  { offset: [0.07, 0.01, 0.03], velocity: [0.36, 0.25, 0.07] },
];

interface FallbackBody {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

/**
 * Three loose brass star counters are the only Rapier rigid bodies in the
 * production. They spill from the Moon's hopper when Act III begins.
 */
export class StarCounters {
  private world: RAPIER.World | null = null;
  private bodies: RAPIER.RigidBody[] = [];
  private meshes: THREE.Mesh[] = [];
  private fallback: FallbackBody[] = [];
  private accumulator = 0;
  private spilled = false;
  private scene: THREE.Scene | null = null;
  private material: THREE.MeshStandardMaterial | null = null;
  private geometry: THREE.SphereGeometry | null = null;

  async init(scene: THREE.Scene): Promise<boolean> {
    this.scene = scene;
    this.geometry = new THREE.SphereGeometry(RADIUS, 20, 12);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xe2b45f,
      metalness: 1,
      roughness: 0.2,
      emissive: 0x7a4418,
      emissiveIntensity: 0.35,
    });
    try {
      await RAPIER.init();
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = FIXED_STEP;
      // Stage floor: its top is y = 1.115.
      const floor = world.createCollider(
        RAPIER.ColliderDesc.cuboid(1.0, 0.035, 0.56).setTranslation(0, 1.08, -0.195).setFriction(0.72).setRestitution(0.22),
      );
      void floor;
      for (const x of [-0.985, 0.985]) {
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.025, 0.25, 0.56).setTranslation(x, 1.3, -0.195));
      }
      for (const z of [-0.67, 0.285]) {
        world.createCollider(RAPIER.ColliderDesc.cuboid(1.0, 0.25, 0.025).setTranslation(0, 1.3, z));
      }
      this.world = world;
      return true;
    } catch {
      this.world = null;
      return false;
    }
  }

  get isRapierActive(): boolean {
    return this.world !== null;
  }

  get hasSpilled(): boolean {
    return this.spilled;
  }

  spill(origin: [number, number, number]): void {
    if (this.spilled || !this.scene || !this.geometry || !this.material) return;
    this.spilled = true;
    for (const spawn of SPAWNS) {
      const px = origin[0] + spawn.offset[0];
      const py = origin[1] + spawn.offset[1];
      const pz = origin[2] + spawn.offset[2];
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.name = 'LIVE_StarCounter';
      mesh.position.set(px, py, pz);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
      if (this.world) {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(px, py, pz)
            .setLinearDamping(0.12)
            .setAngularDamping(0.25)
            .setCcdEnabled(true),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.ball(RADIUS).setDensity(7.4).setRestitution(0.46).setFriction(0.48),
          body,
        );
        body.setLinvel({ x: spawn.velocity[0], y: spawn.velocity[1], z: spawn.velocity[2] }, true);
        body.setAngvel({ x: 2.1, y: 1.3, z: 0.6 }, true);
        this.bodies.push(body);
      } else {
        this.fallback.push({
          position: new THREE.Vector3(px, py, pz),
          velocity: new THREE.Vector3(spawn.velocity[0], spawn.velocity[1], spawn.velocity[2]),
        });
      }
    }
  }

  reset(): void {
    if (this.world) {
      for (const body of this.bodies) this.world.removeRigidBody(body);
    }
    for (const mesh of this.meshes) {
      mesh.parent?.remove(mesh);
    }
    this.bodies = [];
    this.meshes = [];
    this.fallback = [];
    this.accumulator = 0;
    this.spilled = false;
  }

  step(dt: number): void {
    if (!this.spilled) return;
    this.accumulator += dt;
    let guard = 0;
    while (this.accumulator >= FIXED_STEP && guard < 24) {
      this.world?.step();
      if (this.fallback.length) {
        for (const body of this.fallback) {
          body.velocity.y -= 9.81 * FIXED_STEP;
          body.position.addScaledVector(body.velocity, FIXED_STEP);
          if (body.position.y < 1.115 + RADIUS) {
            body.position.y = 1.115 + RADIUS;
            body.velocity.y = Math.abs(body.velocity.y) * 0.4;
            body.velocity.x *= 0.86;
            body.velocity.z *= 0.86;
          }
        }
      }
      this.accumulator -= FIXED_STEP;
      guard += 1;
    }
    if (this.world) {
      for (let i = 0; i < this.bodies.length; i += 1) {
        const body = this.bodies[i]!;
        const mesh = this.meshes[i]!;
        const p = body.translation();
        const q = body.rotation();
        mesh.position.set(p.x, p.y, p.z);
        mesh.quaternion.set(q.x, q.y, q.z, q.w);
      }
    } else {
      for (let i = 0; i < this.fallback.length; i += 1) {
        this.meshes[i]!.position.copy(this.fallback[i]!.position);
      }
    }
  }
}

