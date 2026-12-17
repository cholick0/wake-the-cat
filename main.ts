// World's Worst Alarm Clock: Wake the Cat
// One caption-free picture, drawn procedurally: a frantic alarm clock has
// tried a megaphone, cymbals and a bucket of water. The orange cat sleeps
// on, one paw calmly pressing snooze. No text anywhere in the image.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const W = 1024, H = 1024, SS = 2; // supersample for smooth edges
const px = new Float32Array(W * SS * H * SS * 3);
type C = [number, number, number];
const hex = (s: string): C => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

function blend(x: number, y: number, c: C, a: number) {
  if (x < 0 || y < 0 || x >= W * SS || y >= H * SS || a <= 0) return;
  const i = (y * W * SS + x) * 3;
  px[i] += (c[0] - px[i]) * a; px[i + 1] += (c[1] - px[i + 1]) * a; px[i + 2] += (c[2] - px[i + 2]) * a;
}
// filled shape via signed-distance-ish test over its bounding box
function shape(x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, col: string, alpha = 1) {
  const c = hex(col);
  const ix0 = Math.max(0, Math.floor(x0 * SS)), ix1 = Math.min(W * SS - 1, Math.ceil(x1 * SS));
  const iy0 = Math.max(0, Math.floor(y0 * SS)), iy1 = Math.min(H * SS - 1, Math.ceil(y1 * SS));
  for (let y = iy0; y <= iy1; y++) for (let x = ix0; x <= ix1; x++)
    if (inside((x + 0.5) / SS, (y + 0.5) / SS)) blend(x, y, c, alpha);
}
const ell = (cx: number, cy: number, rx: number, ry: number, col: string, rot = 0, alpha = 1) => {
  const cs = Math.cos(rot), sn = Math.sin(rot), r = Math.max(rx, ry);
  shape(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx, dy = y - cy, u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
    return u * u + v * v <= 1;
  }, col, alpha);
};
const circ = (cx: number, cy: number, r: number, col: string, alpha = 1) => ell(cx, cy, r, r, col, 0, alpha);
const ring = (cx: number, cy: number, r: number, wdt: number, col: string, a0 = 0, a1 = Math.PI * 2, alpha = 1) =>
  shape(cx - r - wdt, cy - r - wdt, cx + r + wdt, cy + r + wdt, (x, y) => {
    const d = Math.hypot(x - cx, y - cy); if (Math.abs(d - r) > wdt / 2) return false;
    let a = Math.atan2(y - cy, x - cx); if (a < 0) a += Math.PI * 2;
    let s = a0, e = a1; while (s < 0) { s += Math.PI * 2; e += Math.PI * 2; }
    return (a >= s && a <= e) || (a + Math.PI * 2 >= s && a + Math.PI * 2 <= e);
  }, col, alpha);
const seg = (x1: number, y1: number, x2: number, y2: number, wdt: number, col: string, alpha = 1) => {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  shape(Math.min(x1, x2) - wdt, Math.min(y1, y2) - wdt, Math.max(x1, x2) + wdt, Math.max(y1, y2) + wdt, (x, y) => {
    let t = ((x - x1) * dx + (y - y1) * dy) / L2; t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= wdt / 2;
  }, col, alpha);
};
const poly = (pts: [number, number][], col: string, alpha = 1) => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  shape(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }, col, alpha);
};
const rrect = (x: number, y: number, w: number, h: number, r: number, col: string, alpha = 1) =>
  shape(x, y, x + w, y + h, (pxx, pyy) => {
    const qx = Math.max(x + r - pxx, 0, pxx - (x + w - r)), qy = Math.max(y + r - pyy, 0, pyy - (y + h - r));
    return qx * qx + qy * qy <= r * r;
  }, col, alpha);
const curve = (pts: [number, number][], wdt: number, col: string, alpha = 1) => {
  for (let i = 0; i < pts.length - 1; i++) seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], wdt, col, alpha);
};
const bez = (p0: [number, number], p1: [number, number], p2: [number, number], wdt: number, col: string, alpha = 1) => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); }
  curve(pts, wdt, col, alpha);
};

