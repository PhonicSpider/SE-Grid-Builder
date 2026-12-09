// What the conveyor feature draws over the ship: colored lines, and a shaped
// marker on each block a line reaches. Everything here ignores depth, so it
// shows through the hull.

import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { footprint, type Vector } from "../orientation";
import type { PlacedBlock } from "../ship";
import { KIND_COLORS, laneOffset, markersFor, screenAngle, type Marker } from "./layout";
import type { WorldPort } from "./ports";
import { shapeOf, type Kind, type Shape } from "./roles";
import type { Routes } from "./routes";

/** Line thickness in screen pixels, and the dash pattern in grid cells. */
const LINE_WIDTH = 3;
/** Backup lines are thinner and see-through. */
const BACKUP_WIDTH = 2;
const BACKUP_OPACITY = 0.6;
const DASH_SIZE = 0.12;
const GAP_SIZE = 0.1;

/** A marker's whole picture, in grid cells. The shape fills the middle of it. */
const MARKER_SIZE = 0.45;
/** Smaller, for blocks that carry several markers. */
const CROWDED_MARKER_SIZE = 0.32;
/** The marker pictures are drawn this many pixels square. */
const PICTURE_PIXELS = 64;
const WARNING_COLOR = "#ff2020";

export class ConveyorOverlay {
  private lines = new THREE.Group();
  private markers = new THREE.Group();
  /** One material per color and style, made when first needed and then reused. */
  private lineMaterials = new Map<string, LineMaterial>();
  private pictures = new Map<string, THREE.Texture>();
  private markerMaterials = new Map<string, THREE.SpriteMaterial>();
  /** Sorter arrows turn on their own, so each has a material to throw away later. */
  private arrowMaterials: THREE.SpriteMaterial[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.lines, this.markers);
  }

  /** Draws the lines and markers for each kind (replacing any drawn before). */
  showRoutes(routes: Map<Kind, Routes>, blocks: PlacedBlock[], ports: WorldPort[]): void {
    this.clear();
    const shown = [...routes.keys()];
    for (const [kind, { segments, backups }] of routes) {
      const lane = laneOffset(kind, shown);
      for (const backup of [true, false]) {
        for (const limited of [false, true]) {
          const points = (backup ? (backups ?? []) : segments)
            .filter((segment) => segment.limited === limited)
            .flatMap((segment) => [...segment.from, ...segment.to])
            .map((value) => value + lane);
          if (points.length === 0) continue;
          const geometry = new LineSegmentsGeometry();
          geometry.setPositions(points);
          const line = new LineSegments2(geometry, this.lineMaterial(kind, limited, backup));
          line.computeLineDistances(); // dashes are measured along these
          line.renderOrder = backup ? 9 : 10; // direct lines go over backups
          this.lines.add(line);
        }
      }
    }

    const blockById = new Map(blocks.map((block) => [block.id, block]));
    // Which way each sorter pushes items: the face of its "out" port.
    const outFaces = new Map(ports.filter((port) => port.flow === "out").map((port) => [port.blockId, port.face]));
    const centers = new Map(
      blocks.map((block) => {
        const size = footprint(block.info.size, block.orientation);
        return [block.id, block.position.map((value, axis) => value + size[axis] / 2) as Vector];
      }),
    );
    for (const marker of markersFor(routes, centers)) {
      const block = blockById.get(marker.blockId);
      const shape = block && shapeOf(block.info);
      if (!block || !shape) continue;
      this.addMarker(marker, shape, outFaces.get(block.id));
    }
  }

  /** Removes everything this has drawn. */
  clear(): void {
    // Each set of lines owns its points, which must be freed by hand.
    for (const line of this.lines.children) (line as LineSegments2).geometry.dispose();
    this.lines.clear();
    for (const material of this.arrowMaterials) material.dispose();
    this.arrowMaterials = [];
    this.markers.clear();
  }

  private addMarker(marker: Marker, shape: Shape, outFace?: Vector): void {
    const key = `${shape}|${marker.kind}|${marker.starved}`;
    let material = this.markerMaterials.get(key);
    const pointing = shape === "arrow" && outFace;
    if (pointing) {
      material = this.markerMaterial(key, shape, marker);
      this.arrowMaterials.push(material);
    } else if (!material) {
      material = this.markerMaterial(key, shape, marker);
      this.markerMaterials.set(key, material);
    }

    const sprite = new THREE.Sprite(material);
    sprite.position.set(...marker.position);
    sprite.scale.setScalar(marker.crowded ? CROWDED_MARKER_SIZE : MARKER_SIZE);
    sprite.renderOrder = 12; // over the lines

    if (pointing) {
      const face = new THREE.Vector3(...outFace);
      const here = new THREE.Vector3();
      const ahead = new THREE.Vector3();
      // Just before each frame: turn the arrow to match the view of the sorter.
      sprite.onBeforeRender = (_renderer, _scene, camera) => {
        here.copy(sprite.position).project(camera);
        ahead.copy(sprite.position).addScaledVector(face, 0.5).project(camera);
        const angle = screenAngle(here, ahead, (camera as THREE.PerspectiveCamera).aspect);
        if (angle === null) return; // pointing straight at the viewer: leave it
        material!.rotation = angle;
      };
    }
    this.markers.add(sprite);
  }

  private markerMaterial(key: string, shape: Shape, marker: Marker): THREE.SpriteMaterial {
    let picture = this.pictures.get(key);
    if (!picture) {
      picture = new THREE.CanvasTexture(drawMarker(shape, KIND_COLORS[marker.kind], marker.starved));
      picture.colorSpace = THREE.SRGBColorSpace;
      this.pictures.set(key, picture);
    }
    return new THREE.SpriteMaterial({ map: picture, depthTest: false, depthWrite: false, transparent: true });
  }

  private lineMaterial(kind: Kind, dashed: boolean, backup: boolean): LineMaterial {
    const key = `${kind}|${dashed}|${backup}`;
    let material = this.lineMaterials.get(key);
    if (!material) {
      material = new LineMaterial({
        color: new THREE.Color(KIND_COLORS[kind]).getHex(),
        linewidth: backup ? BACKUP_WIDTH : LINE_WIDTH,
        opacity: backup ? BACKUP_OPACITY : 1,
        dashed,
        dashSize: DASH_SIZE,
        gapSize: GAP_SIZE,
        depthTest: false,
        // Drawn with the see-through things, so a faded block cannot cover a line.
        transparent: true,
      });
      this.lineMaterials.set(key, material);
    }
    return material;
  }
}

