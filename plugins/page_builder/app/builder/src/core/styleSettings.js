// A style control's value belongs in `styles`; written into `settings` it is stored and never drawn.
// Copilot did this with emphasis fonts and number colours, so accents silently fell back to the body
// font. Lift such values to the base style they were meant to be; an authored style still wins.
export function liftStyleSettings(definition, settings = {}, styles = {}) {
    const controls = definition?.controls || [];
    const content = new Set([...Object.keys((typeof definition?.defaults === 'function' ? definition.defaults() : definition?.defaults)?.settings || {}), ...controls.filter((control) => control.target !== 'styles').map((control) => control.name)]);
    const names = controls.filter((control) => control.target === 'styles' && control.name && !content.has(control.name)).map((control) => control.name);
    const lifted = names.filter((name) => settings[name] !== undefined && settings[name] !== '' && settings[name] !== null);
    if (!lifted.length) return { settings, styles, lifted };
    const nextSettings = { ...settings };
    const flat = !['desktop', 'tablet', 'mobile'].some((device) => styles[device]);
    const nested = flat ? (Object.keys(styles).length ? { desktop: styles.base || styles.hover ? styles : { base: styles } } : {}) : styles;
    const base = { ...(nested.desktop?.base || {}) };
    lifted.forEach((name) => { if (base[name] === undefined) base[name] = settings[name]; delete nextSettings[name]; });
    return { settings: nextSettings, styles: { ...nested, desktop: { ...(nested.desktop || {}), base } }, lifted };
}
