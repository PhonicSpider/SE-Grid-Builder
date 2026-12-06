// The surroundings that shiny surfaces reflect.
//
// Metal has no color of its own to speak of: what you see is what it mirrors.
// With nothing around, gold would be flat black. This is a dim stand-in sky,
// brighter above than below, made once at start-up.

import * as THREE from "three";

const VERTEX = /* glsl */ `
varying vec3 direction;
void main() {
  direction = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 direction;
void main() {
  vec3 below = vec3(0.02, 0.02, 0.03);
  vec3 level = vec3(0.12, 0.13, 0.16);
  vec3 above = vec3(0.40, 0.43, 0.50);
  vec3 color = direction.y > 0.0 ? mix(level, above, direction.y) : mix(level, below, -direction.y);
  gl_FragColor = vec4(color, 1.0);
}
`;

/** Draws the sky into a texture that materials can use as their `envMap`. */
export function createDimEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide }),
  );
  const scene = new THREE.Scene();
  scene.add(sky);
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(scene).texture;
  generator.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  return environment;
}