// ---- room: dawn wall, window, floor ----
for (let y = 0; y < H * SS; y++) {
  const t = y / (H * SS);
  const top = hex("#33506e"), mid = hex("#7fa8bd"), c: C = [0, 0, 0];
  for (let k = 0; k < 3; k++) c[k] = top[k] + (mid[k] - top[k]) * Math.min(1, t * 1.5);
  for (let x = 0; x < W * SS; x++) blend(x, y, c, 1);
}
rrect(70, 60, 250, 330, 120, "#f7d9a0");            // arched window glow
rrect(88, 78, 214, 294, 104, "#ffe9bd");
circ(195, 300, 62, "#ffb84d");                       // rising sun
ell(150, 210, 58, 20, "#ffffff", 0, 0.75); ell(255, 150, 46, 16, "#ffffff", 0, 0.7);
seg(195, 78, 195, 372, 10, "#8a5a3b"); seg(88, 225, 302, 225, 10, "#8a5a3b");
ring(195, 225, 128, 14, "#8a5a3b", Math.PI, Math.PI * 2);
poly([[320, 120], [760, 430], [820, 560], [330, 400]], "#ffdf9e", 0.20); // sunbeam
poly([[320, 300], [700, 640], [740, 730], [330, 430]], "#ffdf9e", 0.14);
rrect(0, 800, 1024, 224, 0, "#9a6a48");              // floor
for (let i = 0; i < 6; i++) seg(0, 838 + i * 34, 1024, 838 + i * 34, 3, "#855a3c", 0.6);
ell(520, 915, 430, 78, "#b5524f"); ell(520, 915, 360, 58, "#c96a5e"); ell(520, 915, 270, 40, "#b5524f");

// ---- bed ----
rrect(838, 380, 96, 430, 34, "#7a4a30");             // headboard
rrect(858, 404, 56, 382, 24, "#8a5a3b");
rrect(120, 640, 830, 180, 36, "#6e4230");            // frame
rrect(132, 596, 806, 96, 40, "#fdf3df");             // mattress
rrect(132, 648, 806, 150, 44, "#3d5a99");            // blanket
rrect(132, 648, 806, 34, 17, "#54749f");
for (let i = 0; i < 26; i++) {                        // blanket dots (deterministic)
  const x = 175 + ((i * 173) % 720), y = 705 + ((i * 61) % 72);
  circ(x, y, 9, "#f2c14e", 0.85);
}
ell(806, 590, 150, 62, "#fff7e8", -0.08);            // pillow
ell(806, 582, 132, 50, "#ffffff", -0.08);
seg(180, 820, 180, 872, 22, "#5d3826"); seg(890, 820, 890, 872, 22, "#5d3826");

// ---- the cat: enormous, orange, utterly asleep ----
const OR = "#f28c28", OR_D = "#d96f14", CREAM = "#ffe3ba";
bez([430, 700], [300, 790], [215, 700], 52, OR);     // tail curling off the bed
bez([430, 700], [300, 790], [215, 700], 52, OR);
for (const t of [0.25, 0.5, 0.75]) {                 // tail stripes
  const u = 1 - t, x = u * u * 430 + 2 * u * t * 300 + t * t * 215, y = u * u * 700 + 2 * u * t * 790 + t * t * 700;
  circ(x, y, 27, OR_D, 0.55);
}
ell(620, 645, 295, 158, OR, -0.10);                  // body
ell(640, 672, 205, 112, CREAM, -0.10);               // belly
for (let i = 0; i < 4; i++)                          // back stripes
  bez([470 + i * 78, 520 + i * 6], [492 + i * 78, 566], [466 + i * 78, 606], 17, OR_D, 0.75);
seg(500, 742, 408, 800, 74, OR);                     // hind leg flopped out
ell(392, 806, 58, 40, OR, 0.5);                      // hind paw
for (let i = -1; i <= 1; i++) seg(372 + i * 26, 782, 366 + i * 26, 806, 6, OR_D);
seg(742, 726, 842, 782, 70, OR);                     // other hind leg
ell(858, 788, 56, 38, OR, -0.4);
for (let i = -1; i <= 1; i++) seg(842 + i * 26, 762, 848 + i * 26, 786, 6, OR_D);
// head on the pillow
poly([[712, 452], [742, 356], [796, 428]], OR);      // far ear
poly([[728, 436], [746, 384], [776, 428]], "#f7a8a0");
circ(806, 512, 138, OR);                             // head
poly([[858, 404], [922, 330], [936, 442]], OR);      // near ear, flopped flat by noise
poly([[876, 410], [914, 362], [922, 430]], "#f7a8a0");
for (let i = 0; i < 3; i++) seg(748 + i * 44, 396, 742 + i * 44, 438, 13, OR_D, 0.8);
ell(820, 566, 92, 66, CREAM);                        // muzzle
bez([724, 500], [756, 526], [790, 500], 11, "#7a3c10");   // closed eye (contented curve)
bez([836, 500], [868, 526], [902, 500], 11, "#7a3c10");
poly([[798, 546], [836, 546], [817, 570]], "#e2607a");    // nose
bez([817, 570], [800, 596], [772, 590], 9, "#7a3c10");    // sleepy smile
bez([817, 570], [834, 596], [862, 590], 9, "#7a3c10");
ell(842, 606, 26, 17, "#f28ba0", 0.35);              // tongue lolling out
for (const s of [-1, 1]) for (let i = 0; i < 3; i++)     // whiskers
  seg(817 + s * 44, 556 + i * 16, 817 + s * 150, 540 + i * 26, 5, "#ffffff", 0.9);
