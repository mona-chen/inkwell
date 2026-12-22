// Choices are often written the way CSS spells them. People read words, so "flex-start" shows as
// "Start" and "is-narrow" as "Narrow". The stored value never changes.
const WORDS = {
    'flex-start': 'Start', 'flex-end': 'End', nowrap: 'No wrap', 'wrap-reverse': 'Wrap reverse', 'inline-flex': 'Inline flex', 'row-reverse': 'Row reverse', 'column-reverse': 'Column reverse',
    '50% 50%': 'Center', url: 'URL', tel: 'Phone', 'datetime-local': 'Date and time', get: 'GET', post: 'POST',
};
// HTML tags are names, not words.
const TAGS = new Set('a article aside blockquote code div em footer h1 h2 h3 h4 h5 h6 header li main mark nav ol p pre section small span strong sub sup time ul px rem em vh vw deg fr s ms'.split(' '));

export function optionLabel(option) {
    if (option && typeof option === 'object') return option.label;
    const text = String(option); if (WORDS[text]) return WORDS[text]; if (TAGS.has(text) || !/^[a-z][a-z0-9-]*$/.test(text)) return text.replace(/^([a-z]+)-([a-z])/, '$1 $2');
    const words = text.replace(/^is-/, '').replace(/-/g, ' '); return words[0].toUpperCase() + words.slice(1);
}
