// The shape of a vector layer as people edit it: subpaths of points, each with an optional curve
// handle on either side. Handles are absolute positions. SVG path data goes in and comes out; every
// arc and quadratic becomes the cubic curve that draws the same line.
//   model = [{ closed, points: [{ x, y, in: {x,y}|null, out: {x,y}|null }] }]
const near = (a, b, by = 1e-6) => Math.abs(a.x - b.x) < by && Math.abs(a.y - b.y) < by;
const point = (x, y) => ({ x, y, in: null, out: null });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function arcToCubics(from, rx, ry, rotation, large, sweep, to) {
    if (!rx || !ry || near(from, to)) return [];
    rx = Math.abs(rx); ry = Math.abs(ry); const phi = rotation * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi);
    const dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2;
    const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
    const grow = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry); if (grow > 1) { rx *= Math.sqrt(grow); ry *= Math.sqrt(grow); }
    const under = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - under) / under));
    const cxp = k * rx * y1 / ry, cyp = -k * ry * x1 / rx;
    const cx = cos * cxp - sin * cyp + (from.x + to.x) / 2, cy = sin * cxp + cos * cyp + (from.y + to.y) / 2;
    const start = Math.atan2((y1 - cyp) / ry, (x1 - cxp) / rx); let turn = Math.atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx) - start;
    if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI;
    const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)), step = turn / count, pull = 4 / 3 * Math.tan(step / 4);
    const place = (x, y) => ({ x: cx + cos * rx * x - sin * ry * y, y: cy + sin * rx * x + cos * ry * y });
    return Array.from({ length: count }, (_, index) => {
        const a = start + index * step, b = a + step;
        return [place(Math.cos(a) - pull * Math.sin(a), Math.sin(a) + pull * Math.cos(a)), place(Math.cos(b) + pull * Math.sin(b), Math.sin(b) - pull * Math.cos(b)), index === count - 1 ? to : place(Math.cos(b), Math.sin(b))];
    });
}

export function parsePath(d) {
    const model = []; let sub = null, at = { x: 0, y: 0 }, start = at, lastCubic = null, lastQuad = null;
    const open = () => { if (!sub) { sub = { closed: false, points: [point(at.x, at.y)] }; model.push(sub); } return sub; };
    const line = (to) => { open().points.push(point(to.x, to.y)); at = to; };
    const curve = (c1, c2, to) => { const points = open().points; points.at(-1).out = near(c1, at) ? null : c1; points.push({ ...point(to.x, to.y), in: near(c2, to) ? null : c2 }); at = to; };
    const sizes = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
    for (const [, letter, body] of String(d || '').matchAll(/([a-zA-Z])([^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*)/g)) {
        const name = letter.toUpperCase(), size = sizes[name]; if (size === undefined) break;
        const relative = letter !== name;
        let numbers;
        if (name === 'A') { // Arc flags may be written without spaces: "a5 5 0 0110 10".
            numbers = []; const read = /\s*,?\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)/iy, flag = /\s*,?\s*([01])/y; let index = 0, position = 0, match;
            for (;;) { const rule = [3, 4].includes(index % 7) ? flag : read; rule.lastIndex = position; match = rule.exec(body); if (!match) break; numbers.push(Number(match[1])); position = rule.lastIndex; index += 1; }
        } else numbers = (body.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).map(Number);
        if (name === 'Z') { if (sub) { const { points } = sub; if (points.length > 1 && near(points[0], points.at(-1), 1e-3)) { points[0].in = points.pop().in; } sub.closed = true; } at = start; sub = null; lastCubic = lastQuad = null; continue; }
        for (let index = 0; index + size <= numbers.length; index += size) {
            const n = numbers.slice(index, index + size), base = relative ? at : { x: 0, y: 0 };
            const xy = (i) => ({ x: n[i] + base.x, y: n[i + 1] + base.y }); const from = at; let cubic = null, quad = null;
            if (name === 'M' && index === 0) { at = xy(0); start = at; sub = null; open(); }
            else if (name === 'M' || name === 'L') line(xy(0));
            else if (name === 'H') line({ x: n[0] + base.x, y: at.y });
            else if (name === 'V') line({ x: at.x, y: n[0] + base.y });
            else if (name === 'C') { cubic = xy(2); curve(xy(0), cubic, xy(4)); }
            else if (name === 'S') { cubic = xy(0); curve(lastCubic ? lerp(lastCubic, from, 2) : from, cubic, xy(2)); }
            else if (name === 'Q' || name === 'T') { quad = name === 'Q' ? xy(0) : lastQuad ? lerp(lastQuad, from, 2) : from; const to = xy(name === 'Q' ? 2 : 0); curve(lerp(from, quad, 2 / 3), lerp(to, quad, 2 / 3), to); }
            else if (name === 'A') { const to = { x: n[5] + base.x, y: n[6] + base.y }; const cubics = arcToCubics(from, n[0], n[1], n[2], n[3], n[4], to); if (cubics.length) cubics.forEach((part) => curve(...part)); else line(to); }
            lastCubic = cubic; lastQuad = quad;
        }
    }
    return model.filter((item) => item.points.length > 1 || item.closed);
}

