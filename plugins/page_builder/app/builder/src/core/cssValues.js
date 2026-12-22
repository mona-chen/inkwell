// Templates, imports and the AI often store spacing the way CSS writes it ("0px 28px"). The panel
// edits structured values, so read one as the other; anything that does not translate exactly
// ("0 auto", mixed units) is left as it was rather than shown as a wrong number.
const BOX = new Set(['padding', 'margin', 'border-radius', 'border-width']);
const LENGTH = /^(-?\d*\.?\d+)(px|%|em|rem|vw|vh)?$/;

// "0 auto": a centred layer. Each side reads as its number, or "auto".
export function sidesWithAuto(value) {
    const parts = typeof value === 'string' ? value.trim().split(/\s+/) : [];
    if (!parts.includes('auto') || parts.length > 4 || parts.some((part) => part !== 'auto' && !LENGTH.test(part))) return null;
    const [top, right = top, bottom = top, left = right] = parts; const unit = parts.map((part) => LENGTH.exec(part)?.[2]).find(Boolean) || 'px';
    const read = (part) => (part === 'auto' ? 'auto' : Number(LENGTH.exec(part)[1]));
    return { top: read(top), right: read(right), bottom: read(bottom), left: read(left), unit, linked: false };
}

export function structuredValue(name, value) {
    if (typeof value !== 'string' || !(BOX.has(name) || name === 'gap')) return value;
    const parts = value.trim().split(/\s+/).map((part) => LENGTH.exec(part));
    if (!parts.length || parts.length > (name === 'gap' ? 2 : 4) || parts.some((part) => !part)) return value;
    const units = [...new Set(parts.filter((part) => Number(part[1]) !== 0).map((part) => part[2]))];
    if (units.length > 1 || (units.length && !units[0])) return value;
    const unit = units[0] || parts[0][2] || 'px'; const n = parts.map((part) => Number(part[1]));
    if (name === 'gap') { const [row, column = row] = n; return { row, column, unit, linked: row === column }; }
    const [top, right = top, bottom = top, left = right] = n;
    return { top, right, bottom, left, unit, linked: new Set([top, right, bottom, left]).size === 1 };
}
