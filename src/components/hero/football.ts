import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  LatheGeometry,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BALL_HALF_LENGTH, CANVAS_PER_LENGTH, ballRadius } from "@/components/hero/orbit";

/**
 * The football: a lathed leather body with four seams, laces, and the two
 * white half-stripes of a college ball, which fade out for the professional
 * one. Everything is made here, so no model or image is downloaded.
 */

export type BallFrame = {
  /** Turn about the long axis: the spiral. */
  spin: number;
  /** Turn about the vertical. Negative brings the right-hand tip toward the viewer. */
  heading: number;
  /** How far the long axis is raised from level. */
  pitch: number;
  /** A lean toward the pointer. */
  leanX: number;
  leanY: number;
  /** Rise above rest, in ball radii. */
  bob: number;
  /** 0 for a plain ball, 1 for a striped one. */
  stripes: number;
  /** 1 fills the ball's share of the canvas. */
  scale: number;
  /** Strength of the shadow under the ball, 0–1. */
  shadow: number;
};
export type Football = {
  render(frame: BallFrame): void;
  /** `size` is the canvas edge in CSS pixels. */
  resize(size: number, pixelRatio: number): void;
  setDark(dark: boolean): void;
};

const FIELD_OF_VIEW = 26;
const LACES = 8;
const LACE_SPAN = 0.33 * BALL_HALF_LENGTH;
/** Steps along the ball and around it: enough that its outline shows no corners at full size. */
const BODY = [64, 72] as const;
/** How bright the room around the ball is, by colour scheme. */
const ROOM = { light: 1, dark: 0.79 };
const ROOM_LIGHT = 9.9;
const COMPILE_WAIT_MS = 4000;
/** Stripes sit just outside the laces, an inch wide on an eleven-inch ball. */
const STRIPE = [0.46 * BALL_HALF_LENGTH, 0.59 * BALL_HALF_LENGTH] as const;

function seeded(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}
function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Leather colour around (x) and along (y) the ball: darker tips, blotches, four seams. */
function paintLeather() {
  const width = 1024;
  const height = 512;
  const canvas = canvasOf(width, height);
  const g = canvas.getContext("2d")!;
  const base = g.createLinearGradient(0, 0, 0, height);
  for (const [stop, color] of [
    [0, "#5a2a14"],
    [0.22, "#7a3d20"],
    [0.5, "#874626"],
    [0.78, "#7a3d20"],
    [1, "#5a2a14"],
  ] as const)
    base.addColorStop(stop, color);
  g.fillStyle = base;
  g.fillRect(0, 0, width, height);
  const random = seeded(7);
  for (let i = 0; i < 420; i++) {
    const x = random() * width;
    const y = random() * height;
    const radius = 18 + random() * 70;
    const blot = g.createRadialGradient(x, y, 0, x, y, radius);
    blot.addColorStop(0, random() < 0.55 ? "rgba(48,20,7,0.06)" : "rgba(204,128,76,0.05)");
    blot.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = blot;
    // Only a blot touching an edge needs drawing again on the other side.
    for (const shift of [-width, 0, width]) {
      if (x + shift + radius < 0 || x + shift - radius > width) continue;
      g.save();
      g.translate(shift, 0);
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  for (const seam of [0, 0.25, 0.5, 0.75, 1]) {
    for (const [lineWidth, color] of [
      [14, "rgba(28,11,4,0.22)"],
      [3, "rgba(22,8,3,0.92)"],
    ] as const) {
      g.strokeStyle = color;
      g.lineWidth = lineWidth;
      g.beginPath();
      g.moveTo(seam * width, 0);
      g.lineTo(seam * width, height);
      g.stroke();
    }
  }
  return canvas;
}

/** A tile of pebbled grain as a normal map: domes on a jittered grid, wrapped at the edges. */
function paintPebbles() {
  const size = 256;
  const cells = 14;
  const heights = new Float32Array(size * size);
  const random = seeded(23);
  const cell = size / cells;
  for (let row = 0; row < cells; row++)
    for (let column = 0; column < cells; column++) {
      const cx = Math.round((column + 0.5 + (random() - 0.5) * 0.5) * cell);
      const cy = Math.round((row + 0.5 + (random() - 0.5) * 0.5) * cell);
      const radius = cell * (0.5 + random() * 0.12);
      const reach = Math.ceil(radius);
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const squared = dx * dx + dy * dy;
          if (squared >= radius * radius) continue;
          const distance = Math.sqrt(squared) / radius;
          const x = (cx + dx + size) % size;
          const y = (cy + dy + size) % size;
          const index = y * size + x;
          heights[index] = Math.max(heights[index], Math.cos((distance * Math.PI) / 2));
        }
    }
  const canvas = canvasOf(size, size);
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(size, size);
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const length = Math.sqrt(dx * dx + dy * dy + 1);
      const offset = (y * size + x) * 4;
      image.data[offset] = (-dx / length) * 127.5 + 127.5;
      image.data[offset + 1] = (dy / length) * 127.5 + 127.5;
      image.data[offset + 2] = (1 / length) * 127.5 + 127.5;
      image.data[offset + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  return canvas;
}

function paintShadow() {
  const canvas = canvasOf(128, 128);
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.55, "rgba(255,255,255,0.35)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return canvas;
}

/** The outline from tip to tip (or between two heights), pushed out by `skin`. */
function profile(from: number, to: number, steps: number, skin = 0) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const y = from + ((to - from) * index) / steps;
    return new Vector2(ballRadius(y) + (ballRadius(y) > 0 ? skin : 0), y);
  });
}

