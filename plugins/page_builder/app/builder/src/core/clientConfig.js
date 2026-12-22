// Host-provided builder capabilities. The layout writes window.inkBuilderClientConfig; a site
// may hide blocks it does not use (for example blog blocks on Convert-linked Ruut Pages sites).
// Missing or malformed values hide nothing, and hidden blocks stay registered so existing pages
// that contain them still render and edit normally.

const clientConfig = () => {
    if (typeof window === 'undefined' || !window) return null;
    const config = window.inkBuilderClientConfig;
    return config && typeof config === 'object' && !Array.isArray(config) ? config : null;
};

const hiddenNames = (key) => {
    const value = clientConfig()?.[key];
    if (!Array.isArray(value)) return new Set();
    return new Set(value
        .filter((name) => typeof name === 'string')
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean));
};

export function hiddenArchetypeNames() { return hiddenNames('hiddenArchetypes'); }
export function hiddenElementTypes() { return hiddenNames('hiddenElements'); }

export function isArchetypeHidden(name) {
    const key = String(name ?? '').trim().toLowerCase();
    return key.length > 0 && hiddenArchetypeNames().has(key);
}

export function isElementHidden(type) {
    const key = String(type ?? '').trim().toLowerCase();
    return key.length > 0 && hiddenElementTypes().has(key);
}

// Whether this site may save page-level custom CSS/JS. The server refuses it on sites without the
// custom_code capability, so the builder (and its AI) must style with layer styles instead.
// Hosts that say nothing keep the old behaviour (allowed).
export function customCodeAllowed() {
    return clientConfig()?.customCode !== false;
}