circ(716, 562, 26, "#f7a35c", 0.8); circ(922, 562, 26, "#f7a35c", 0.8); // cheeks
// front paw draped over one ear
bez([706, 640], [648, 560], [682, 486], 58, OR);
ell(688, 478, 44, 52, OR, 0.35);
for (let i = -1; i <= 1; i++) seg(668 + i * 22, 446, 664 + i * 22, 472, 6, OR_D);

// ---- the clock: small, frantic, out of ideas ----
const CX = 300, CY = 452;
seg(CX - 62, CY + 118, CX - 96, CY + 196, 20, "#444c5c");  // legs, braced
seg(CX + 62, CY + 118, CX + 104, CY + 196, 20, "#444c5c");
ell(CX - 104, CY + 204, 34, 14, "#2f3542"); ell(CX + 112, CY + 204, 34, 14, "#2f3542");
// ringing motion arcs
for (const r of [168, 202, 236]) {
  ring(CX, CY, r, 11, "#ffd23f", Math.PI * 0.72, Math.PI * 1.28, 0.9);
  ring(CX, CY, r, 11, "#ffd23f", -Math.PI * 0.28, Math.PI * 0.28, 0.55);
}
// arms first (behind body): left arm up with a cymbal, right arm to megaphone
bez([CX - 118, CY + 30], [CX - 196, CY - 60], [CX - 178, CY - 168], 26, "#444c5c");
bez([CX + 118, CY + 20], [CX + 200, CY - 30], [CX + 238, CY - 96], 26, "#444c5c");
circ(CX, CY, 142, "#c93b3b");                        // body shell
circ(CX, CY, 128, "#e04a3a");
circ(CX, CY, 112, "#fff6e3");                        // face
for (let i = 0; i < 12; i++) {                       // tick marks, no numbers
  const a = (i / 12) * Math.PI * 2, r1 = i % 3 === 0 ? 86 : 94;
  seg(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1, CX + Math.cos(a) * 104, CY + Math.sin(a) * 104, i % 3 === 0 ? 9 : 5, "#444c5c");
}
seg(CX, CY, CX + 52, CY - 66, 13, "#2f3542");        // hands: nearly seven
seg(CX, CY, CX - 8, CY - 92, 9, "#2f3542");
circ(CX, CY, 13, "#c93b3b");
// bells: one hammering, one dangling broken on its spring
bez([CX - 84, CY - 108], [CX - 128, CY - 156], [CX - 168, CY - 150], 16, "#8a93a5");
ell(CX - 186, CY - 142, 52, 40, "#f2c14e", -0.5);
ell(CX - 198, CY - 156, 30, 18, "#ffd873", -0.5);
curve([[CX + 84, CY - 108], [CX + 118, CY - 140], [CX + 104, CY - 168], [CX + 138, CY - 188], [CX + 150, CY - 160]], 9, "#8a93a5");
ell(CX + 168, CY - 138, 48, 38, "#f2c14e", 0.9);     // broken bell hanging sideways
seg(CX + 140, CY - 168, CX + 196, CY - 112, 7, "#b8860b");
seg(CX, CY - 140, CX, CY - 176, 16, "#8a93a5");      // snooze button stem
rrect(CX - 58, CY - 200, 104, 26, 13, "#ffd23f");     // THE snooze button
// face: squeezed-shut shouting eyes, wide open mouth
seg(CX - 62, CY - 34, CX - 30, CY - 18, 11, "#2f3542"); seg(CX - 62, CY - 2, CX - 30, CY - 18, 11, "#2f3542");
seg(CX + 62, CY - 34, CX + 30, CY - 18, 11, "#2f3542"); seg(CX + 62, CY - 2, CX + 30, CY - 18, 11, "#2f3542");
ell(CX, CY + 52, 34, 42, "#7a2430");                 // shouting mouth
ell(CX, CY + 74, 22, 16, "#e2607a");
circ(CX - 78, CY + 34, 17, "#f2a65a", 0.85); circ(CX + 78, CY + 34, 17, "#f2a65a", 0.85);
// sweat flying off
for (const [sx, sy, r] of [[CX - 158, CY - 60, 15], [CX - 186, CY + 6, 12], [CX + 160, CY - 44, 14], [CX + 128, CY - 196, 11]] as const) {
  poly([[sx, sy - r * 1.7], [sx - r, sy + r * 0.5], [sx + r, sy + r * 0.5]], "#7fd4f2");
  circ(sx, sy + r * 0.4, r * 0.92, "#7fd4f2");
}
// cymbal in the raised hand
ell(CX - 178, CY - 196, 74, 30, "#f2c14e", -0.35);
ell(CX - 178, CY - 204, 44, 18, "#ffd873", -0.35);
circ(CX - 178, CY - 212, 13, "#b8860b");
for (const a of [-2.6, -2.0, -1.4]) seg(CX - 178 + Math.cos(a) * 86, CY - 196 + Math.sin(a) * 40, CX - 178 + Math.cos(a) * 112, CY - 196 + Math.sin(a) * 52, 7, "#ffd23f");
// megaphone aimed at the cat's head
poly([[CX + 232, CY - 128], [CX + 352, CY - 196], [CX + 352, CY - 44], [CX + 232, CY - 84]], "#3d7ea6");
ell(CX + 352, CY - 120, 26, 78, "#2c5f7d");
ell(CX + 352, CY - 120, 15, 58, "#17384c");
rrect(CX + 214, CY - 122, 30, 52, 10, "#2c5f7d");
circ(CX + 238, CY - 96, 17, "#ffd23f");              // gripping hand
// sound blasts from megaphone to the cat ear — bouncing off
for (const r of [40, 74, 108]) ring(CX + 372, CY - 120, r, 11, "#ffe066", -0.55, 0.55, 0.95);
// (sound dies against the paw over the ear)

