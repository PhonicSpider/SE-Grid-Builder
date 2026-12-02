// The floor grid: lines on every cell boundary at height 0, with no edge.
//
// It is one big flat square that moves along with the camera and draws its lines
// in the graphics card (the fragment shader), so the lines always land on whole
// cells and the pattern appears to go on forever. Lines fade out with distance,
// and also when they get so small on screen that they would shimmer.

import * as THREE from "three";

/** How far (in cells) the grid reaches while the camera is close. */
const MIN_FADE_START = 40;
/** The grid fades over a stretch this many times longer than where it starts to fade. */
const FADE_LENGTH = 1.5;
/** The square is this many cells wide; the fade ends well inside it. */
const PLANE_SIZE = 6000;

/**
 * Where the grid starts to fade and where it is gone, in cells from the camera.
 * `distance` is how far the camera is from the point it orbits: zoom out and
 * the grid reaches further, so a big ship still sits on grid lines.
 */
export function gridFade(distance: number): { start: number; end: number } {
  const start = MIN_FADE_START + distance * 2;
  return { start, end: start * (1 + FADE_LENGTH) };
}

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uLine;
  uniform vec3 uAxis;
  uniform vec3 uCamera;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  varying vec3 vWorld;

  /** 1 on a line of width one pixel centered on whole numbers, 0 away from it. */
  float lineAt(float coordinate, float pixel) {
    return 1.0 - min(abs(fract(coordinate - 0.5) - 0.5) / pixel, 1.0);
  }

  void main() {
    vec2 coordinate = vWorld.xz;
    vec2 pixel = max(fwidth(coordinate), vec2(1e-5));

    float cells = max(lineAt(coordinate.x, pixel.x), lineAt(coordinate.y, pixel.y));
    // The two lines through the middle of the world (x = 0 and z = 0).
    float axes = max(1.0 - min(abs(coordinate.x) / pixel.x, 1.0), 1.0 - min(abs(coordinate.y) / pixel.y, 1.0));

    // Lines closer together than about 3 pixels would shimmer, so they fade out.
    float tooSmall = 1.0 - smoothstep(0.2, 0.45, max(pixel.x, pixel.y));
    float distant = 1.0 - smoothstep(uFadeStart, uFadeEnd, distance(vWorld, uCamera));

    float strength = max(cells * 0.9, axes) * tooSmall * distant;
    if (strength < 0.01) discard;
    gl_FragColor = vec4(mix(uLine, uAxis, axes), strength);
    #include <colorspace_fragment>
  }
`;

export class FloorGrid {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uLine: { value: new THREE.Color(0x2a2f3b) },
        uAxis: { value: new THREE.Color(0x4b5365) },
        uCamera: { value: new THREE.Vector3() },
        uFadeStart: { value: MIN_FADE_START },
        uFadeEnd: { value: MIN_FADE_START * (1 + FADE_LENGTH) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false, // blocks and the ghost are never hidden by the grid
      side: THREE.DoubleSide,
      polygonOffset: true, // a block's bottom face lies on the same height
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const geometry = new THREE.PlaneGeometry(PLANE_SIZE, PLANE_SIZE);
    geometry.rotateX(-Math.PI / 2); // lie flat
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false; // it follows the camera, so it is always in view
    this.mesh.renderOrder = -1;
  }

  /** Call every frame: moves the square under the camera and sets how far the grid reaches. */
  update(camera: THREE.Camera, target: THREE.Vector3): void {
    this.mesh.position.set(camera.position.x, 0, camera.position.z);
    const { start, end } = gridFade(camera.position.distanceTo(target));
    this.material.uniforms.uCamera.value.copy(camera.position);
    this.material.uniforms.uFadeStart.value = start;
    this.material.uniforms.uFadeEnd.value = end;
  }
}
