import type { HabPlan } from "@habai/schema";
import {
  AgXToneMapping,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildHouse, MATERIAL_KEYS, type HouseModel, type MaterialKey } from "./build-house";
import type { MeshData } from "./mesh-data";

/** Camera presets that frame the whole house. */
export type ViewPreset = "iso" | "top" | "front" | "side";

/** Options for {@link HabEngine}. */
export interface HabEngineOptions {
  /** Device pixel ratio cap. Default 2. */
  maxPixelRatio?: number;
  /** Shadow map size in texels. Default 2048. */
  shadowMapSize?: number;
}

/** Sun direction in scene terms: azimuth clockwise from plan-up (−Z), elevation above the horizon. */
export interface SunAngles {
  azimuthDeg: number;
  elevationDeg: number;
}

/** Renderer statistics, for the dev HUD and leak tests. */
export interface EngineInfo {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

/** Flat procedural colours per material slot (Phase 1; PBR arrives in Phase 3). */
function createMaterials(): Record<MaterialKey, MeshStandardMaterial> {
  const m = (color: string, roughness: number, extra: Partial<MeshStandardMaterial> = {}) =>
    Object.assign(
      new MeshStandardMaterial({ color: new Color(color), roughness, metalness: 0 }),
      extra,
    );
  return {
    wall: m("#efebe4", 0.92),
    frame: m("#6b5440", 0.6),
    door: m("#8a6a4a", 0.55),
    glass: m("#b9d3df", 0.05, { transparent: true, opacity: 0.28, depthWrite: false }),
    "floor-wood": m("#b48a62", 0.6),
    "floor-tile": m("#d8d4cb", 0.35),
    "floor-stone": m("#a39d92", 0.8),
    ceiling: m("#f7f6f2", 0.95),
    slab: m("#8f8b84", 0.9),
  };
}

function toGeometry(data: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
  g.setAttribute("normal", new Float32BufferAttribute(data.normals, 3));
  g.setAttribute("uv", new Float32BufferAttribute(data.uvs, 2));
  g.setIndex(data.indices);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * The HabAI 3D engine: builds a house from a {@link HabPlan} into a three.js
 * scene, with an orbit camera, a sun with shadows and sky fill light. It has
 * no framework dependency; `apps/web` wraps it in React.
 *
 * Rendering is on demand: frames are drawn only when the camera moves or the
 * scene changes.
 */
export class HabEngine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.05, 500);
  readonly controls: OrbitControls;
  private readonly materials = createMaterials();
  private readonly sun = new DirectionalLight("#fff4e5", 3.2);
  private readonly sky = new HemisphereLight("#dce8f5", "#8c8270", 1.1);
  private readonly ground: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private house = new Group();
  private model: HouseModel | undefined;
  private sunAngles: SunAngles = { azimuthDeg: -60, elevationDeg: 52 };
  private dirty = true;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: HabEngineOptions = {},
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(
      Math.min(globalThis.devicePixelRatio ?? 1, options.maxPixelRatio ?? 2),
    );
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.scene.background = new Color("#e6ebef");
    this.scene.add(this.sky);
    this.sun.castShadow = true;
    const size = options.shadowMapSize ?? 2048;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

    this.ground = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshStandardMaterial({ color: "#c9c6b8", roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground, this.house);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.zoomToCursor = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener("change", () => this.requestRender());

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /** Builds (or rebuilds) the house from a plan, frames it, and returns the geometry model. */
  load(plan: HabPlan): HouseModel {
    this.clearHouse();
    const model = buildHouse(plan);
    this.model = model;
    for (const storey of model.storeys) {
      const group = new Group();
      group.name = `storey:${storey.storeyId}`;
      for (const key of MATERIAL_KEYS) {
        const data = storey.meshes[key];
        if (!data) continue;
        const mesh = new Mesh(toGeometry(data), this.materials[key]);
        mesh.name = key;
        mesh.castShadow = key !== "ceiling" && key !== "glass";
        mesh.receiveShadow = key !== "glass";
        group.add(mesh);
      }
      this.house.add(group);
    }
    this.fitGround();
    this.setSun(this.sunAngles);
    this.setView("iso");
    return model;
  }

  /** Moves the camera to a preset that frames the whole house. */
  setView(view: ViewPreset): void {
    const { center, radius } = this.frame();
    const angles: Record<ViewPreset, [number, number]> = {
      iso: [-35, 42],
      // From the plan's bottom edge, so screen axes match the drawing: +x right, plan-up up.
      top: [180, 89.5],
      front: [0, 22],
      side: [90, 22],
    };
    const [az, el] = angles[view];
    const fov = (this.camera.fov * Math.PI) / 180;
    const aspectFit = Math.min(1, this.camera.aspect);
    const distance =
      ((radius / Math.sin(fov / 2)) * (view === "top" ? 0.9 : 1.0)) / Math.max(aspectFit, 0.6);
    this.camera.position.copy(center).add(this.direction(az, el).multiplyScalar(distance));
    this.camera.near = Math.max(0.05, distance / 200);
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.update();
    this.requestRender();
  }

  /** Places the sun and fits its shadow camera tightly around the house. */
  setSun(angles: SunAngles): void {
    this.sunAngles = angles;
    const { center, radius } = this.frame();
    const dir = this.direction(angles.azimuthDeg, angles.elevationDeg);
    this.sun.position.copy(center).add(dir.multiplyScalar(radius * 3));
    this.sun.target.position.copy(center);
    const cam = this.sun.shadow.camera;
    cam.left = -radius * 1.1;
    cam.right = radius * 1.1;
    cam.top = radius * 1.1;
    cam.bottom = -radius * 1.1;
    cam.near = radius * 0.5;
    cam.far = radius * 5.5;
    cam.updateProjectionMatrix();
    this.requestRender();
  }

  /** Matches the drawing buffer to the canvas's CSS size. */
  resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  /** Schedules a frame. */
  requestRender(): void {
    this.dirty = true;
  }

  /** The last built geometry model, if a plan is loaded. */
  currentModel(): HouseModel | undefined {
    return this.model;
  }

  /** Renderer statistics from the last frame. */
  info(): EngineInfo {
    const i = this.renderer.info;
    return {
      drawCalls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
    };
  }

  /** Stops rendering and frees every GPU resource the engine created. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.clearHouse();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
  }

  private tick(): void {
    // update() returns true while damping is still moving the camera.
    if (this.controls.update()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  }

  private clearHouse(): void {
    this.house.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.scene.remove(this.house);
    this.house = new Group();
    this.scene.add(this.house);
    this.model = undefined;
    this.requestRender();
  }

  private fitGround(): void {
    const { center, radius } = this.frame();
    const minY = this.model?.bounds.min[1] ?? 0;
    this.ground.scale.set(radius * 8, radius * 8, 1);
    this.ground.position.set(center.x, minY - 0.001, center.z);
  }

  /** Unit vector for an azimuth (clockwise from −Z, plan-up) and elevation. */
  private direction(azimuthDeg: number, elevationDeg: number): Vector3 {
    const az = (azimuthDeg * Math.PI) / 180;
    const el = (elevationDeg * Math.PI) / 180;
    return new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  }

  private frame(): { center: Vector3; radius: number } {
    const b = this.model?.bounds;
    if (!b) return { center: new Vector3(), radius: 5 };
    const min = new Vector3(...b.min);
    const max = new Vector3(...b.max);
    const center = min.clone().add(max).multiplyScalar(0.5);
    return { center, radius: Math.max(1, min.distanceTo(max) / 2) };
  }
}
