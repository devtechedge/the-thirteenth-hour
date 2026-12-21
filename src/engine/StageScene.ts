import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { AudioDirector } from './AudioDirector';
import { ClothModel, StageCurtain } from './CurtainCloth';
import { QualityGovernor, QUALITY, initialTierFor, type QualitySettings, type QualityTier } from './quality';
import { StarCounters } from './StarCounters';
import { ACTS, TheatreClock, visualGearAngles, type TheatricalSnapshot } from './TheatreClock';
import { astronomerPose, cameraPreset, hatchOpen, mothPosition, moonRise, type CameraPreset } from '../content/masque';
import type { InspectId } from '../content/placards';
import type { HudState } from '../state/theatreStore';

const FIXED_STEP = 1 / 120;
const BASE_DUST = 240;
const INSPECT_NAMES: ReadonlyArray<readonly [string, InspectId]> = [
  ['ACT_Astronomer', 'astronomer'],
  ['AST_', 'astronomer'],
  ['ACT_Moth', 'moth'],
  ['MOTH_', 'moth'],
  ['PROP_Moon', 'moon'],
  ['MOON_', 'moon'],
  ['MECH_Mainspring', 'mainspring'],
  ['SPRING_Coils', 'mainspring'],
  ['KEY_Winding', 'mainspring'],
  ['MECH_GearTrain', 'gears'],
  ['GEAR_', 'gears'],
  ['LAMP_Footlights', 'footlights'],
];

interface StageCallbacks {
  onHud: (patch: Partial<HudState>) => void;
}

interface CameraTransition {
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromFov: number;
  toFov: number;
  elapsed: number;
  duration: number;
}

