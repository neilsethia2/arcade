import * as THREE from "three";
import type { BodyStyle } from "./cars";

/**
 * Builds the low-poly 3D cars for Survival Race out of simple boxes and
 * cylinders. Every design here is original. A car faces +x (the direction
 * the game drives it), sits on y = 0 and is about 3.4 units long.
 */

const glass = new THREE.MeshStandardMaterial({ color: "#35577f", roughness: 0.12, metalness: 0.35 });
const tyre = new THREE.MeshStandardMaterial({ color: "#1b1b1f", roughness: 0.85 });
const hub = new THREE.MeshStandardMaterial({ color: "#d9dde3", roughness: 0.3, metalness: 0.8 });
const dark = new THREE.MeshStandardMaterial({ color: "#2a2d33", roughness: 0.6 });
const lamp = new THREE.MeshStandardMaterial({ color: "#fff6d8", emissive: "#fff1b8", emissiveIntensity: 1.2, roughness: 0.3 });
const tail = new THREE.MeshStandardMaterial({ color: "#ff3b3b", emissive: "#ff2020", emissiveIntensity: 0.9, roughness: 0.3 });

const wheelGeometry = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14);
wheelGeometry.rotateX(Math.PI / 2);
const hubGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 10);
hubGeometry.rotateX(Math.PI / 2);

function paintMaterial(colour: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.35, metalness: 0.25 });
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A wedge: a box whose top slopes down towards the front (used for bonnets and noses). */
function wedge(length: number, back: number, front: number, width: number, material: THREE.Material, x: number, y: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-length / 2, 0);
  shape.lineTo(length / 2, 0);
  shape.lineTo(length / 2, front);
  shape.lineTo(-length / 2, back);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
  geometry.translate(0, 0, -width / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function wheels(group: THREE.Group, frontX: number, backX: number, halfTrack: number, scale = 1, y = 0.42) {
  for (const x of [frontX, backX]) {
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeometry, tyre);
      wheel.scale.set(scale, scale, 1);
      wheel.position.set(x, y * scale, side * halfTrack);
      wheel.castShadow = true;
      wheel.name = "wheel";
      const cap = new THREE.Mesh(hubGeometry, hub);
      cap.scale.set(scale, scale, 1);
      cap.position.copy(wheel.position);
      cap.name = "wheel";
      group.add(wheel, cap);
    }
  }
}

function lights(group: THREE.Group, frontX: number, backX: number, y: number, halfWidth: number) {
  for (const side of [-1, 1]) {
    group.add(box(0.08, 0.16, 0.32, lamp, frontX, y, side * (halfWidth - 0.25)));
    group.add(box(0.08, 0.14, 0.3, tail, backX, y, side * (halfWidth - 0.25)));
  }
}