// ---- cat's other paw, calmly pressing snooze (drawn last, on top) ----
bez([560, 580], [440, 440], [338, 296], 46, OR);
for (let i = 0; i < 3; i++) bez([492 - i * 52, 486 - i * 58], [512 - i * 52, 512 - i * 58], [486 - i * 52, 538 - i * 58], 14, OR_D, 0.7);
ell(CX + 34, CY - 210, 50, 33, OR, -0.15);            // paw squashing the button
for (let i = -1; i <= 1; i++) seg(CX - 24 + i * 30, CY - 232, CX - 28 + i * 30, CY - 206, 7, OR_D);
circ(CX + 8, CY - 222, 13, "#f7a8a0"); circ(CX + 62, CY - 216, 13, "#f7a8a0"); // toe beans peeking

// ---- failed props: tipped water bucket + puddle, dropped trumpet ----
ell(150, 908, 118, 26, "#7fd4f2", 0, 0.85);
ell(150, 904, 84, 17, "#a8e4f7", 0, 0.9);
poly([[86, 852], [196, 852], [182, 916], [100, 916]], "#8a93a5");
ell(141, 852, 56, 15, "#aab3c2"); ell(141, 852, 42, 10, "#7fd4f2");
bez([92, 856], [60, 812], [96, 792], 8, "#6b7484");
circ(238, 884, 10, "#7fd4f2"); circ(272, 900, 7, "#7fd4f2"); circ(56, 892, 8, "#7fd4f2");
seg(430, 838, 560, 866, 20, "#f2c14e");              // trumpet abandoned on the rug
poly([[560, 838], [628, 812], [628, 896], [560, 878]], "#f2c14e");
ell(628, 854, 14, 44, "#d9a41f");
for (let i = 0; i < 3; i++) rrect(462 + i * 30, 822 + i * 6, 14, 26, 5, "#d9a41f");

// ---- sleep bubbles drifting from the cat's nose (no letters, just bubbles) ----
for (const [bx, by, r] of [[884, 470, 17], [922, 414, 25], [950, 344, 35]] as const) {
  circ(bx, by, r, "#cfeaf7", 0.55);
  ring(bx, by, r - 3, 5, "#ffffff", 0, Math.PI * 2, 0.8);
  circ(bx - r * 0.35, by - r * 0.35, r * 0.22, "#ffffff", 0.9);
}

// ---- downsample + PNG encode ----
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
      s += px[((y * SS + dy) * W * SS + x * SS + dx) * 3 + k];
    raw[y * (1 + W * 3) + 1 + x * 3 + k] = Math.round(s / (SS * SS));
  }
}
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (buf: Buffer) => { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
]);
const out = process.env.OUTPUT_DIR || "/output";
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "entry.png"), png);
console.log(`entry.png ${W}x${H} ${png.length} bytes`);
