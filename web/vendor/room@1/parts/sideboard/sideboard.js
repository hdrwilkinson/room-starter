// Freestanding 360-degree low credenza sideboard (works as a walkable room divider)
// with splayed tapered legs at y = 0, solid finished rear panelling, recessed fluted/minimal/cane
// doors with brass pulls, and optional bevelled stone top.

import { decalTexture, registerPart, STONE, THREE, WOOD } from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */

const meta = { freestanding: true };

/**
 * Tapered splayed leg with strictly horizontal bottom (y = 0) and top (y = h) caps.
 * @param {number} rBot
 * @param {number} rTop
 * @param {number} h
 * @param {number} dx
 * @param {number} dz
 */
function splayedLegGeo(rBot, rTop, h, dx, dz) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 12);
  g.translate(0, h / 2, 0);
  const pos = g.attributes['position'];
  if (pos instanceof THREE.BufferAttribute) {
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / h;
      pos.setX(i, pos.getX(i) + dx * t);
      pos.setZ(i, pos.getZ(i) + dz * t);
    }
    g.computeVertexNormals();
  }
  return g;
}

/**
 * Procedural octagonal rattan cane webbing texture (256x256, budgeted via texmem).
 */
function caneTexture() {
  return decalTexture(
    'sideboard:cane',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#3c2e20';
      ctx.fillRect(0, 0, w, h);
      const cells = 12;
      const step = w / cells;
      ctx.strokeStyle = '#d7ba84';
      ctx.lineWidth = Math.max(1.5, step * 0.14);
      // Orthogonal strands.
      for (let i = 0; i <= cells; i++) {
        const p = i * step;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
      // Diagonal rattan webbing strands.
      ctx.strokeStyle = '#e5cca0';
      ctx.lineWidth = Math.max(1.2, step * 0.11);
      for (let i = -cells; i <= cells * 2; i++) {
        const off = i * step;
        ctx.beginPath();
        ctx.moveTo(off, 0);
        ctx.lineTo(off + h, h);
        ctx.moveTo(off, h);
        ctx.lineTo(off + h, 0);
        ctx.stroke();
      }
    },
    { repeat: [2, 2] },
  );
}

/**
 * Adds under-carcass timber stretcher rail and splayed tapered legs resting strictly at y = 0.
 * @param {PartKit} k
 * @param {{ w: number, d: number, legH: number, woodMat: string, seed: number }} cfg
 */
function addBase(k, cfg) {
  const { w, d, legH, woodMat, seed } = cfg;
  const rx = w / 2 - 0.13;
  const rz = d / 2 - 0.085;

  // Under-carcass perimeter plinth rail tying the splayed legs together.
  k.rounded(w - 0.22, 0.032, d - 0.14, 0.006, {
    mat: woodMat,
    seed,
    pos: [0, legH - 0.016, 0],
    part: 'underFrame',
  });

  /** @type {[number, number, number, number, string][]} */
  const legs = [
    [-rx - 0.022, -rz - 0.016, 0.022, 0.016, 'legBL'],
    [rx + 0.022, -rz - 0.016, -0.022, 0.016, 'legBR'],
    [-rx - 0.022, rz + 0.016, 0.022, -0.016, 'legFL'],
    [rx + 0.022, rz + 0.016, -0.022, -0.016, 'legFR'],
  ];
  if (w >= 1.45) legs.push([0, 0, 0, 0, 'legCenter']);

  for (const [fx, fz, dx, dz, part] of legs) {
    k.mesh(splayedLegGeo(0.02, 0.03, legH - 0.004, dx, dz), {
      mat: woodMat,
      seed: seed + 1,
      pos: [fx, 0, fz],
      part,
    });
  }
}

/**
 * Adds the wood carcass, optional bevelled stone top, and gallery-finished 180-degree rear back.
 * @param {PartKit} k
 * @param {{ w: number, d: number, legH: number, bodyH: number, slabT: number, sideT: number, woodMat: string, topMat: string | undefined, seed: number }} cfg
 */