export function buildCar(style: BodyStyle, paintColour: string, trimColour: string): THREE.Group {
  const group = new THREE.Group();
  const paint = paintMaterial(paintColour);
  const trim = paintMaterial(trimColour);

  switch (style) {
    case "roadster": {
      group.add(box(3.2, 0.55, 1.75, paint, 0, 0.62, 0));
      group.add(wedge(1.0, 0.25, 0.08, 1.7, paint, 1.15, 0.9));
      group.add(box(1.2, 0.5, 1.45, glass, -0.25, 1.15, 0));
      group.add(box(1.0, 0.12, 1.5, paint, -0.3, 1.44, 0));
      group.add(box(3.22, 0.1, 0.3, trim, 0, 0.92, 0));
      wheels(group, 1.05, -1.05, 0.85);
      lights(group, 1.61, -1.61, 0.7, 0.88);
      break;
    }
    case "buggy": {
      group.add(box(2.6, 0.35, 1.3, paint, 0, 0.75, 0));
      group.add(wedge(0.9, 0.2, 0.05, 1.2, paint, 1.2, 0.92));
      // Roll cage.
      for (const x of [-0.6, 0.35]) for (const z of [-0.55, 0.55]) group.add(box(0.1, 0.9, 0.1, trim, x, 1.35, z));
      group.add(box(1.05, 0.1, 1.2, trim, -0.12, 1.8, 0));
      group.add(box(0.5, 0.45, 0.6, dark, -0.5, 1.15, 0));
      wheels(group, 1.1, -1.0, 0.95, 1.25, 0.42);
      lights(group, 1.66, -1.31, 0.8, 0.65);
      break;
    }
    case "van": {
      group.add(box(3.3, 1.5, 1.8, paint, -0.1, 1.2, 0));
      group.add(wedge(0.7, 0.9, 0.5, 1.75, paint, 1.55, 0.45));
      group.add(box(0.1, 0.55, 1.5, glass, 1.56, 1.55, 0));
      group.add(box(1.2, 0.45, 1.82, glass, 0.85, 1.55, 0));
      group.add(box(3.32, 0.18, 1.82, trim, -0.1, 1.05, 0));
      wheels(group, 1.2, -1.15, 0.9);
      lights(group, 1.92, -1.76, 0.75, 0.9);
      break;
    }
    case "pickup": {
      group.add(box(3.5, 0.7, 1.8, paint, 0, 0.8, 0));
      group.add(box(1.3, 0.75, 1.7, paint, 0.15, 1.5, 0));
      group.add(box(1.32, 0.45, 1.72, glass, 0.15, 1.55, 0));
      group.add(box(1.6, 0.3, 1.6, trim, -1.0, 1.2, 0));
      group.add(box(1.5, 0.1, 1.4, dark, -1.0, 1.36, 0));
      wheels(group, 1.2, -1.15, 0.92, 1.1);
      lights(group, 1.76, -1.76, 0.9, 0.9);
      break;
    }
    case "muscle": {
      group.add(box(3.5, 0.6, 1.85, paint, 0, 0.66, 0));
      group.add(wedge(1.3, 0.3, 0.1, 1.8, paint, 1.05, 0.96));
      group.add(box(1.3, 0.5, 1.55, glass, -0.4, 1.2, 0));
      group.add(box(1.1, 0.1, 1.55, paint, -0.45, 1.5, 0));
      group.add(box(3.52, 0.62, 0.36, trim, 0, 0.67, 0.35));
      group.add(box(3.52, 0.62, 0.36, trim, 0, 0.67, -0.35));
      group.add(box(0.3, 0.15, 1.9, dark, -1.65, 1.1, 0));
      wheels(group, 1.15, -1.1, 0.9, 1.1);
      lights(group, 1.76, -1.76, 0.75, 0.93);
      break;
    }
    case "racer": {
      group.add(wedge(3.6, 0.55, 0.2, 1.7, paint, 0, 0.35));
      group.add(box(0.9, 0.38, 1.0, glass, -0.2, 0.98, 0));
      group.add(box(0.2, 0.5, 0.15, dark, -1.6, 1.0, 0.6));
      group.add(box(0.2, 0.5, 0.15, dark, -1.6, 1.0, -0.6));
      group.add(box(0.5, 0.08, 1.9, trim, -1.65, 1.28, 0));
      group.add(box(0.5, 0.06, 2.0, trim, 1.7, 0.35, 0));
      wheels(group, 1.15, -1.15, 0.95, 1.05);
      lights(group, 1.81, -1.81, 0.55, 0.85);
      break;
    }
    case "jeep": {
      group.add(box(3.2, 0.95, 1.8, paint, 0, 1.0, 0));
      group.add(box(1.6, 0.7, 1.7, glass, -0.4, 1.8, 0));
      group.add(box(1.7, 0.12, 1.8, trim, -0.4, 2.2, 0));
      group.add(box(0.2, 0.55, 1.5, dark, 1.66, 0.95, 0));
      group.add(box(0.35, 0.7, 0.7, trim, -1.75, 1.25, 0));
      wheels(group, 1.05, -1.05, 0.95, 1.25, 0.42);
      lights(group, 1.62, -1.62, 1.15, 0.9);
      break;
    }
    case "bubble": {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1.2, 18, 12), paint);
      shell.scale.set(1.35, 0.9, 0.85);
      shell.position.set(0, 1.05, 0);
      shell.castShadow = true;
      group.add(shell);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass);
      dome.scale.set(1.15, 0.9, 1.1);
      dome.position.set(0.15, 1.55, 0);
      group.add(dome);
      group.add(box(2.9, 0.18, 1.6, trim, 0, 0.55, 0));
      wheels(group, 0.95, -0.95, 0.8, 0.9);
      lights(group, 1.55, -1.55, 0.95, 0.75);
      break;
    }
    case "monster": {
      group.add(box(3.0, 0.75, 1.7, paint, 0, 1.7, 0));
      group.add(box(1.4, 0.7, 1.6, paint, -0.2, 2.35, 0));
      group.add(box(1.42, 0.45, 1.62, glass, -0.2, 2.4, 0));
      group.add(box(2.2, 0.3, 0.9, dark, 0, 1.15, 0));
      group.add(box(3.05, 0.12, 1.75, trim, 0, 2.05, 0));
      wheels(group, 1.05, -1.05, 1.1, 1.9, 0.42);
      lights(group, 1.51, -1.51, 1.85, 0.85);
      break;
    }
    case "hover": {
      group.add(wedge(3.4, 0.7, 0.3, 1.8, paint, 0, 0.55));
      group.add(box(1.2, 0.45, 1.2, glass, -0.2, 1.45, 0));
      const glow = new THREE.MeshStandardMaterial({ color: trimColour, emissive: trimColour, emissiveIntensity: 1.6 });
      for (const x of [1.1, -1.1]) for (const z of [-0.75, 0.75]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.25, 14), dark);
        pad.position.set(x, 0.45, z);
        pad.castShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 20), glow);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, 0.32, z);
        ring.name = "hover";
        group.add(pad, ring);
      }
      lights(group, 1.71, -1.71, 0.8, 0.9);
      break;
    }
    case "bus": {
      group.add(box(4.2, 1.7, 1.9, paint, 0, 1.35, 0));
      group.add(box(3.4, 0.5, 1.92, glass, -0.2, 1.75, 0));
      group.add(box(0.1, 0.6, 1.6, glass, 2.11, 1.75, 0));
      group.add(box(4.22, 0.12, 1.92, trim, 0, 1.3, 0));
      group.add(box(4.22, 0.12, 1.92, trim, 0, 0.6, 0));
      wheels(group, 1.45, -1.35, 0.92, 1.1);
      lights(group, 2.11, -2.11, 0.85, 0.95);
      break;
    }
    case "rocket": {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 3.2, 16), paint);
      body.rotation.z = Math.PI / 2;
      body.position.set(-0.1, 1.0, 0);
      body.castShadow = true;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.0, 16), trim);
      nose.rotation.z = -Math.PI / 2;
      nose.position.set(1.98, 1.0, 0);
      nose.castShadow = true;
      group.add(body, nose);
      group.add(box(0.8, 0.35, 0.9, glass, 0.4, 1.7, 0));
      for (const z of [-1, 1]) group.add(box(0.9, 0.08, 0.6, trim, -1.3, 1.0, z * 0.95));
      group.add(box(0.9, 0.6, 0.08, trim, -1.3, 1.75, 0));
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 1.0, 12),
        new THREE.MeshStandardMaterial({ color: "#ffb347", emissive: "#ff7a1a", emissiveIntensity: 2, transparent: true, opacity: 0.85 }),
      );
      flame.rotation.z = Math.PI / 2;
      flame.position.set(-2.15, 1.0, 0);
      flame.name = "flame";
      group.add(flame);
      wheels(group, 0.95, -1.0, 0.85, 0.9);
      break;
    }
  }
  return group;
}

/** Frees the GPU memory a car's shapes and paints used. */
export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && mesh.geometry !== wheelGeometry && mesh.geometry !== hubGeometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const shared = [glass, tyre, hub, dark, lamp, tail];
    for (const m of Array.isArray(material) ? material : material ? [material] : []) if (!shared.includes(m as THREE.MeshStandardMaterial)) m.dispose();
  });
}