interface DebugWindow extends Window {
  __SCENE_STATE__?: { frame: number; t: number; running: boolean };
  __THEATRE__?: Record<string, unknown>;
  __QUALITY__?: QualityTier;
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.36 },
    uGrain: { value: 0.0035 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.86, 0.24, length(q * vec2(1.08, 1.0)));
      c.rgb *= mix(1.0, 0.52 + 0.48 * vig, uVignette);
      float grain = (hash(vUv * vec2(1920.0, 1080.0) + floor(uTime * 24.0)) - 0.5) * uGrain;
      c.rgb += grain;
      gl_FragColor = c;
    }
  `,
};

function inspectIdFor(object: THREE.Object3D): InspectId | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    for (const [prefix, id] of INSPECT_NAMES) {
      if (current.name === prefix || current.name.startsWith(prefix)) return id;
    }
    current = current.parent;
  }
  return null;
}

function firstMaterial(material: THREE.Material | THREE.Material[]): THREE.Material {
  return Array.isArray(material) ? material[0]! : material;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,224,174,0.95)');
    gradient.addColorStop(0.20, 'rgba(255,177,96,0.48)');
    gradient.addColorStop(0.55, 'rgba(255,138,54,0.10)');
    gradient.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class StageScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: StageCallbacks;
  private readonly clock = new TheatreClock();
  private readonly audio = new AudioDirector();
  private readonly counters = new StarCounters();
  private readonly nodes = new Map<string, THREE.Object3D>();
  private readonly basePositions = new Map<THREE.Object3D, THREE.Vector3>();
  private readonly baseRotations = new Map<THREE.Object3D, THREE.Euler>();
  private readonly scene = new THREE.Scene();
  private readonly governor: QualityGovernor;
  private readonly fixedOverride: boolean;
  private quality: QualitySettings;
  private renderer!: THREE.WebGLRenderer;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private keySpot!: THREE.SpotLight;
  private moonSpot!: THREE.SpotLight;
  private hemi!: THREE.HemisphereLight;
  private footSpots: THREE.SpotLight[] = [];
  private gasGlowMaterials: THREE.MeshStandardMaterial[] = [];
  private sparkMaterials: THREE.MeshStandardMaterial[] = [];
  private lampSprites: THREE.Sprite[] = [];
  private beamMaterials: Array<{ material: THREE.ShaderMaterial; base: number }> = [];
  private dust: THREE.Points | null = null;
  private dustBase: Float32Array | null = null;
  private glowTexture: THREE.CanvasTexture | null = null;
  private curtains: [StageCurtain, StageCurtain] | null = null;
  private pickables: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private transition: CameraTransition | null = null;
  private cameraPresetId: CameraPreset['id'] = 'audience';
  private winding = false;
  private curtainTargetOpen = false;
  private gas = 0.78;
  private muted = false;
  private raf = 0;
  private frameCount = 0;
  private lastFrameTime = 0;
  private startTime = 0;
  private accumulator = 0;
  private hudAccumulator = 0;
  private fpsElapsed = 0;
  private fpsFrames = 0;
  private disposed = false;
  private pointerDown: { id: number; x: number; y: number; time: number } | null = null;
  private hintTimer: number | null = null;
  private moonBasePosition = new THREE.Vector3(0.4, 2.04, -0.43);
  private lastFps = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: StageCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const params = new URLSearchParams(window.location.search);
    const override = params.get('quality');
    const nav = navigator as Navigator & { deviceMemory?: number };
    const initial = initialTierFor(window.innerWidth, nav.deviceMemory, override);
    this.fixedOverride = override === 'high' || override === 'medium' || override === 'low';
    this.quality = QUALITY[initial];
    this.governor = new QualityGovernor(initial, !this.fixedOverride);
  }

  async init(): Promise<void> {
    const preserveForGate = new URLSearchParams(window.location.search).has('gate');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: preserveForGate,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x03070b, 1);
    this.renderer.domElement.setAttribute('aria-label', 'The Thirteenth Hour: an interactive clockwork puppet theatre');
    this.renderer.domElement.setAttribute('role', 'application');
    this.renderer.domElement.tabIndex = 0;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.04, 60);
    const startPreset = cameraPreset('audience');
    this.camera.position.set(...startPreset.position);
    this.camera.fov = startPreset.fov;
    this.camera.updateProjectionMatrix();

    this.scene.background = new THREE.Color(0x03070b);
    this.scene.fog = new THREE.FogExp2(0x03070b, 0.018);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.18;
      pmrem.dispose();
    } catch {
      // Environment reflections are optional; direct lights carry the scene.
    }

    this.setupLights();
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.72;
    this.controls.panSpeed = 0.62;
    this.controls.minDistance = 1.1;
    this.controls.maxDistance = 12.5;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.525;
    this.controls.target.set(...startPreset.target);
    this.controls.update();

    this.callbacks.onHud({ phase: 'loading', loadingProgress: 0.08 });
    const loader = new GLTFLoader();
    const base = import.meta.env.BASE_URL;
    const theatre = await this.loadModel(loader, `${base}assets/theatre.glb`, (p) => {
      this.callbacks.onHud({ loadingProgress: 0.08 + p * 0.44 });
    });
    this.scene.add(theatre.scene);
    this.callbacks.onHud({ loadingProgress: 0.54 });
    const automata = await this.loadModel(loader, `${base}assets/automata.glb`, (p) => {
      this.callbacks.onHud({ loadingProgress: 0.54 + p * 0.30 });
    });
    this.scene.add(automata.scene);
    this.callbacks.onHud({ loadingProgress: 0.88 });

    this.indexNodes(theatre.scene);
    this.indexNodes(automata.scene);
    this.tuneMaterials(theatre.scene);
    this.tuneMaterials(automata.scene);
    this.setupCurtains();
    this.setupPickables(theatre.scene);
    this.setupPickables(automata.scene);
    this.setupDust();
    this.setupLampSprites();
    this.setupBeams();

    const rapierOk = await this.counters.init(this.scene);
    this.callbacks.onHud({ loadingProgress: 0.97, rapier: rapierOk });

    this.setupPost();
    this.resize();
    this.applyGas();
    this.applyClockVisuals(0, 0);
    this.bindEvents();
    this.exposeDebugApi(rapierOk);
    this.lastFrameTime = performance.now();
    this.startTime = this.lastFrameTime;
    this.raf = requestAnimationFrame(this.frame);
    this.callbacks.onHud({ phase: 'ready', loadingProgress: 1, hint: null });
    this.emitHud(true);
  }

  private loadModel(loader: GLTFLoader, url: string, onProgress: (p: number) => void): Promise<GLTF> {
    return new Promise<GLTF>((resolve, reject) => {
      loader.load(
        url,
        (gltf) => resolve(gltf),
        (event) => {
          if (event.total > 0) onProgress(Math.min(1, event.loaded / event.total));
          else onProgress(0.5);
        },
        (error) => reject(error instanceof Error ? error : new Error(String(error))),
      );
    });
  }

  private setupLights(): void {
    this.hemi = new THREE.HemisphereLight(0x8faed0, 0x160c0a, 0.32);
    this.scene.add(this.hemi);

    const key = new THREE.SpotLight(0xffd0a0, 140, 28, 0.5, 0.78, 2);
    key.position.set(2.8, 4.6, 5.7);
    key.target.position.set(0, 1.56, -0.03);
    key.castShadow = true;
    key.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.018;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 24;
    this.scene.add(key, key.target);
    this.keySpot = key;

    const moon = new THREE.SpotLight(0x93b4e6, 44, 24, 0.58, 1.0, 2);
    moon.position.set(-2.8, 4.1, 2.4);
    moon.target.position.set(0.12, 1.72, -0.15);
    moon.castShadow = false;
    this.scene.add(moon, moon.target);
    this.moonSpot = moon;

    for (const x of [-0.5, 0.5]) {
      const spot = new THREE.SpotLight(0xffa14f, 10, 6.5, 0.6, 0.9, 2);
      spot.position.set(x, 1.4, 0.52);
      spot.target.position.set(x * 0.3, 1.62, -0.2);
      spot.castShadow = false;
      this.scene.add(spot, spot.target);
      this.footSpots.push(spot);
    }

    const moonPractical = new THREE.PointLight(0xbfd5ff, 1.4, 2.4, 2);
    moonPractical.position.set(0.4, 2.15, -0.32);
    this.scene.add(moonPractical);
  }

  private indexNodes(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj.name) this.nodes.set(obj.name, obj);
    });
  }

  private node(name: string): THREE.Object3D | undefined {
    return this.nodes.get(name);
  }

  private remember(name: string): THREE.Object3D | undefined {
    const obj = this.node(name);
    if (!obj) return undefined;
    this.basePositions.set(obj, obj.position.clone());
    this.baseRotations.set(obj, obj.rotation.clone());
    return obj;
  }

  private tuneMaterials(root: THREE.Object3D): void {
    const seen = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (seen.has(material)) continue;
        seen.add(material);
        const name = material.name || '';
        const standard = material as THREE.MeshStandardMaterial;
        if (name.includes('VelvetOxblood')) {
          standard.side = THREE.DoubleSide;
          standard.roughness = 1;
          standard.metalness = 0;
          standard.envMapIntensity = 0.25;
          standard.color.setHex(0xa45a69);
          if ((material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
            const physical = material as THREE.MeshPhysicalMaterial;
            physical.sheen = 0.55;
            physical.sheenRoughness = 0.55;
            physical.sheenColor.setHex(0x6f1d2d);
          }
        } else if (name.includes('VelvetMidnight')) {
          standard.roughness = 0.78;
          standard.envMapIntensity = 0.45;
          if ((material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
            const physical = material as THREE.MeshPhysicalMaterial;
            physical.sheen = 1;
            physical.sheenRoughness = 0.5;
            physical.sheenColor.setHex(0x334b86);
          }
        } else if (name.includes('Brass')) {
          standard.envMapIntensity = 1.25;
        } else if (name.includes('Porcelain')) {
          standard.roughness = 0.32;
          standard.envMapIntensity = 0.95;
        } else if (name.includes('StageFloor')) {
          standard.envMapIntensity = 1.15;
        } else if (name.includes('Lacquer')) {
          standard.color.setHex(0x6d6f78);
          standard.roughness = 0.48;
          standard.envMapIntensity = 0.22;
        } else if (name.includes('Backdrop')) {
          standard.roughness = 0.9;
          standard.envMapIntensity = 0.35;
        } else if (name.includes('GlassWarm')) {
          const physical = material as THREE.MeshPhysicalMaterial;
          physical.transparent = true;
          physical.opacity = 0.58;
          physical.depthWrite = false;
          physical.roughness = 0.18;
          physical.metalness = 0;
          physical.emissive.setHex(0xff8c2a);
          physical.emissiveIntensity = 0.95;
          physical.color.setHex(0xffb86a);
          if (physical.isMeshPhysicalMaterial) physical.transmission = 0;
          this.gasGlowMaterials.push(physical);
        } else if (name.includes('GlassClear')) {
          const physical = material as THREE.MeshPhysicalMaterial;
          physical.transparent = true;
          physical.opacity = 0.14;
          physical.depthWrite = false;
          physical.roughness = 0.06;
          if (physical.isMeshPhysicalMaterial) physical.transmission = 0;
          physical.envMapIntensity = 1.0;
        } else if (name.includes('MothSpark')) {
          standard.emissive.setHex(0xffd07c);
          standard.emissiveIntensity = 1.4;
          this.sparkMaterials.push(standard);
        } else if (name.includes('MothWing')) {
          standard.side = THREE.DoubleSide;
          standard.roughness = 0.56;
        } else if (name.includes('AlabasterMoon')) {
          standard.color.setHex(0x766a58);
          standard.emissiveIntensity = 0.035;
          standard.roughness = 0.68;
          standard.envMapIntensity = 0.2;
        } else if (name.includes('Brocade')) {
          standard.roughness = 0.72;
        } else if (name.includes('Lens')) {
          standard.emissiveIntensity = 0.4;
        }
        material.needsUpdate = true;
      }
    });
  }

  private setupCurtains(): void {
    const staticL = this.node('CUR_CurtainL');
    const staticR = this.node('CUR_CurtainR');
    if (staticL) staticL.visible = false;
    if (staticR) staticR.visible = false;
    const source = staticL ? firstMaterial((staticL as THREE.Mesh).material) : null;
    const material = source ? source.clone() : new THREE.MeshPhysicalMaterial({ color: 0x5c1623, roughness: 0.84 });
    material.name = 'MAT_LiveVelvet';
    material.side = THREE.DoubleSide;
    const physical = material as THREE.MeshPhysicalMaterial;
    if (physical.isMeshPhysicalMaterial) {
      physical.sheen = 0.55;
      physical.sheenRoughness = 0.55;
      physical.sheenColor.setHex(0x6f1d2d);
    }
    const left = new StageCurtain(new ClothModel({ side: -1 }), material);
    const right = new StageCurtain(new ClothModel({ side: 1 }), material);
    left.addTo(this.scene);
    right.addTo(this.scene);
    this.curtains = [left, right];
  }

  private setupPickables(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (inspectIdFor(mesh)) this.pickables.push(mesh);
    });
  }

  private setupDust(): void {
    this.glowTexture = makeGlowTexture();
    const positions = new Float32Array(BASE_DUST * 3);
    this.dustBase = new Float32Array(BASE_DUST * 3);
    const rand = seededRandom(1313);
    for (let i = 0; i < BASE_DUST; i += 1) {
      const x = (rand() - 0.5) * 4.3;
      const y = 0.68 + rand() * 2.9;
      const z = -0.5 + rand() * 1.65;
      this.dustBase[i * 3] = x;
      this.dustBase[i * 3 + 1] = y;
      this.dustBase[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setDrawRange(0, Math.min(BASE_DUST, this.quality.dustCount));
    const material = new THREE.PointsMaterial({
      color: 0xffd7a0,
      size: 0.028,
      map: this.glowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.dust = new THREE.Points(geometry, material);
    this.dust.name = 'LIVE_DustMotes';
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  private setupLampSprites(): void {
    if (!this.glowTexture) return;
    for (let i = 0; i < 6; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffb565,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(-0.75 + i * 0.3, 1.25, 0.34);
      sprite.scale.set(0.25, 0.25, 1);
      sprite.name = 'LIVE_LampHalo' + i;
      this.scene.add(sprite);
      this.lampSprites.push(sprite);
    }
  }

  private setupBeams(): void {
    const makeBeam = (from: THREE.Vector3, to: THREE.Vector3, radius: number, color: number, opacity: number) => {
      const direction = from.clone().sub(to);
      const length = direction.length();
      const geometry = new THREE.ConeGeometry(radius, length, 32, 1, true);
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vView;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec3 vNormal;
          varying vec3 vView;
          varying vec2 vUv;
          void main() {
            float facing = abs(dot(normalize(vNormal), normalize(vView)));
            float soft = pow(facing, 1.8);
            float along = smoothstep(0.0, 0.38, vUv.y) * (0.3 + 0.7 * vUv.y);
            gl_FragColor = vec4(uColor, soft * along * uOpacity);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      mesh.name = 'LIVE_LightShaft';
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.beamMaterials.push({ material, base: opacity });
    };
    makeBeam(this.keySpot.position.clone(), new THREE.Vector3(0, 1.56, -0.03), 1.55, 0xffb56b, 0.05);
    makeBeam(this.moonSpot.position.clone(), new THREE.Vector3(0.12, 1.72, -0.15), 1.15, 0x74a7ff, 0.035);
  }

  private setupPost(): void {
    if (!this.quality.post) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)), 0.22, 0.42, 1.45);
    composer.addPass(bloom);
    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloom;
    this.gradePass = grade;
  }

  private resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    if (this.camera) {
      this.camera.aspect = width / height;
      if (!this.transition) this.camera.fov = this.responsiveFov(cameraPreset(this.cameraPresetId).fov);
      this.camera.updateProjectionMatrix();
    }
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
  }

  private responsiveFov(baseFov: number): number {
    const aspect = Math.max(0.35, window.innerWidth / Math.max(1, window.innerHeight));
    if (aspect >= 0.82) return baseFov;
    const factor = 0.82 / aspect;
    return THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov / 2)) * factor),
    );
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleResize = (): void => {
    if (!this.disposed) this.resize();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.pointerDown = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || down.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (moved > 7 || performance.now() - down.time > 650) return;
    this.pick(event.clientX, event.clientY);
  };

  private pick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    let found: InspectId | null = null;
    for (const hit of hits) {
      const id = inspectIdFor(hit.object);
      if (id) {
        found = id;
        break;
      }
    }
    this.callbacks.onHud({ placard: found });
  }

  private exposeDebugApi(rapierOk: boolean): void {
    const win = window as DebugWindow;
    win.__THEATRE__ = {
      ready: true,
      getSnapshot: () => this.debugSnapshot(rapierOk),
      windByDegrees: (degrees: number) => this.clock.windByDegrees(degrees),
      addEnergy: (amount: number) => this.clock.addEnergy(amount),
      setCurtainOpen: (open: boolean) => this.setCurtainOpen(open),
      setGas: (value: number) => this.setGas(value),
      pickId: (id: InspectId | null) => this.callbacks.onHud({ placard: id }),
      getClock: () => this.clock.snapshot(),
      getQuality: () => this.quality.tier,
      setEnergy: (amount: number) => this.debugSetEnergy(amount),
      screenPointForNode: (name: string) => this.screenPointForNode(name),
    };
  }

  private debugSetEnergy(amount: number): void {
    this.clock.setEnergy(amount);
  }

  private screenPointForNode(name: string): { x: number; y: number } | null {
    const obj = this.nodes.get(name);
    if (!obj) return null;
    obj.updateWorldMatrix(true, true);
    const center = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
    center.project(this.camera);
    return {
      x: (center.x * 0.5 + 0.5) * window.innerWidth,
      y: (-center.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  private debugSnapshot(rapierOk?: boolean) {
    return {
      ...this.clock.snapshot(),
      curtainOpen: this.curtainTargetOpen,
      curtainDraw: this.curtains ? this.curtains[0].model.draw : 0,
      gas: this.gas,
      muted: this.muted,
      cameraPreset: this.cameraPresetId,
      quality: this.quality.tier,
      rapier: rapierOk ?? this.counters.isRapierActive,
      starCountersSpilled: this.counters.hasSpilled,
      frames: this.frameCount,
      audioUnlocked: this.audio.isUnlocked,
      fps: this.lastFps,
      camera: {
        position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
        target: [this.controls.target.x, this.controls.target.y, this.controls.target.z],
        fov: this.camera.fov,
      },
    };
  }

  private setCurtainOpen(open: boolean): void {
    this.curtainTargetOpen = open;
    this.curtains?.[0].model.setOpen(open);
    this.curtains?.[1].model.setOpen(open);
    this.emitHud(true);
  }

  toggleCurtain(): void {
    this.audio.unlock();
    this.setCurtainOpen(!this.curtainTargetOpen);
    this.audio.playRustle();
  }

  setWinding(active: boolean): void {
    if (active) this.audio.unlock();
    this.winding = active;
  }

  unlockAudio(): void {
    this.audio.unlock();
  }

  strike(): boolean {
    this.audio.unlock();
    if (!this.clock.strike()) {
      this.showHint('The reserve is empty. Hold WIND to turn the mainspring.');
      return false;
    }
    this.callbacks.onHud({ hint: null });
    this.setCurtainOpen(true);
    this.counters.reset();
    this.audio.chime();
    this.emitHud(true);
    return true;
  }

  togglePause(): boolean {
    this.audio.unlock();
    if (!this.clock.togglePause()) {
      if (this.clock.energy <= 0) this.showHint('The reserve is empty. Hold WIND to turn the mainspring.');
      else this.callbacks.onHud({ hint: null });
      this.emitHud(true);
      return false;
    }
    this.callbacks.onHud({ hint: null });
    this.setCurtainOpen(true);
    this.emitHud(true);
    return true;
  }

  restart(): boolean {
    this.audio.unlock();
    if (!this.clock.restart()) {
      this.showHint('The reserve is empty. Hold WIND to turn the mainspring.');
      return false;
    }
    this.callbacks.onHud({ hint: null });
    this.setCurtainOpen(true);
    this.counters.reset();
    this.emitHud(true);
    return true;
  }

  jumpToAct(index: number): boolean {
    this.audio.unlock();
    if (!this.clock.jumpToAct(index)) {
      this.showHint('The reserve is empty. Hold WIND to turn the mainspring.');
      return false;
    }
    this.callbacks.onHud({ hint: null });
    this.setCurtainOpen(true);
    this.counters.reset();
    this.audio.chime();
    this.emitHud(true);
    return true;
  }

  setGas(value: number): void {
    this.audio.unlock();
    this.gas = Math.min(1, Math.max(0, value / 100));
    this.applyGas();
    this.emitHud(true);
  }

  private applyGas(): void {
    const gasFactor = 0.22 + 0.78 * this.gas;
    const dim = this.clock.frozen ? 0.62 : 1;
    for (const material of this.gasGlowMaterials) {
      material.emissiveIntensity = 1.12 * gasFactor * dim;
    }
    for (const material of this.sparkMaterials) {
      material.emissiveIntensity = 1.4 * (0.45 + 0.55 * this.gas) * dim;
    }
    for (const sprite of this.lampSprites) {
      (sprite.material as THREE.SpriteMaterial).opacity = (0.07 + 0.22 * this.gas) * dim;
    }
    const curtainReveal = this.curtains ? Math.min(1, Math.max(0, this.curtains[0].model.draw)) : 0;
    for (const spot of this.footSpots) {
      spot.intensity = 18 * gasFactor * dim * curtainReveal;
    }
    if (this.hemi) this.hemi.intensity = 0.26 + 0.08 * this.gas;
    for (const beam of this.beamMaterials) {
      beam.material.uniforms.uOpacity!.value = beam.base * (0.35 + 0.65 * gasFactor) * dim;
    }
  }

  toggleMute(): void {
    this.audio.unlock();
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.emitHud(true);
  }

  setCameraPreset(id: CameraPreset['id']): void {
    const preset = cameraPreset(id);
    if (preset.id === this.cameraPresetId && !this.transition) return;
    this.cameraPresetId = preset.id;
    this.transition = {
      fromPosition: this.camera.position.clone(),
      toPosition: new THREE.Vector3(...preset.position),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...preset.target),
      fromFov: this.camera.fov,
      toFov: this.responsiveFov(preset.fov),
      elapsed: 0,
      duration: 1.15,
    };
    this.controls.enabled = false;
    this.callbacks.onHud({ cameraPreset: preset.id });
  }

  cycleCamera(): void {
    const order: CameraPreset['id'][] = ['audience', 'footlights', 'mechanism', 'moth'];
    const index = order.indexOf(this.cameraPresetId);
    this.setCameraPreset(order[(index + 1) % order.length]!);
  }

  setPlacard(id: InspectId | null): void {
    this.callbacks.onHud({ placard: id });
  }

  private showHint(message: string): void {
    this.callbacks.onHud({ hint: message });
    if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => {
      this.callbacks.onHud({ hint: null });
      this.hintTimer = null;
    }, 5200);
  }

  private updateTransition(dt: number): void {
    const tr = this.transition;
    if (!tr) return;
    tr.elapsed += dt;
    const raw = Math.min(1, tr.elapsed / tr.duration);
    const k = raw < 0.5 ? 4 * raw * raw * raw : 1 - (-2 * raw + 2) ** 3 / 2;
    this.camera.position.lerpVectors(tr.fromPosition, tr.toPosition, k);
    this.controls.target.lerpVectors(tr.fromTarget, tr.toTarget, k);
    this.camera.fov = THREE.MathUtils.lerp(tr.fromFov, tr.toFov, k);
    this.camera.updateProjectionMatrix();
    if (raw >= 1) {
      this.transition = null;
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  private step(dt: number): void {
    this.clock.update(dt, { winding: this.winding });
    if (this.curtains) {
      const time = this.startTime > 0 ? (performance.now() - this.startTime) / 1000 : 0;
      this.curtains[0].model.step(dt, time);
      this.curtains[1].model.step(dt, time);
    }
    this.counters.step(dt);
    if (this.clock.performanceTime >= ACTS[2]!.start && !this.counters.hasSpilled) {
      const p = this.moonBasePosition;
      this.counters.spill([p.x, p.y + 0.04, p.z + 0.08]);
    }
  }

  private setRotationZ(name: string, z: number): void {
    const obj = this.nodes.get(name);
    if (!obj) return;
    const base = this.baseRotations.get(obj);
    obj.rotation.z = (base?.z ?? 0) + z;
  }

  private applyClockVisuals(dt: number, wallTime: number): void {
    const snapshot = this.clock.snapshot();
    const t = snapshot.performanceTime;
    const energy = snapshot.energyRatio;
    if (this.curtains) {
      this.curtains[0].copyPositions();
      this.curtains[1].copyPositions();
    }
    const gears = visualGearAngles(snapshot.camshaftAngle);
    this.setRotationZ('GEAR_Great', gears.great);
    this.setRotationZ('GEAR_Second', gears.second);
    this.setRotationZ('GEAR_Pinion', gears.pinion);
    this.setRotationZ('KEY_Winding', THREE.MathUtils.degToRad(snapshot.windingAngleDeg));
    this.setRotationZ('SPRING_Coils', -snapshot.camshaftAngle * 0.6);
    const coils = this.node('SPRING_Coils');
    if (coils) {
      const s = 0.92 + 0.08 * energy;
      coils.scale.set(
        (this.basePositions.get(coils) ? 1 : 1) * s,
        s,
        1,
      );
    }

    const moon = this.nodes.get('PROP_Moon');
    if (moon) {
      moon.position.copy(this.moonBasePosition);
      moon.position.y += 0.36 * moonRise(t);
      moon.rotation.z = 0.05 * Math.sin(t * 0.55);
    }
    const hatch = this.nodes.get('BACK_Hatch');
    if (hatch) {
      const base = this.basePositions.get(hatch) ?? new THREE.Vector3(0, 2.32, -0.645);
      const open = hatchOpen(t);
      hatch.position.set(base.x, base.y + 0.36 * open, base.z);
      hatch.rotation.z = 0.4 * open;
    }
    const moth = this.nodes.get('ACT_Moth');
    if (moth) {
      const p = mothPosition(t, energy);
      moth.position.set(p[0], p[1], p[2]);
      moth.rotation.y = 0.18 * Math.sin(t * 0.9);
      moth.rotation.z = 0.06 * Math.sin(t * 0.7);
    }
    const wingL = this.nodes.get('MOTH_WingL');
    const wingR = this.nodes.get('MOTH_WingR');
    if (wingL && wingR) {
      const active = snapshot.playing && !snapshot.frozen;
      const flutterHz = 6 + 3 * energy;
      const phase = t * 2 * Math.PI * flutterHz;
      const amplitude = active ? 0.2 + 0.42 * energy : 0.025;
      const flap = Math.sin(phase) * amplitude;
      wingL.rotation.z = -flap;
      wingR.rotation.z = flap;
    }
    const astronomer = this.nodes.get('ACT_Astronomer');
    if (astronomer) {
      const base = this.basePositions.get(astronomer) ?? new THREE.Vector3(-0.26, 1.115, -0.04);
      const pose = astronomerPose(t);
      astronomer.position.copy(base);
      astronomer.position.y += snapshot.playing && !snapshot.frozen ? 0.005 * Math.abs(Math.sin(t * 2.5)) : 0;
      astronomer.rotation.y = pose.turn;
      astronomer.rotation.x = pose.lean;
    }
    const telescope = this.nodes.get('AST_Telescope');
    if (telescope) {
      const pose = astronomerPose(t);
      const base = this.baseRotations.get(telescope);
      telescope.rotation.z = (base?.z ?? 0) + pose.telescopeTilt;
    }

    if (this.dust && this.dustBase) {
      const attr = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
      const positions = attr.array as Float32Array;
      const count = Math.min(BASE_DUST, this.quality.dustCount);
      for (let i = 0; i < count; i += 1) {
        const bx = this.dustBase[i * 3]!;
        const by = this.dustBase[i * 3 + 1]!;
        const bz = this.dustBase[i * 3 + 2]!;
        positions[i * 3] = bx + Math.sin(wallTime * 0.17 + i * 0.63) * 0.12;
        positions[i * 3 + 1] = by + Math.sin(wallTime * 0.23 + i * 1.31) * 0.09;
        positions[i * 3 + 2] = bz + Math.cos(wallTime * 0.14 + i * 0.47) * 0.08;
      }
      attr.needsUpdate = true;
    }
    if (this.cameraPresetId === 'moth' && !this.transition && snapshot.playing && !snapshot.frozen) {
      const p = mothPosition(t, energy);
      this.controls.target.lerp(new THREE.Vector3(p[0], p[1], p[2]), 0.045);
    }
    this.applyGas();
  }

  private adaptQuality(frameDt: number): void {
    // Ignore shader compilation, texture upload, and the opening tableau's first
    // settle before adapting, so a one-off cold frame never downgrades the look.
    if (performance.now() - this.startTime < 16000) {
      this.fpsElapsed = 0;
      this.fpsFrames = 0;
      return;
    }
    this.fpsElapsed += frameDt;
    this.fpsFrames += 1;
    if (this.fpsElapsed < 0.5) return;
    const fps = this.fpsFrames / this.fpsElapsed;
    const elapsed = this.fpsElapsed;
    this.lastFps = fps;
    this.fpsElapsed = 0;
    this.fpsFrames = 0;
    const next = this.governor.sample(fps, elapsed);
    if (next && next !== this.quality.tier) this.applyQuality(next);
  }

  private applyQuality(tier: QualityTier): void {
    this.quality = QUALITY[tier];
    this.keySpot.castShadow = this.quality.shadows;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    if (this.quality.shadows) {
      this.keySpot.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
      if (this.keySpot.shadow.map) {
        this.keySpot.shadow.map.dispose();
        this.keySpot.shadow.map = null;
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    if (this.dust) this.dust.geometry.setDrawRange(0, Math.min(BASE_DUST, this.quality.dustCount));
    if (this.composer) this.composer.passes.forEach((pass) => {
      if (pass instanceof RenderPass) pass.enabled = true;
    });
    this.resize();
    this.callbacks.onHud({ quality: tier });
    (window as DebugWindow).__QUALITY__ = tier;
  }

  private emitHud(force: boolean = false): void {
    if (!force && this.hudAccumulator < 0.08) return;
    this.hudAccumulator = 0;
    const s: TheatricalSnapshot = this.clock.snapshot();
    this.callbacks.onHud({
      energy: s.energy,
      energyRatio: s.energyRatio,
      windingAngleDeg: s.windingAngleDeg,
      windingTurnFraction: s.windingTurnFraction,
      tick: s.tick,
      playing: s.playing,
      paused: s.paused,
      frozen: s.frozen,
      completed: s.completed,
      performanceTime: s.performanceTime,
      actIndex: s.actIndex,
      actTitle: s.actTitle,
      inFinale: s.inFinale,
      actorState: s.actorState,
      curtainOpen: this.curtainTargetOpen,
      curtainDraw: this.curtains ? Math.max(this.curtains[0].model.draw, this.curtains[1].model.draw) : 0,
      gas: Math.round(this.gas * 100),
      muted: this.muted,
      cameraPreset: this.cameraPresetId,
      quality: this.quality.tier,
      rapier: this.counters.isRapierActive,
    });
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const delta = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const frameDt = Math.min(Math.max(delta, 0.0001), 0.25);
    const simDt = Math.min(frameDt, 0.1);
    this.accumulator += simDt;
    let steps = 0;
    while (this.accumulator >= FIXED_STEP && steps < 12) {
      this.step(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
      steps += 1;
    }
    if (steps === 12) this.accumulator = 0;
    this.hudAccumulator += frameDt;
    this.audio.update(simDt, {
      playing: this.clock.playing,
      frozen: this.clock.frozen,
      winding: this.winding,
      energyRatio: this.clock.energyRatio,
    });
    this.adaptQuality(frameDt);
    this.updateTransition(frameDt);
    if (!this.transition) this.controls.update();
    this.applyClockVisuals(frameDt, (now - this.startTime) / 1000);
    if (this.quality.post && this.composer) {
      if (this.gradePass) this.gradePass.uniforms.uTime!.value = Math.max(0, (now - this.startTime) / 1000);
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.frameCount += 1;
    const win = window as DebugWindow;
    win.__SCENE_STATE__ = { frame: this.frameCount, t: Math.max(0, (now - this.startTime) / 1000), running: true };
    this.emitHud(false);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
    this.controls?.dispose();
    this.audio.dispose();
    this.counters.reset();
    this.renderer?.dispose();
    this.glowTexture?.dispose();
    delete (window as DebugWindow).__THEATRE__;
    delete (window as DebugWindow).__SCENE_STATE__;
  }
}
