// Curated Google Fonts library for the typography control. The builder loads the selected font
// into the canvas iframe for live editing, and StyleEngine prepends an @import to the compiled
// styles so published pages (which only keep the body) render the font too.

export const GOOGLE_FONTS = [
    { value: 'Inter', label: 'Inter', weights: '400;500;600;700;800' },
    { value: 'Roboto', label: 'Roboto', weights: '300;400;500;700' },
    { value: 'Open Sans', label: 'Open Sans', weights: '300;400;500;600;700;800' },
    { value: 'Lato', label: 'Lato', weights: '300;400;700;900' },
    { value: 'Montserrat', label: 'Montserrat', weights: '300;400;500;600;700;800;900' },
    { value: 'Poppins', label: 'Poppins', weights: '300;400;500;600;700' },
    { value: 'Oswald', label: 'Oswald', weights: '300;400;500;600;700' },
    { value: 'Tiny5', label: 'Tiny5', weights: '400' },
    { value: 'Raleway', label: 'Raleway', weights: '300;400;500;600;700;800' },
    { value: 'Nunito', label: 'Nunito', weights: '300;400;600;700;800;900' },
    { value: 'Work Sans', label: 'Work Sans', weights: '300;400;500;600;700' },
    { value: 'DM Sans', label: 'DM Sans', weights: '400;500;700' },
    { value: 'Source Sans 3', label: 'Source Sans 3', weights: '300;400;600;700' },
    { value: 'Space Grotesk', label: 'Space Grotesk', weights: '300;400;500;600;700' },
    { value: 'IBM Plex Sans', label: 'IBM Plex Sans', weights: '300;400;500;600;700' },
    { value: 'Instrument Sans', label: 'Instrument Sans', weights: '400;500;600;700' },
    { value: 'Instrument Serif', label: 'Instrument Serif', weights: '400', italic: true },
    { value: 'Fraunces', label: 'Fraunces', weights: '300;400;500;600;700', italic: true },
    { value: 'Newsreader', label: 'Newsreader', weights: '300;400;500;600', italic: true },
    { value: 'DM Serif Display', label: 'DM Serif Display', weights: '400', italic: true },
    { value: 'Playfair Display', label: 'Playfair Display', weights: '400;500;600;700;800;900', italic: true },
    { value: 'Merriweather', label: 'Merriweather', weights: '300;400;700;900', italic: true },
    { value: 'Lora', label: 'Lora', weights: '400;500;600;700', italic: true },
    { value: 'Cormorant Garamond', label: 'Cormorant Garamond', weights: '300;400;500;600;700', italic: true },
    { value: 'Anton', label: 'Anton', weights: '400' },
    { value: 'Archivo', label: 'Archivo', weights: '400;500;600;700;800;900' },
    { value: 'Archivo Narrow', label: 'Archivo Narrow', weights: '400;500;600;700' },
    { value: 'Barlow Condensed', label: 'Barlow Condensed', weights: '400;500;600;700;800;900', italic: true },
    { value: 'Big Shoulders Display', label: 'Big Shoulders Display', weights: '400;600;700;800;900' },
    { value: 'Bricolage Grotesque', label: 'Bricolage Grotesque', weights: '300;400;500;600;700;800' },
    { value: 'Familjen Grotesk', label: 'Familjen Grotesk', weights: '400;500;600;700', italic: true },
    { value: 'Figtree', label: 'Figtree', weights: '300;400;500;600;700;800', italic: true },
    { value: 'Gloock', label: 'Gloock', weights: '400' },
    { value: 'Hanken Grotesk', label: 'Hanken Grotesk', weights: '300;400;500;600;700;800', italic: true },
    { value: 'Manrope', label: 'Manrope', weights: '300;400;500;600;700;800' },
    { value: 'Outfit', label: 'Outfit', weights: '300;400;500;600;700;800' },
    { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', weights: '300;400;500;600;700;800', italic: true },
    { value: 'Schibsted Grotesk', label: 'Schibsted Grotesk', weights: '400;500;600;700;800;900', italic: true },
    { value: 'Sora', label: 'Sora', weights: '300;400;500;600;700;800' },
    { value: 'Syne', label: 'Syne', weights: '400;500;600;700;800' },
    { value: 'Unbounded', label: 'Unbounded', weights: '300;400;500;600;700;800' },
    { value: 'Young Serif', label: 'Young Serif', weights: '400' },
    { value: 'JetBrains Mono', label: 'JetBrains Mono (Mono)', weights: '400;500;600;700' },
    { value: 'Fira Code', label: 'Fira Code (Mono)', weights: '300;400;500;600;700' },
    { value: 'IBM Plex Mono', label: 'IBM Plex Mono (Mono)', weights: '400;500;600;700' },
];

const BY_NAME = new Map(GOOGLE_FONTS.map((font) => [font.value, font]));

const cssString = (value) => String(value || '').replaceAll('\\', '\\\\').replaceAll('"', '\\"');

export function customFonts(document) {
    const fonts = document?.data?.settings?.customFonts;
    if (!Array.isArray(fonts)) return [];
    return fonts.filter((font) => {
        if (!font || typeof font.family !== 'string' || !font.family.trim() || typeof font.url !== 'string') return false;
        const url = font.url.trim();
        return /^(https?:\/\/|\/)/i.test(url);
    }).map((font) => ({
        family: font.family.trim(),
        url: font.url.trim(),
        weight: String(font.weight || '400'),
        style: ['normal', 'italic', 'oblique'].includes(font.style) ? font.style : 'normal',
        display: ['auto', 'block', 'swap', 'fallback', 'optional'].includes(font.display) ? font.display : 'swap',
    }));
}

export function customFontFaces(document) {
    return customFonts(document).map((font) => `@font-face{font-family:"${cssString(font.family)}";src:url("${cssString(font.url)}") format("woff2");font-style:${font.style};font-weight:${font.weight};font-display:${font.display}}`).join('');
}

// The @import url(...) fragment for a single font family (CSS2 API).
export function fontImportUrl(family) {
    const font = BY_NAME.get(family);
    const weights = font ? font.weights : '400;500;600;700';
    const name = encodeURIComponent(family).replace(/%20/g, '+');
    // Serif display faces ship their real italic: a synthesised slant is what made emphasis
    // words look cheap. The CSS2 API wants every upright pair before every italic pair.
    if (font?.italic) {
        const list = weights.split(';');
        return `https://fonts.googleapis.com/css2?family=${name}:ital,wght@${[...list.map((w) => `0,${w}`), ...list.map((w) => `1,${w}`)].join(';')}&display=swap`;
    }
    return `https://fonts.googleapis.com/css2?family=${name}:wght@${weights}&display=swap`;
}

// Collect distinct Google Font families referenced across a document's element styles.
export function usedFonts(document) {
    const families = new Set();
    const visit = (node) => {
        Object.values(node.styles || {}).forEach((device) => {
            Object.values(device || {}).forEach((state) => {
                // Part styles name their own font key (em-font-family for heading emphasis).
                Object.entries(state || {}).forEach(([key, family]) => {
                    if (!key.endsWith('font-family') || typeof family !== 'string' || !family) return;
                    const primary = family.split(',')[0].trim().replace(/['"]/g, '');
                    if (BY_NAME.has(primary)) families.add(primary);
                });
            });
        });
        (node.children || []).forEach(visit);
    };
    document.data.children.forEach(visit);
    const themeFamily = document.data.settings?.theme?.typography?.fontFamily;
    if (typeof themeFamily === 'string') {
        const primary = themeFamily.split(',')[0].trim().replace(/['"]/g, '');
        if (BY_NAME.has(primary)) families.add(primary);
    }
    return [...families];
}

export function availableFonts(document) {
    return [...new Set([...GOOGLE_FONTS.map((font) => font.value), ...customFonts(document).map((font) => font.family)])];
}