export const segmentCount = (sub) => (sub.closed ? sub.points.length : sub.points.length - 1);
export function segment(sub, index) {
    const a = sub.points[index], b = sub.points[(index + 1) % sub.points.length];
    return [a, a.out || a, b.in || b, b].map(({ x, y }) => ({ x, y }));
}
const straight = (sub, index) => !sub.points[index].out && !sub.points[(index + 1) % sub.points.length].in;

export function pathData(model, precision = 2) {
    const n = (value) => String(Number(value.toFixed(precision))); const xy = (p) => `${n(p.x)} ${n(p.y)}`;
    return model.filter((sub) => sub.points.length).map((sub) => {
        const parts = [`M${xy(sub.points[0])}`];
        for (let index = 0; index < segmentCount(sub); index += 1) {
            const [, c1, c2, to] = segment(sub, index);
            if (!straight(sub, index)) parts.push(`C${xy(c1)} ${xy(c2)} ${xy(to)}`);
            else if (!(sub.closed && index === sub.points.length - 1)) parts.push(`L${xy(to)}`);
        }
        return parts.join('') + (sub.closed ? 'Z' : '');
    }).join('');
}

export const mapModel = (model, change) => model.map((sub) => ({ ...sub, points: sub.points.map((p) => ({ ...change(p), in: p.in && change(p.in), out: p.out && change(p.out) })) }));
export const at = ([a, b, c, d], t) => { const u = 1 - t; const mix = (k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]; return { x: mix('x'), y: mix('y') }; };

// The real edge of the drawing, not of its handles.
export function boundsOf(model) {
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const add = (p) => { box.left = Math.min(box.left, p.x); box.right = Math.max(box.right, p.x); box.top = Math.min(box.top, p.y); box.bottom = Math.max(box.bottom, p.y); };
    model.forEach((sub) => {
        sub.points.forEach(add);
        for (let index = 0; index < segmentCount(sub); index += 1) {
            const s = segment(sub, index);
            ['x', 'y'].forEach((k) => {
                const a = -s[0][k] + 3 * s[1][k] - 3 * s[2][k] + s[3][k], b = 2 * (s[0][k] - 2 * s[1][k] + s[2][k]), c = s[1][k] - s[0][k];
                const roots = Math.abs(a) < 1e-9 ? (Math.abs(b) < 1e-9 ? [] : [-c / b]) : [1, -1].map((sign) => (-b + sign * Math.sqrt(b * b - 4 * a * c)) / (2 * a));
                roots.filter((t) => t > 0 && t < 1).forEach((t) => add(at(s, t)));
            });
        }
    });
    if (!Number.isFinite(box.left)) return { x: 0, y: 0, width: 0, height: 0 };
    return { x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top };
}

// The closest place on the line to a position: which subpath, which segment, how far along.
export function nearestOn(model, target) {
    let best = null; const try_ = (sub, index, s, t) => { const p = at(s, t), distance = Math.hypot(p.x - target.x, p.y - target.y); if (!best || distance < best.distance) best = { sub, index, t, distance, x: p.x, y: p.y }; };
    model.forEach((sub, number) => { for (let index = 0; index < segmentCount(sub); index += 1) { const s = segment(sub, index); for (let step = 0; step <= 24; step += 1) try_(number, index, s, step / 24); } });
    if (best) for (let span = 1 / 48; span > 1e-4; span /= 2) { const { sub, index, t } = best, s = segment(model[sub], index); [t - span, t + span].forEach((next) => { if (next >= 0 && next <= 1) try_(sub, index, s, next); }); }
    return best;
}