/**
 * Resolves once the ball can be drawn without a pause: its shaders are built
 * off the main thread where the browser allows, and the caller shows the ball
 * only then.
 */
export async function createFootball(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  signal: AbortSignal,
): Promise<Football> {
  // A small decoration: whichever GPU the page already has is enough.
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  // Leather this rough mirrors nothing, so the room it sits in is a sky and a
  // floor, with the dull glow such a room leaves on the leather added by the
  // material. An environment map gave the same picture (these colours are
  // fitted to it) at the cost of a large texture and shaders of its own that
  // held the page still while they were built.
  const scene = new Scene();
  const fill = new HemisphereLight("#e6eaff", "#6b6d77", ROOM_LIGHT);
  const key = new DirectionalLight("#fff0d8", 2.6);
  key.position.set(-3.5, 5, 6);
  const rim = new DirectionalLight("#c4d6ff", 1.5);
  rim.position.set(4.5, 2.5, -5);
  scene.add(fill, key, rim);

  // The camera stands back far enough that the ball's length is its share of the frame.
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 50);
  const view = BALL_HALF_LENGTH * 2 * CANVAS_PER_LENGTH;
  camera.position.z = view / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

  const disposables: { dispose(): void }[] = [];
  // Navigation can interrupt any setup stage, including shader compilation.
  signal.addEventListener(
    "abort",
    () => {
      for (const item of disposables) item.dispose();
      renderer.dispose();
    },
    { once: true },
  );
  async function nextTask() {
    await new Promise<void>((resolve) => setTimeout(resolve));
    signal.throwIfAborted();
  }
  const keep = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  await nextTask();
  const leatherMap = keep(new CanvasTexture(paintLeather()));
  leatherMap.colorSpace = SRGBColorSpace;
  leatherMap.wrapS = RepeatWrapping;
  leatherMap.anisotropy = anisotropy;
  await nextTask();
  const grain = keep(new CanvasTexture(paintPebbles()));
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.repeat.set(12, 7);
  grain.anisotropy = anisotropy;
  // The same picture at another scale: a copy shares the one upload.
  // Half the way round and a sliver of the length, at the leather's grain size.
  const stripeGrain = keep(grain.clone());
  stripeGrain.repeat.set(6, 0.46);

  const leatherBase = {
    map: leatherMap,
    normalMap: grain,
    normalScale: new Vector2(0.85, 0.85),
    roughness: 0.56,
    emissive: "#383533",
  };
  // Choose before shader warmup. Touch-first devices keep the grain and
  // lighting but skip the extra sheen and clearcoat layers.
  const leather = keep(
    window.matchMedia("(pointer: coarse)").matches
      ? new MeshStandardMaterial(leatherBase)
      : new MeshPhysicalMaterial({
          ...leatherBase,
          sheen: 0.55,
          sheenRoughness: 0.5,
          sheenColor: new Color("#c98a5c"),
          clearcoat: 0.14,
          clearcoatRoughness: 0.5,
        }),
  );
  const paint = keep(
    new MeshStandardMaterial({
      color: "#f3eee3",
      normalMap: stripeGrain,
      normalScale: new Vector2(0.6, 0.6),
      roughness: 0.5,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const lace = keep(new MeshStandardMaterial({ color: "#f1ebdf", roughness: 0.72 }));

  await nextTask();
  // Three meshes, one for each material: parts that never move apart are
  // joined, so the ball is three draws however many laces it has.
  const body = new Mesh(
    keep(new LatheGeometry(profile(-BALL_HALF_LENGTH, BALL_HALF_LENGTH, BODY[0]), BODY[1])),
    leather,
  );
  // The laces sit on the seam facing +Z; the stripes cover the two panels beside it.
  const stripes = new Mesh(
    keep(
      mergeGeometries(
        [1, -1].map(
          (side) =>
            new LatheGeometry(
              profile(side * STRIPE[0], side * STRIPE[1], 6, 0.004),
              BODY[1] / 2,
              -Math.PI / 2,
              Math.PI,
            ),
        ),
      ),
    ),
    paint,
  );
  const crossLace = new CapsuleGeometry(0.034, 0.3, 4, 10);
  crossLace.rotateZ(Math.PI / 2);
  crossLace.scale(1, 1, 0.7);
  const laces = new Mesh(
    keep(
      mergeGeometries([
        ...Array.from({ length: LACES }, (_, index) => {
          const y = -LACE_SPAN + (2 * LACE_SPAN * index) / (LACES - 1);
          return crossLace.clone().translate(0, y, ballRadius(y) + 0.03);
        }),
        ...[-0.045, 0.045].map((x) => {
          const reach = LACE_SPAN + 0.1;
          const path = new CatmullRomCurve3(
            Array.from({ length: 13 }, (_, index) => {
              const y = -reach + (2 * reach * index) / 12;
              return new Vector3(x, y, ballRadius(y) + 0.012);
            }),
          );
          return new TubeGeometry(path, 32, 0.026, 8);
        }),
      ]),
    ),
    lace,
  );
  const ball = new Group();
  ball.add(body, stripes, laces);
  // They ride on the ball and have no placement of their own to recompute each frame.
  for (const part of ball.children) part.matrixAutoUpdate = false;

  const pose = new Group();
  pose.add(ball);
  const rig = new Group();
  rig.add(pose);
  scene.add(rig);

  // Always drawn larger than it was painted, so smaller copies would never be used.
  const shadowMap = keep(new CanvasTexture(paintShadow()));
  shadowMap.generateMipmaps = false;
  shadowMap.minFilter = LinearFilter;
  const shadowMaterial = keep(
    new MeshBasicMaterial({
      map: shadowMap,
      color: "#000000",
      transparent: true,
      depthWrite: false,
    }),
  );
  const shadow = new Mesh(keep(new PlaneGeometry(1, 1)), shadowMaterial);
  shadow.position.set(0, -BALL_HALF_LENGTH * 1.08, -1);
  shadow.renderOrder = -1;
  scene.add(shadow);

  let shadowStrength = 0.24;
  const lean = new Quaternion();
  const turn = new Quaternion();
  const raise = new Quaternion();
  const euler = new Euler();
  const vertical = new Vector3(0, 1, 0);
  const forward = new Vector3(0, 0, 1);

  function draw(frame: BallFrame) {
    ball.rotation.y = frame.spin;
    lean.setFromEuler(euler.set(frame.leanX, frame.leanY, 0));
    turn.setFromAxisAngle(vertical, frame.heading);
    raise.setFromAxisAngle(forward, frame.pitch - Math.PI / 2);
    pose.quaternion.copy(lean).multiply(turn).multiply(raise);
    rig.position.y = frame.bob;
    rig.scale.setScalar(frame.scale);
    paint.opacity = frame.stripes;
    stripes.visible = frame.stripes > 0.004;
    // A ball that rises casts a smaller, fainter shadow.
    const spread = frame.scale * (1 - frame.bob * 0.5);
    shadow.scale.set(BALL_HALF_LENGTH * 1.7 * spread, BALL_HALF_LENGTH * 0.3 * spread, 1);
    shadowMaterial.opacity = shadowStrength * frame.shadow * (1 - frame.bob * 0.9);
    renderer.render(scene, camera);
  }

  // A context the browser took away comes back empty. three.js uploads
  // everything again; the picture has to be drawn again, moving or not.
  let latest: BallFrame | null = null;
  const redraw = () => {
    if (latest) draw(latest);
  };
  canvas.addEventListener("webglcontextrestored", redraw, { signal });

  // Building the shaders is the slow part of a first visit. Wait for it here
  // rather than in the first frame, but not for ever: a context lost meanwhile
  // would never report them built.
  await nextTask();
  await Promise.race([
    renderer.compileAsync(scene, camera),
    new Promise((resolve) => setTimeout(resolve, COMPILE_WAIT_MS)),
  ]);
  signal.throwIfAborted();
  // A material's first draw still costs the driver a moment after its shader
  // is built. Take them one at a time with a breath between, while the canvas
  // is not yet shown, so no single pause is long enough to notice.
  const parts = [body, stripes, laces, shadow];
  for (const part of parts) {
    for (const other of parts) other.visible = other === part;
    renderer.render(scene, camera);
    await nextTask();
  }
  for (const part of parts) part.visible = true;

  return {
    render(frame) {
      latest = frame;
      draw(frame);
    },
    resize(size, pixelRatio) {
      renderer.setDrawingBufferSize(size, size, pixelRatio);
    },
    setDark(dark) {
      const room = dark ? ROOM.dark : ROOM.light;
      fill.intensity = ROOM_LIGHT * room;
      leather.emissiveIntensity = room;
      shadowStrength = dark ? 0.5 : 0.24;
    },
  };
}