function addCarcass(k, cfg) {
  const { w, d, legH, bodyH, slabT, sideT, woodMat, topMat, seed } = cfg;
  const hasStone = topMat !== undefined;
  const topSlabT = hasStone ? 0.03 : slabT;
  const sideH = bodyH - slabT - topSlabT;
  const sideCenterY = legH + slabT + sideH / 2;

  // Bottom horizontal board.
  k.rounded(w, slabT, d, 0.005, {
    mat: woodMat,
    seed,
    pos: [0, legH + slabT / 2, 0],
    part: 'bottomBoard',
  });

  // Top board or slightly overhanging bevelled stone slab.
  const topOver = hasStone ? 0.012 : 0;
  k.rounded(w + topOver, topSlabT, d + topOver, hasStone ? 0.006 : 0.005, {
    mat: topMat ?? woodMat,
    seed: seed + 2,
    pos: [0, legH + bodyH - topSlabT / 2, 0],
    part: 'topBoard',
  });

  // Left & right side walls stopping cleanly between bottom and top boards (zero coplanar faces).
  for (const side of [-1, 1]) {
    k.rounded(sideT, sideH - 0.002, d - 0.008, 0.004, {
      mat: woodMat,
      seed: seed + 3,
      pos: [side * (w / 2 - sideT / 2), sideCenterY, 0],
      part: side < 0 ? 'sideL' : 'sideR',
    });
  }

  // Solid architectural rear back panel inset slightly inside carcass for crisp shadow reveal.
  const innerW = w - sideT * 2 - 0.008;
  const backT = 0.022;
  const backZ = -d / 2 + backT / 2 + 0.008;
  k.box(innerW, sideH - 0.006, backT, {
    mat: woodMat,
    seed: seed + 4,
    pos: [0, sideCenterY, backZ],
    part: 'backPanel',
  });

  // Subtle vertical architectural batten trims on the 180-degree back face (stepped 0.005 proud).
  for (let i = -1; i <= 1; i++) {
    k.rounded(0.016, sideH - 0.04, 0.01, 0.003, {
      mat: woodMat,
      seed: seed + 5,
      pos: [i * (innerW * 0.25), sideCenterY, -d / 2 + 0.004],
      part: `backTrim${i + 1}`,
    });
  }

  // Internal vertical centre divider behind the door seams.
  k.box(0.02, sideH - 0.01, d - 0.075, {
    mat: woodMat,
    seed: seed + 6,
    pos: [0, sideCenterY, -0.005],
    part: 'divider',
  });
}

/**
 * Adds one recessed credenza door with style-specific joinery and brass hardware.
 * @param {PartKit} k
 * @param {{ idx: number, style: 'fluted' | 'minimal' | 'cane', cx: number, cy: number, dw: number, dh: number, frontZ: number, woodMat: string, pullSide: number, seed: number }} cfg
 */
