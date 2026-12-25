import * as T from 'three';

/** Sizes of public/data/head.bin. The mesh is baked from the CC0 MakeHuman base mesh. */
const VERTICES = 13391, TRIANGLES = 26138;
const MIN = [-1.84909, 6.35003, -0.53874] as const, MAX = [1.84909, 9.26796, 1.75882] as const;

export interface HeadMesh {
  readonly geometry: T.BufferGeometry;
  /** Per vertex: ambient light, scalp, height up the side, beard, brow, lips. */
  readonly zones: Uint8Array;
}

export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.arrayBuffer();
}

export function readHead(data: ArrayBuffer): HeadMesh {
  const expected = VERTICES * 15 + (VERTICES % 2) + TRIANGLES * 6;
  if (data.byteLength !== expected) throw new Error(`head.bin is ${data.byteLength} bytes, not ${expected}`);
  const packed = new Uint16Array(data, 0, VERTICES * 3), position = new Float32Array(VERTICES * 3);
  for (let i = 0; i < packed.length; i++) {
    const axis = i % 3, lo = MIN[axis] ?? 0, hi = MAX[axis] ?? 0;
    position[i] = lo + ((packed[i] ?? 0) / 65535) * (hi - lo);
  }
  const normals = new Int8Array(data, VERTICES * 6, VERTICES * 3);
  const zones = new Uint8Array(data, VERTICES * 9, VERTICES * 6);
  const index = new Uint16Array(data, VERTICES * 15 + (VERTICES % 2), TRIANGLES * 3);
  // Around the head and up it, which is all the pore texture needs.
  const uv = new Float32Array(VERTICES * 2), zoneA = new Uint8Array(VERTICES * 4), zoneB = new Uint8Array(VERTICES * 4);
  for (let i = 0; i < VERTICES; i++) {
    const x = position[i * 3] ?? 0, y = position[i * 3 + 1] ?? 0, z = position[i * 3 + 2] ?? 0;
    uv[i * 2] = Math.atan2(x, z - 0.62) / Math.PI * 3; uv[i * 2 + 1] = y;
    for (let k = 0; k < 4; k++) zoneA[i * 4 + k] = zones[i * 6 + k] ?? 0;
    zoneB[i * 4] = zones[i * 6 + 4] ?? 0; zoneB[i * 4 + 1] = zones[i * 6 + 5] ?? 0;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geometry.setAttribute('zoneA', new T.BufferAttribute(zoneA, 4, true));
  geometry.setAttribute('zoneB', new T.BufferAttribute(zoneB, 4, true));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return { geometry, zones };
}