// Add a point without changing the line. Returns its place in the subpath.
export function splitSegment(sub, index, t) {
    const a = sub.points[index], b = sub.points[(index + 1) % sub.points.length], [p0, p1, p2, p3] = segment(sub, index);
    if (straight(sub, index)) { sub.points.splice(index + 1, 0, { ...point(0, 0), ...lerp(p0, p3, t) }); return index + 1; }
    const l1 = lerp(p0, p1, t), m = lerp(p1, p2, t), r2 = lerp(p2, p3, t), l2 = lerp(l1, m, t), r1 = lerp(m, r2, t), middle = lerp(l2, r1, t);
    a.out = l1; b.in = r2; sub.points.splice(index + 1, 0, { ...middle, in: l2, out: r1 }); return index + 1;
}

// Drag the line itself: the curve passes through the pointer.
export function bendSegment(sub, index, t, delta) {
    const a = sub.points[index], b = sub.points[(index + 1) % sub.points.length]; let [p0, p1, p2, p3] = segment(sub, index);
    if (straight(sub, index)) { p1 = lerp(p0, p3, 1 / 3); p2 = lerp(p0, p3, 2 / 3); }
    t = Math.max(.08, Math.min(.92, t)); const u = 1 - t;
    const w = t <= 1 / 6 ? 0 : t <= .5 ? ((6 * t - 1) / 2) ** 3 / 2 : t <= 5 / 6 ? (1 - ((6 * u - 1) / 2) ** 3) / 2 + .5 : 1;
    const first = (1 - w) / (3 * t * u * u), second = w / (3 * t * t * u);
    a.out = { x: p1.x + delta.x * first, y: p1.y + delta.y * first }; b.in = { x: p2.x + delta.x * second, y: p2.y + delta.y * second };
}

export function isSmooth(p) {
    if (!p.in || !p.out) return false;
    const a = Math.atan2(p.y - p.in.y, p.x - p.in.x), b = Math.atan2(p.out.y - p.y, p.out.x - p.x);
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < .03;
}
export function makeCorner(sub, index) { Object.assign(sub.points[index], { in: null, out: null }); }
export function makeSmooth(sub, index) {
    const { points, closed } = sub, p = points[index], count = points.length;
    const before = points[index - 1] || (closed ? points[count - 1] : null), after = points[index + 1] || (closed ? points[0] : null);
    const a = before || p, b = after || p, length = Math.hypot(b.x - a.x, b.y - a.y) || 1, dir = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    const reach = (other) => Math.hypot(other.x - p.x, other.y - p.y) / 3;
    p.in = before ? { x: p.x - dir.x * reach(before), y: p.y - dir.y * reach(before) } : null;
    p.out = after ? { x: p.x + dir.x * reach(after), y: p.y + dir.y * reach(after) } : null;
}
export const reverse = (sub) => { sub.points.reverse().forEach((p) => { [p.in, p.out] = [p.out, p.in]; }); return sub; };

const ROUND = .5522847498;
export function rectModel(width, height, radii = [0, 0, 0, 0]) {
    const [tl, tr, br, bl] = radii.map((r) => Math.max(0, r)); const shrink = Math.min(1, ...[[tl + tr, width], [bl + br, width], [tl + bl, height], [tr + br, height]].map(([sum, side]) => (sum ? side / sum : 1)));
    const points = []; const corner = (x, y, r, from, to) => {
        r *= shrink; if (r < .01) { points.push(point(x, y)); return; }
        const pull = r * (1 - ROUND); const edge = (dir, by) => ({ x: x + dir[0] * by, y: y + dir[1] * by });
        points.push({ ...edge(from, r), in: null, out: edge(from, pull) }, { ...edge(to, r), in: edge(to, pull), out: null });
    };
    corner(0, 0, tl, [0, 1], [1, 0]); corner(width, 0, tr, [-1, 0], [0, 1]); corner(width, height, br, [0, -1], [-1, 0]); corner(0, height, bl, [1, 0], [0, -1]);
    // Corners that meet (an oval) share one point instead of two on top of each other.
    const merged = []; points.forEach((p) => { const last = merged.at(-1); if (last && near(last, p, .01)) last.out = p.out; else merged.push(p); });
    if (merged.length > 1 && near(merged[0], merged.at(-1), .01)) merged[0].in = merged.pop().in;
    return [{ closed: true, points: merged }];
}
export function ellipseModel(cx, cy, rx, ry) { return parsePath(`M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`); }