function addDoor(k, cfg) {
  const { idx, style, cx, cy, dw, dh, frontZ, woodMat, pullSide, seed } = cfg;
  const doorT = 0.02;
  const doorZ = frontZ - doorT / 2 - 0.008;

  if (style === 'fluted') {
    k.rounded(dw, dh, doorT, 0.004, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx, cy, doorZ],
      part: `door${idx}`,
    });
    const slats = Math.max(3, Math.round(dw / 0.078));
    const span = dw - 0.052;
    const step = slats > 1 ? span / (slats - 1) : 0;
    const battenW = Math.min(0.02, step * 0.32);
    for (let s = 0; s < slats; s++) {
      k.box(battenW, dh - 0.032, 0.01, {
        mat: woodMat,
        seed: seed + idx + 10,
        pos: [cx - span / 2 + s * step, cy, doorZ + doorT / 2 + 0.006],
        part: `doorFlute${idx}`,
      });
    }
    // Slender vertical brass bar pull on standoffs proud of the battens.
    const px = cx + pullSide * (dw / 2 - 0.045);
    const pullZ = doorZ + doorT / 2 + 0.028;
    k.cyl(0.006, 0.006, 0.14, 10, {
      mat: 'brass',
      pos: [px, cy + 0.04, pullZ],
      part: `pull${idx}`,
    });
    for (const py of [cy - 0.01, cy + 0.09]) {
      const standGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 8);
      standGeo.rotateX(Math.PI / 2);
      k.mesh(standGeo, {
        mat: 'brass',
        pos: [px, py, pullZ - 0.01],
        part: `pull${idx}`,
      });
    }
    return;
  }

  if (style === 'cane') {
    const rail = 0.042;
    const innerW = Math.max(0.08, dw - rail * 2);
    const innerH = Math.max(0.12, dh - rail * 2);
    // Four shaker door frame members (top/bottom full width, left/right fit cleanly between).
    k.rounded(dw, rail, doorT, 0.004, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx, cy + dh / 2 - rail / 2, doorZ],
      part: `doorFrameT${idx}`,
    });
    k.rounded(dw, rail, doorT, 0.004, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx, cy - dh / 2 + rail / 2, doorZ],
      part: `doorFrameB${idx}`,
    });
    k.rounded(rail, innerH - 0.004, doorT - 0.004, 0.003, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx - dw / 2 + rail / 2, cy, doorZ],
      part: `doorFrameL${idx}`,
    });
    k.rounded(rail, innerH - 0.004, doorT - 0.004, 0.003, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx + dw / 2 - rail / 2, cy, doorZ],
      part: `doorFrameR${idx}`,
    });
    // Recessed woven cane webbing panel inset 0.006 behind frame front face.
    const caneGeo = new THREE.BoxGeometry(innerW - 0.004, innerH - 0.004, 0.008);
    k.decal(caneGeo, caneTexture(), {
      gloss: 0.05,
      shade: 0.85,
      warm: 0.75,
      pos: [cx, cy, doorZ - 0.003],
      part: `canePanel${idx}`,
    });
  } else {
    // Minimal bevelled wood door slab.
    k.rounded(dw, dh, doorT, 0.005, {
      mat: woodMat,
      seed: seed + idx,
      pos: [cx, cy, doorZ],
      part: `door${idx}`,
    });
  }

  // Turned circular brass knob pull mounted cleanly on a standoff.
  const kx = cx + pullSide * (dw / 2 - 0.048);
  const ky = cy + dh * 0.24;
  const stemGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.018, 10);
  stemGeo.rotateX(Math.PI / 2);
  k.mesh(stemGeo, {
    mat: 'brass',
    pos: [kx, ky, doorZ + doorT / 2 + 0.009],
    part: `knob${idx}`,
  });
  const discGeo = new THREE.CylinderGeometry(0.015, 0.013, 0.009, 14);
  discGeo.rotateX(Math.PI / 2);
  k.mesh(discGeo, {
    mat: 'brass',
    pos: [kx, ky, doorZ + doorT / 2 + 0.02],
    part: `knob${idx}`,
  });
}

/**
 * Adds the row of evenly spaced credenza doors across the front opening.
 * @param {PartKit} k
 * @param {{ w: number, d: number, sideT: number, innerH: number, doorCY: number, style: 'fluted' | 'minimal' | 'cane', woodMat: string, seed: number }} cfg
 */
function addDoorRow(k, cfg) {
  const { w, d, sideT, innerH, doorCY, style, woodMat, seed } = cfg;
  const doors = w >= 1.35 ? 4 : 3;
  const innerW = w - sideT * 2;
  const gap = 0.01;
  const dw = (innerW - gap * (doors + 1)) / doors;
  const dh = innerH - 0.016;
  for (let i = 0; i < doors; i++) {
    const cx = -innerW / 2 + gap + dw / 2 + i * (dw + gap);
    addDoor(k, {
      idx: i,
      style,
      cx,
      cy: doorCY,
      dw,
      dh,
      frontZ: d / 2,
      woodMat,
      pullSide: i % 2 === 0 ? 1 : -1,
      seed,
    });
  }
}

/** @type {PartBuilder} */
function build(k, o, _R) {
  const seed = o.seed ?? 53;
  const style = o.style === 'minimal' || o.style === 'cane' ? o.style : 'fluted';
  const woodMat = o.wood !== undefined && WOOD[o.wood] !== undefined ? o.wood : 'walnut';
  const topMat = o.top !== undefined && STONE[o.top] !== undefined ? o.top : undefined;

  const w = o.w ?? 1.6;
  const h = o.h ?? 0.78;
  const d = o.d ?? 0.44;
  const legH = 0.21;
  const bodyH = h - legH;
  const slabT = 0.026;
  const sideT = 0.026;
  const topSlabT = topMat !== undefined ? 0.03 : slabT;
  const innerH = bodyH - slabT - topSlabT;
  const doorCY = legH + slabT + innerH / 2;

  addBase(k, { w, d, legH, woodMat, seed });
  addCarcass(k, { w, d, legH, bodyH, slabT, sideT, woodMat, topMat, seed: seed + 10 });
  addDoorRow(k, { w, d, sideT, innerH, doorCY, style, woodMat, seed: seed + 20 });

  k.shadow(w * 0.9, d * 0.88, [0, 0.002, 0]);
}

registerPart(['sideboard'], build, meta);

export { build, meta };
