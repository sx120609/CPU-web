// The real roof kit and ribbon wall over a canvas that draws nothing.
import * as THREE from 'three';
import { createRoofKit } from '../../src/views/services/campus3d/roofKit.js';
import { createRibbonWall } from '../../src/views/services/campus3d/ribbonWall.js';
import { seedOf } from '../../src/views/services/campus3d/corrections/index.js';

export const mulberry = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pen = new Proxy({}, { get: (_, k) => (/Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
export function roofTools(shapes) {
  const ctx = { THREE, MAT: {}, nightMats: [], low: false, plainMat: () => new THREE.MeshStandardMaterial(), mkCanvas: () => ({ getContext: () => pen }), canvasTex: () => new THREE.Texture(), mulberry, seedOf, inCoasterWay: () => false, ...shapes };
  return [createRoofKit(ctx), createRibbonWall(ctx)];
}
