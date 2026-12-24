// The jump between two shops, and the sign over the player's head.
import * as THREE from 'three';
import { ball, clay, plate, turned, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';

const GOLD = '#f2bb3f';

function star(size: number): Clay[] {
  const shape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? size * 0.5 : size;
    return new THREE.Vector2(r * Math.sin((i * Math.PI) / 5), r * Math.cos((i * Math.PI) / 5));
  }));
  // Turned to look at the viewer.
  return [clay(plate(shape, size * 0.5, size * 0.2).rotateX(-0.5).rotateY(Math.PI / 4), GOLD, [0, 0, 0], { gloss: 0.9 })];
}

export function effectParts(): Part[] {
  return [
    { name: 'jump-star', draw: star(0.06) },
    { name: 'jump-puff', draw: [clay(ball(0.075, [1, 0.92, 1], 0.1, 2), '#fdf6e6', [0, 0, 0], { gloss: 0.3, dents: 0.08 })] },
    { name: 'jump-ring', draw: [clay(new THREE.TorusGeometry(0.3, 0.026, 12, 64).rotateX(Math.PI / 2), GOLD, [0, 0.026, 0], { gloss: 1 })] },
    { name: 'player-ring', draw: [clay(new THREE.TorusGeometry(0.17, 0.014, 12, 48).rotateX(Math.PI / 2), '#fff3cf', [0, 0.012, 0], { gloss: 0.8 })] },
    {
      // Shown at a fixed size, so it needs its pixels at any zoom.
      name: 'player-pin', scale: 2,
      draw: [
        clay(turned([[0, 0], [0.03, 0.04], [0.09, 0.13], [0.115, 0.21], [0.085, 0.29], [0, 0.325]], 36), GOLD, [0, 0, 0], { gloss: 0.9 }),
        ...[clay(new THREE.TorusGeometry(0.036, 0.0145, 12, 28), '#fffaf0', [0, 0.262, 0.108]),
          clay(new THREE.CapsuleGeometry(0.0135, 0.085, 6, 12), '#fffaf0', [0, 0.178, 0.112]),
          clay(new THREE.CapsuleGeometry(0.0115, 0.022, 6, 12).rotateZ(Math.PI / 2), '#fffaf0', [0.022, 0.143, 0.108]),
          clay(new THREE.CapsuleGeometry(0.0115, 0.022, 6, 12).rotateZ(Math.PI / 2), '#fffaf0', [0.022, 0.176, 0.112]),
        ].map((piece) => piece.rotateY(Math.PI / 4)),
      ],
    },
  ];
}
