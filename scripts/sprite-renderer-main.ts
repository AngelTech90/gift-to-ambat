import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Page-side sprite renderer (ASSET-S4).
 *
 * Renders one chess piece per call into a 256x256 transparent PNG data URL.
 * Camera: FOV 30deg, azimuth 35deg, elevation 20deg, fixed for every piece so
 * relative piece heights are preserved. Baseline sits at 90% canvas height.
 */

const SIZE = 256;
const FOV = 30;
const AZIMUTH = (35 * Math.PI) / 180;
const ELEVATION = (20 * Math.PI) / 180;
/** World height that maps to 78% of the canvas (top margin 12%, baseline 90%). */
const FRAME_HEIGHT = 1 / 0.78;
const MAX_PIECE_HEIGHT = 1.0;

const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(SIZE, SIZE);
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

// Fixed light rig (ASSET-S4: "same light rig" for every sprite).
const ambient = new THREE.AmbientLight(0xffffff, 0.55);
const key = new THREE.DirectionalLight(0xffffff, 2.1);
key.position.set(1.6, 2.4, 1.8);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
fill.position.set(-2.0, 1.2, 1.2);
const rim = new THREE.DirectionalLight(0xffffff, 1.1);
rim.position.set(-0.6, 1.8, -2.2);
scene.add(ambient, key, fill, rim);

// Fixed camera framing: baseline at 90% canvas height.
const viewHeight = FRAME_HEIGHT;
const distance = viewHeight / (2 * Math.tan((FOV * Math.PI) / 360));
const targetY = 0.4 * viewHeight;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
camera.position.set(
  distance * Math.cos(ELEVATION) * Math.sin(AZIMUTH),
  targetY + distance * Math.sin(ELEVATION),
  distance * Math.cos(ELEVATION) * Math.cos(AZIMUTH),
);
camera.lookAt(0, targetY, 0);

type PieceKind = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';

const PIECE_HEIGHT: Record<PieceKind, number> = {
  k: 1.0,
  q: 0.92,
  r: 0.72,
  b: 0.78,
  n: 0.78,
  p: 0.55,
};

const BASE_RADIUS = 0.3;

function latheProfile(points: Array<[number, number]>, segments = 48): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0001), y)),
    segments,
  );
}

function baseProfile(): Array<[number, number]> {
  return [
    [0, 0],
    [BASE_RADIUS, 0],
    [BASE_RADIUS, 0.05],
    [BASE_RADIUS * 0.88, 0.09],
    [BASE_RADIUS * 0.8, 0.12],
  ];
}

function makePawn(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.p;
  const body = latheProfile([
    ...baseProfile(),
    [0.16, 0.18],
    [0.13, 0.28],
    [0.2, 0.36],
    [0.16, 0.44],
    [0.09, 0.5],
    [0.14, 0.56],
    [0.15, 0.62],
    [0.1, 0.66],
    [0.16, 0.72],
    [0.14, h - 0.04],
    [0, h],
  ]);
  g.add(new THREE.Mesh(body));
  return g;
}

function makeRook(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.r;
  const body = latheProfile([
    ...baseProfile(),
    [0.2, 0.16],
    [0.19, h - 0.16],
    [0.24, h - 0.14],
    [0.25, h - 0.06],
    [0.2, h - 0.06],
    [0.2, h],
    [0, h],
  ]);
  g.add(new THREE.Mesh(body));
  // Crenellations: 8 merlons around the top ring.
  const merlon = new THREE.BoxGeometry(0.075, 0.075, 0.06);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = new THREE.Mesh(merlon);
    m.position.set(Math.cos(a) * 0.215, h - 0.035, Math.sin(a) * 0.215);
    m.rotation.y = -a;
    g.add(m);
  }
  return g;
}

function makeBishop(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.b;
  const body = latheProfile([
    ...baseProfile(),
    [0.17, 0.18],
    [0.13, 0.26],
    [0.2, 0.34],
    [0.15, 0.42],
    [0.08, 0.48],
    [0.13, 0.53],
    [0.17, 0.62],
    [0.14, 0.74],
    [0.07, h - 0.06],
    [0.03, h - 0.03],
    [0, h],
  ]);
  g.add(new THREE.Mesh(body));
  // The mitre slit: a thin dark notch is skipped; add the small top ball.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12));
  ball.position.y = h + 0.02;
  g.add(ball);
  return g;
}