/** Paints one marker: the shape in its line's color, with a red ring if starved. */
function drawMarker(shape: Shape, color: string, starved: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PICTURE_PIXELS;
  const pen = canvas.getContext("2d")!;
  const middle = PICTURE_PIXELS / 2;
  const reach = 17; // from the middle of the picture to the edge of the shape

  pen.translate(middle, middle);
  pen.fillStyle = color;
  pen.strokeStyle = "#101218"; // a dark edge, so the shape stands out from its line
  pen.lineWidth = 3;
  pen.lineJoin = "round";

  /** A closed outline through the given points. */
  const outline = (points: Array<[number, number]>) => {
    pen.beginPath();
    points.forEach(([x, y], index) => (index === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
    pen.closePath();
  };
  const circle = (radius: number) => {
    pen.beginPath();
    pen.arc(0, 0, radius, 0, Math.PI * 2);
  };

  // On a canvas, negative y is up.
  switch (shape) {
    case "square":
      outline([[-14, -14], [14, -14], [14, 14], [-14, 14]]);
      break;
    case "arrow":
      outline([[0, -reach - 2], [reach, 13], [-reach, 13]]);
      break;
    case "diamond":
      outline([[0, -reach - 2], [reach, 0], [0, reach + 2], [-reach, 0]]);
      break;
    case "hexagon":
      outline([0, 1, 2, 3, 4, 5].map((corner) => {
        const angle = (corner * Math.PI) / 3;
        return [Math.cos(angle) * reach, Math.sin(angle) * reach] as [number, number];
      }));
      break;
    case "cross": {
      const arm = 6; // half the width of each bar
      outline([
        [-arm, -reach], [arm, -reach], [arm, -arm], [reach, -arm], [reach, arm], [arm, arm],
        [arm, reach], [-arm, reach], [-arm, arm], [-reach, arm], [-reach, -arm], [-arm, -arm],
      ]);
      break;
    }
    case "ring":
      circle(reach - 1);
      break;
    case "dot":
      circle(11);
      break;
  }

  if (shape === "ring") {
    // Hollow: a thick colored circle with a dark edge on both sides.
    pen.lineWidth = 11;
    pen.stroke();
    pen.lineWidth = 6;
    pen.strokeStyle = color;
    pen.stroke();
  } else {
    pen.fill();
    pen.stroke();
  }

  if (starved) {
    circle(middle - 4);
    pen.strokeStyle = WARNING_COLOR;
    pen.lineWidth = 5;
    pen.stroke();
  }
  return canvas;
}
