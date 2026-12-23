import * as actions from './layerActions.js';
import { canConvert, canMerge, merge } from './vectorLayers.js';

// One list of everything the editor can do from the keyboard. The key handler, the right-click
// menu, ⌘K and the shortcut sheet all read it, so they can never disagree. Keys follow Framer
// first and Figma second; our older keys keep working where they do not clash.
//
// Key names: "mod" is ⌘ or Ctrl, then "ctrl" (a real Control key), "shift", "alt", then the key.

const isMac = () => /Mac|iP(hone|ad)/.test(globalThis.navigator?.platform || '');

export function keyOf(event) {
    let key = event.key?.toLowerCase() || '';
    const code = event.code || '';
    // Option and Shift change the character ("å", "!"), so those presses go by the physical key.
    if (event.altKey || !/^[a-z]$/.test(key)) {
        const physical = { BracketLeft: '[', BracketRight: ']', Semicolon: ';', Period: '.', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=' }[code] || code.match(/^(?:Key|Digit)(.)$/)?.[1]?.toLowerCase();
        if (physical && !(physical === '/' && key === '?')) key = physical;
    }
    if (key === '+') key = '=';
    if (key === ' ') key = 'space';
    const mac = isMac();
    const mod = event.metaKey || (event.ctrlKey && !(mac && (event.altKey || key === 'c')));
    const ctrl = mac && event.ctrlKey && (event.altKey || key === 'c') && !event.metaKey;
    return `${mod ? 'mod+' : ''}${ctrl ? 'ctrl+' : ''}${event.shiftKey && key !== '?' ? 'shift+' : ''}${event.altKey ? 'alt+' : ''}${key}`;
}

const GLYPHS = { mod: '⌘', ctrl: '⌃', shift: '⇧', alt: '⌥', enter: '↩', backspace: '⌫', delete: '⌦', escape: 'Esc', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', space: 'Space', tab: 'Tab', '-': '−', '=': '+' };
export function displayKey(key) {
    const parts = key.split('+').map((part) => part || '+');
    if (!isMac()) return parts.map((part) => ({ mod: 'Ctrl', ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', enter: 'Enter', backspace: 'Backspace', delete: 'Del' }[part] || GLYPHS[part] || part.toUpperCase())).join('+');
    const order = ['ctrl', 'alt', 'shift', 'mod'];
    const mods = order.filter((name) => parts.includes(name)); const last = parts.at(-1);
    return `${mods.map((name) => GLYPHS[name]).join('')}${GLYPHS[last] || last.toUpperCase()}`;
}

export const GROUPS = ['Insert', 'Edit', 'Select', 'Arrange', 'View', 'File'];

export function createCommands(builder) {
    const { runtime } = builder; const { selection } = runtime;
    const has = () => Boolean(selection.selectedId);
    const node = () => runtime.document.get(selection.selectedId);
    // The studio and viewport mount after the runtime, so they are looked up when a command runs.
    const view = () => builder.viewport; const desk = () => builder.studio; const inspector = () => runtime.settingsPanel;
    const command = (id, group, label, keys, run, extra = {}) => ({ id, group, label, keys: [].concat(keys || []), run, when: () => true, ...extra });
    const agentTab = () => globalThis.document?.querySelector('.tab-item[data-tab="copilot"]');
    const component = () => has() && runtime.componentOf(selection.selectedId);
    return [
        command('insert', 'Insert', 'Insert menu', 'i', () => builder.openPanelScreen('elements', { preserveSelection: true })),
        command('frame-tool', 'Insert', 'Frame', 'f', () => desk().insert('frame')),
        command('stack-tool', 'Insert', 'Stack', 's', () => desk().draw('stack')),
        command('text-tool', 'Insert', 'Text', 't', () => desk().insertText()),
        command('rectangle-tool', 'Insert', 'Rectangle', 'r', () => desk().draw('rectangle')),
        command('rounded-tool', 'Insert', 'Rounded rectangle', 'u', () => desk().draw('rounded')),
        command('oval-tool', 'Insert', 'Oval', 'o', () => desk().draw('oval')),
        command('pen-tool', 'Insert', 'Pen', 'p', () => builder.vector.pen()),
        command('image-tool', 'Insert', 'Image', 'shift+i', () => desk().insert('image')),
        command('video-tool', 'Insert', 'Video', 'shift+v', () => desk().insert('video')),
        command('rows-tool', 'Insert', 'Rows', 'shift+r', () => desk().draw('rows')),
        command('columns-tool', 'Insert', 'Columns', 'shift+c', () => desk().draw('columns')),
        command('grid-tool', 'Insert', 'Grid', 'shift+g', () => desk().draw('grid')),
        command('masonry-tool', 'Insert', 'Masonry', 'shift+m', () => desk().draw('masonry')),
        command('upload-image', 'Insert', 'Upload image', 'mod+alt+i', () => desk().uploadImage()),
        command('select-tool', 'Insert', 'Select tool', 'v', () => desk().setTool('select')),
        command('hand-tool', 'Insert', 'Hand tool', 'h', () => desk().setTool('hand')),
        command('comment-tool', 'Insert', 'Comment', 'c', () => desk().setTool('comment')),

        command('undo', 'Edit', 'Undo', 'mod+z', () => runtime.history.undo()),
        command('redo', 'Edit', 'Redo', ['mod+shift+z', 'mod+y'], () => runtime.history.redo()),
        command('cut', 'Edit', 'Cut', 'mod+x', () => actions.cut(runtime), { when: has, menu: 1 }),
        command('copy', 'Edit', 'Copy', 'mod+c', () => runtime.copy(selection.selectedId), { when: has, menu: 1 }),
        command('paste', 'Edit', 'Paste', 'mod+v', () => runtime.paste(selection.selectedId), { when: () => Boolean(runtime.clipboard), menu: 1 }),
        command('paste-in-place', 'Edit', 'Paste in place', 'mod+shift+v', () => runtime.pasteInPlace(), { when: () => Boolean(runtime.clipboard) }),
        command('duplicate', 'Edit', 'Duplicate', 'mod+d', () => actions.duplicateSelection(runtime), { when: has, menu: 1 }),
        command('delete', 'Edit', 'Delete', ['backspace', 'delete'], () => runtime.removeMany(selection.selectedIds), { when: has, menu: 9, danger: true }),
        command('copy-styles', 'Edit', 'Copy style', 'mod+alt+c', () => runtime.copyStyles(selection.selectedId), { when: has, menu: 2 }),
        command('copy-fill', 'Edit', 'Copy fill', 'mod+shift+c', () => runtime.copyFill(selection.selectedId), { when: has, menu: 2 }),
        command('paste-styles', 'Edit', 'Paste style', 'mod+alt+v', () => runtime.pasteStyles(selection.selectedId), { when: () => has() && Boolean(runtime.styleClipboard), menu: 2 }),
        command('reset-styles', 'Edit', 'Reset style', null, () => runtime.resetStyles(selection.selectedId), { when: has, menu: 2 }),
        command('rename', 'Edit', 'Rename', ['mod+r', 'f2'], () => desk().rename(), { when: has, menu: 3 }),
        command('auto-rename', 'Edit', 'Rename automatically', 'alt+r', () => actions.autoRename(runtime), { when: () => Boolean(node()?.settings.label) }),
        command('sample-colour', 'Edit', 'Sample colour', isMac() ? 'ctrl+c' : null, () => desk().sampleColour(), { when: () => has() && Boolean(globalThis.EyeDropper) }),
        command('find-text', 'Edit', 'Find and replace text', 'mod+f', () => builder.textFinder.show()),
        command('lock', 'Edit', () => (node()?.settings.locked ? 'Unlock' : 'Lock'), ['mod+l', 'mod+shift+l'], () => actions.toggleSetting(runtime, 'locked', 'Lock layer', 'Unlock layer'), { when: has, menu: 3, name: 'Lock or unlock' }),
        command('hide', 'Edit', () => (node()?.settings.hidden ? 'Show' : 'Hide'), ['mod+;', 'mod+shift+h'], () => actions.toggleSetting(runtime, 'hidden', 'Hide layer', 'Show layer'), { when: has, menu: 3, name: 'Hide or show' }),
        command('link', 'Edit', 'Edit link', 'l', () => inspector().revealControl('link') || inspector().revealControl('url'), { when: has }),

        command('select-all', 'Select', 'Select all', ['mod+a', 'mod+shift+a'], () => actions.selectSiblings(runtime)),
        command('select-parent', 'Select', 'Select parent', ['escape', 'shift+enter'], () => actions.selectParent(runtime), { when: has, menu: 4 }),
        command('select-child', 'Select', 'Select layers inside, or edit text', 'enter', () => (node()?.type === 'vector' ? builder.vector.edit(selection.selectedId) : actions.selectChild(runtime)), { when: has }),
        command('select-top', 'Select', 'Select section', 'mod+escape', () => actions.selectTopParent(runtime), { when: has }),
        command('deselect', 'Select', 'Deselect', null, () => selection.clear(), { when: has }),
        command('next-sibling', 'Select', 'Next layer', 'tab', () => actions.selectSibling(runtime, 1), { when: has }),
        command('previous-sibling', 'Select', 'Previous layer', 'shift+tab', () => actions.selectSibling(runtime, -1), { when: has }),

        command('wrap-frame', 'Arrange', 'Add frame', ['mod+enter', 'mod+alt+g'], () => actions.wrap(runtime, 'frame'), { when: () => has() && actions.canWrap(runtime), menu: 5 }),
        command('wrap-stack', 'Arrange', 'Add stack', 'mod+alt+enter', () => actions.wrap(runtime, 'stack'), { when: () => has() && actions.canWrap(runtime), menu: 5 }),
        command('unwrap', 'Arrange', 'Remove wrapper', ['mod+backspace', 'mod+shift+g'], () => actions.unwrap(runtime), { when: () => has() && actions.canUnwrap(runtime), menu: 5 }),
        command('group', 'Arrange', 'Group', 'mod+g', () => runtime.groupSelection(), { when: () => runtime.canGroupSelection(), menu: 5, hideDisabled: true }),
        command('auto-layout', 'Arrange', 'Add stack layout', 'shift+a', () => actions.autoLayout(runtime, true), { when: has }),
        command('remove-auto-layout', 'Arrange', 'Remove stack layout', 'shift+alt+a', () => actions.autoLayout(runtime, false), { when: has }),
        command('fit-content', 'Arrange', 'Resize to fit content', 'ctrl+alt+r', () => actions.fitContent(runtime), { when: has }),
        command('edit-shape', 'Arrange', () => (node()?.type === 'vector' ? 'Edit points' : 'Edit as shape'), null, () => builder.vector.edit(selection.selectedId), { when: () => selection.selectedIds.size === 1 && (node()?.type === 'vector' || canConvert(runtime, node())), menu: 6, name: 'Edit shape', hideDisabled: true }),
        ...[['unite', 'Unite', 'u'], ['subtract', 'Subtract', 's'], ['intersect', 'Intersect', 'i'], ['exclude', 'Exclude', 'e']]
            .map(([operation, label, key]) => command(operation, 'Arrange', label, `shift+alt+${key}`, () => merge(runtime, operation), { when: () => canMerge(runtime), menu: 6, hideDisabled: true })),
        command('front', 'Arrange', 'Bring to front', ']', () => actions.reorder(runtime, 'front'), { when: has, menu: 6 }),
        command('back', 'Arrange', 'Send to back', '[', () => actions.reorder(runtime, 'back'), { when: has, menu: 6 }),
        command('forward', 'Arrange', 'Bring forward', ['mod+alt+arrowup', 'mod+]'], () => actions.reorder(runtime, 'forward'), { when: has }),
        command('backward', 'Arrange', 'Send backward', ['mod+alt+arrowdown', 'mod+['], () => actions.reorder(runtime, 'backward'), { when: has }),
        ...[['left', 'a', 'left'], ['center', 'h', 'centre'], ['right', 'd', 'right'], ['top', 'w', 'top'], ['middle', 'v', 'middle'], ['bottom', 's', 'bottom']]
            .map(([edge, key, label]) => command(`align-${edge}`, 'Arrange', `Align ${label}`, `alt+${key}`, () => actions.align(runtime, edge), { when: has })),
        command('distribute-horizontal', 'Arrange', 'Distribute horizontally', ['ctrl+alt+h', 'shift+alt+h'], () => actions.distribute(runtime, 'horizontal'), { when: () => selection.selectedIds.size > 2 }),
        command('distribute-vertical', 'Arrange', 'Distribute vertically', ['ctrl+alt+v', 'shift+alt+v'], () => actions.distribute(runtime, 'vertical'), { when: () => selection.selectedIds.size > 2 }),
        command('create-component', 'Arrange', 'Create component', 'mod+alt+k', () => runtime.createComponent(selection.selectedId), { when: () => has() && !component(), menu: 7, hideDisabled: true }),
        command('push-component', 'Arrange', 'Update all copies', null, () => runtime.pushComponent(), { when: component, menu: 7, hideDisabled: true }),
        command('reset-component', 'Arrange', 'Reset to component', null, () => runtime.resetComponent(), { when: component, menu: 7, hideDisabled: true }),
        command('detach-component', 'Arrange', 'Detach from component', null, () => runtime.detachComponent(), { when: component, menu: 7, hideDisabled: true }),

        command('zoom-in', 'View', 'Zoom in', ['mod+=', '=', 'mod+shift+=', 'shift+='], () => view().setScale(view().scale * 1.2)),
        command('zoom-out', 'View', 'Zoom out', ['mod+-', '-'], () => view().setScale(view().scale / 1.2)),
        command('zoom-100', 'View', 'Zoom to 100%', ['mod+0', 'shift+0'], () => view().setScale(1)),
        command('zoom-fit', 'View', 'Zoom to fit', ['shift+1', 'mod+1'], () => view().fitScale()),
        command('zoom-selection', 'View', 'Zoom to selection', ['shift+2', 'mod+2'], () => view().focusSelection()),
        command('toggle-interface', 'View', 'Show or hide the panels', ['mod+.', 'mod+\\'], () => { document.body.classList.toggle('ink-ui-hidden'); window.dispatchEvent(new Event('resize')); }),
        command('agent', 'View', 'Show agent', 'a', () => agentTab().click(), { when: () => Boolean(agentTab()) }),
        command('new-chat', 'View', 'New agent chat', 'mod+j', () => { agentTab().click(); document.querySelector('[data-action~="builder-copilot#newChat"]')?.click(); }, { when: () => Boolean(agentTab()) }),
        command('show-layers', 'View', 'Show layers', 'alt+1', () => desk().openExplorer('layers')),
        command('show-insert', 'View', 'Show insert', 'alt+2', () => desk().openExplorer('insert')),
        command('show-page', 'View', 'Show page settings', 'alt+3', () => desk().openExplorer('page')),
        command('collapse-layers', 'View', 'Collapse layers', 'alt+l', () => desk().collapseLayers()),
        command('find', 'View', 'Quick actions', ['mod+k', 'mod+/'], () => builder.finder.toggle(), { anywhere: true, hideInFinder: true }),
        command('shortcuts', 'View', 'Keyboard shortcuts', '?', () => builder.toggleHotkeys(), { anywhere: true }),

        command('preview', 'File', 'Preview', 'mod+p', () => window.toggleDesignMode?.(), { anywhere: true }),
        command('open-site', 'File', 'Open live page', 'mod+shift+o', () => document.getElementById('visitPageButton')?.click(), { when: () => document.getElementById('visitPageButton')?.hidden === false, anywhere: true }),
        command('publish', 'File', 'Publish', 'mod+shift+p', () => document.getElementById('btn-save')?.click()),
        command('save', 'File', 'Save draft', 'mod+s', () => desk().saveDraft(), { anywhere: true }),
        command('history', 'View', 'Undo history', null, () => builder.openPanelScreen('history', { preserveSelection: true })),
    ];
}

// Windows and Linux have one Control key, so there ⌃⌥ is Ctrl+Alt.
export function matchCommand(commands, key) {
    return commands.find((item) => item.keys.includes(key)) || (!isMac() && key.startsWith('mod+alt+') ? commands.find((item) => item.keys.includes(key.replace('mod+', 'ctrl+'))) : undefined);
}
export const labelOf = (command) => (typeof command.label === 'function' ? command.label() : command.label);