function makeKnight(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.n;
  const pedestal = latheProfile([
    ...baseProfile(),
    [0.22, 0.16],
    [0.18, 0.22],
    [0.2, 0.28],
  ]);
  g.add(new THREE.Mesh(pedestal));

  // Horse head/neck silhouette extruded along Z.
  const s = new THREE.Shape();
  s.moveTo(-0.2, 0.26);
  s.lineTo(0.2, 0.26);
  s.lineTo(0.2, 0.34);
  s.lineTo(0.3, 0.42);
  s.lineTo(0.34, 0.56);
  s.lineTo(0.28, 0.66);
  s.lineTo(0.36, 0.72);
  s.lineTo(0.3, h + 0.02);
  s.lineTo(0.2, h - 0.04);
  s.lineTo(0.12, 0.62);
  s.lineTo(-0.08, 0.46);
  s.lineTo(-0.22, 0.34);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  const head = new THREE.Mesh(geo);
  // Show the silhouette in profile to the fixed 35° camera (classic knight look).
  head.rotation.y = AZIMUTH;
  head.position.set(0.02, 0, 0);
  g.add(head);
  return g;
}

function makeQueen(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.q;
  const body = latheProfile([
    ...baseProfile(),
    [0.2, 0.18],
    [0.14, 0.3],
    [0.24, 0.42],
    [0.17, 0.55],
    [0.1, 0.62],
    [0.16, 0.68],
    [0.22, 0.78],
    [0.19, 0.86],
    [0.13, h - 0.05],
    [0.16, h - 0.03],
    [0.08, h],
    [0, h],
  ]);
  g.add(new THREE.Mesh(body));
  // Coronet: 8 small spheres around the crown rim + center ball.
  const crown = new THREE.SphereGeometry(0.035, 12, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const b = new THREE.Mesh(crown);
    b.position.set(Math.cos(a) * 0.15, h - 0.02, Math.sin(a) * 0.15);
    g.add(b);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12));
  top.position.y = h + 0.03;
  g.add(top);
  return g;
}

function makeKing(): THREE.Group {
  const g = new THREE.Group();
  const h = PIECE_HEIGHT.k;
  const body = latheProfile([
    ...baseProfile(),
    [0.21, 0.18],
    [0.15, 0.3],
    [0.25, 0.44],
    [0.18, 0.58],
    [0.11, 0.66],
    [0.17, 0.72],
    [0.2, 0.8],
    [0.16, 0.88],
    [0.12, h - 0.08],
    [0.14, h - 0.06],
    [0.07, h - 0.04],
    [0, h - 0.04],
  ]);
  g.add(new THREE.Mesh(body));
  // Cross on top.
  const v = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05));
  v.position.y = h + 0.03;
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.05));
  cross.position.y = h + 0.05;
  g.add(v, cross);
  return g;
}

function buildProceduralPiece(piece: PieceKind): THREE.Group {
  switch (piece) {
    case 'p':
      return makePawn();
    case 'r':
      return makeRook();
    case 'b':
      return makeBishop();
    case 'n':
      return makeKnight();
    case 'q':
      return makeQueen();
    case 'k':
      return makeKing();
  }
}

function normalizeToGround(obj: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(obj);
  const height = box.max.y - box.min.y;
  const scale = MAX_PIECE_HEIGHT / height;
  obj.scale.multiplyScalar(scale);
  obj.updateMatrixWorld(true);
  const after = new THREE.Box3().setFromObject(obj);
  obj.position.y -= after.min.y;
  obj.position.x -= (after.min.x + after.max.x) / 2;
  obj.position.z -= (after.min.z + after.max.z) / 2;
  obj.updateMatrixWorld(true);
  return scale;
}

function tintGroup(obj: THREE.Object3D, colorHex: string) {
  const color = new THREE.Color(colorHex);
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.42,
        metalness: 0.08,
      });
    }
  });
}

declare global {
  interface Window {
    __renderSprite: (opts: {
      piece: PieceKind;
      colorHex: string;
      glbBase64?: string;
    }) => Promise<string>;
  }
}

window.__renderSprite = async ({ piece, colorHex, glbBase64 }) => {
  let root: THREE.Group;

  if (glbBase64) {
    const bytes = Uint8Array.from(atob(glbBase64), (c) => c.charCodeAt(0));
    const loader = new GLTFLoader();
    const gltf = await new Promise<any>((resolve, reject) => {
      loader.parse(bytes.buffer, '', resolve, reject);
    });
    root = new THREE.Group();
    root.add(gltf.scene);
  } else {
    root = buildProceduralPiece(piece);
  }

  normalizeToGround(root);
  tintGroup(root, colorHex);
  scene.add(root);

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');

  scene.remove(root);
  // Dispose geometries/materials of this piece.
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });

  return dataUrl;
};
