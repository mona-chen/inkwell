import { createCommands, displayKey, GROUPS, keyOf, labelOf, matchCommand } from './editorCommands.js';
import { convertForms, formProblems } from './convertForms.js';
import EditorRuntime from './EditorRuntime.js';
import CustomCodeManager from '../includes/CustomCodeManager.js';
import ViewportManager from './ViewportManager.js';
import StudioManager from './StudioManager.js';
import CollaborationManager from './CollaborationManager.js';
import NavigatorManager from './NavigatorManager.js';
import FinderManager from './FinderManager.js';
import TextFinder from './TextFinder.js';
import VectorEditor from './VectorEditor.js';
import { createCopilotTools } from './CopilotTools.js';
import { liftStyleSettings } from './styleSettings.js';
import { designSystemPatch, extractInstalledDesignCss, tokensFromPageSettings } from './designTokens.js';
import { archetype, buildSection, sectionClass } from './sectionArchetypes.js';
import { isArchetypeHidden } from './clientConfig.js';
import { materializeSpec, specNodeCount } from './elementSpec.js';
import { installLucideIcons } from './editorIcons.js';
import inkCanvasCss from '../styles/canvas.scss?asString';
import inkCanvasEditorCss from '../styles/canvas-editor.scss?asString';
import inkMagicCss from '../styles/canvas-magic.scss?asString';
import { siteComponentsFromHost, syncWithSite } from './components.js';

const CANVAS_BASE_CSS = `
:root{--ink-color-primary:#6750ff;--ink-color-secondary:#64748b;--ink-color-text:#1f2328;--ink-color-accent:#8b5cf6;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink-color-text);background:#fff}
*{box-sizing:border-box}html,body{margin:0;min-height:100%}body{min-height:100vh}.ink-canvas-root{min-height:100vh}
img,svg,video,canvas{display:block;max-width:100%}button,input,select,textarea{font:inherit}a{color:inherit}
.ink-element{position:relative;min-width:0}.ink-editor-overlay,.ink-editor-empty,.ink-editor-root-empty,.ink-editor-context-menu,.ink-editor-drop-line{display:none}
`;

const EDITOR_CANVAS_CSS = `
body.ink-builder-design .ink-editor-overlay{position:absolute;inset:0;z-index:9990;pointer-events:none;display:block}
body.ink-builder-design .ink-canvas-root:has(> .ink-element){padding-top:28px}
body.ink-builder-design .ink-element:hover>.ink-editor-overlay{box-shadow:0 0 0 1px #a4afb7}
body.ink-builder-design .ink-element[data-ink-kind="column"]:hover>.ink-editor-overlay{box-shadow:none}
body.ink-builder-design .ink-element[data-ink-kind="column"]:hover>.ink-editor-overlay::after{content:"";position:absolute;inset:1px;outline:1px dashed #6d7882}
body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay{box-shadow:0 0 0 2px var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-element[data-ink-kind="column"].ink-is-selected>.ink-editor-overlay::after{display:none}
body.ink-builder-design .ink-editor-toolbar{position:absolute;top:0;right:0;display:flex;height:24px;overflow:hidden;background:#17191c;color:#fff;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.12);opacity:0;transition:opacity .12s}
body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay>.ink-editor-toolbar{opacity:1;pointer-events:auto}
body.ink-builder-design .ink-element[data-ink-kind="widget"].ink-is-selected>.ink-editor-overlay>.ink-editor-toolbar{background:var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-element[data-ink-kind="widget"]>.ink-editor-overlay>.ink-editor-toolbar{border-radius:0 0 0 3px}
body.ink-builder-design .ink-element[data-ink-kind="section"]>.ink-editor-overlay>.ink-editor-toolbar{top:auto;right:auto;bottom:0;left:0;flex-direction:row-reverse;border-radius:0 5px 0 0;background:var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-element[data-ink-kind="column"]>.ink-editor-overlay>.ink-editor-toolbar{top:auto;right:auto;bottom:0;left:0;flex-direction:row-reverse;border-radius:0 3px 0 0;background:#2a2d31}
body.ink-builder-design .ink-element[data-ink-kind="container"]>.ink-editor-overlay{box-shadow:0 0 0 1px #0099ff}
body.ink-builder-design .ink-element.ink-is-selected[data-ink-kind="container"]>.ink-editor-overlay{box-shadow:0 0 0 2px #0099ff}
body.ink-builder-design .ink-element[data-ink-kind="container"]>.ink-editor-overlay>.ink-editor-toolbar{top:-24px;right:auto;left:50%;height:24px;transform:translateX(-50%);flex-direction:row;border-radius:0;background:#0099ff;color:#17191c;clip-path:polygon(10px 0,calc(100% - 10px) 0,100% 100%,0 100%);padding-inline:8px}
body.ink-builder-design .ink-element.ink-is-selected[data-ink-kind="section"]>.ink-editor-overlay>.ink-editor-toolbar,
body.ink-builder-design .ink-element.ink-is-selected[data-ink-kind="column"]>.ink-editor-overlay>.ink-editor-toolbar,
body.ink-builder-design .ink-element.ink-is-selected[data-ink-kind="container"]>.ink-editor-overlay>.ink-editor-toolbar{background:#0099ff}
body.ink-builder-design .ink-editor-toolbar button{display:flex;width:28px;height:24px;align-items:center;justify-content:center;padding:0;border:0;background:transparent;color:inherit;cursor:pointer;pointer-events:auto}
body.ink-builder-design .ink-editor-toolbar button:hover{background:rgba(0,0,0,.18)}body.ink-builder-design .ink-editor-toolbar .material-symbols-rounded{font-size:15px}
body.ink-builder-design .ink-editor-toolbar .ink-canvas-action-icon{display:block;width:15px;height:15px;stroke:currentColor}
/* Imported/native nodes keep their authored DOM pristine. Their editor chrome is portalled to
   the iframe body, so selection and actions behave like ordinary elements without becoming
   extra children that break captured :first-child/direct-child selectors. */
body.ink-builder-design .ink-imported-floating-chrome{position:fixed;z-index:9992;display:block;border:2px solid var(--ink-editor-accent,#0099ff);pointer-events:none}
body.ink-builder-design .ink-imported-floating-chrome.is-container{border-color:#0099ff}
body.ink-builder-design .ink-imported-floating-chrome>.ink-editor-toolbar{top:-24px;right:0;opacity:1;pointer-events:auto;background:var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-imported-floating-chrome.is-container>.ink-editor-toolbar{left:50%;right:auto;padding-inline:8px;transform:translateX(-50%);background:#0099ff;color:#17191c;clip-path:polygon(10px 0,calc(100% - 10px) 0,100% 100%,0 100%)}

/* The AI at work: what it just built settles in, and what it touched glows once */
body.ink-builder-design .ink-ai-enter{animation:ink-ai-enter .55s cubic-bezier(.2,.7,.2,1) both}
body.ink-builder-design .ink-ai-touched{outline:2px solid rgba(124,92,255,.85);outline-offset:-2px;animation:ink-ai-glow 1.6s ease-out forwards}
@keyframes ink-ai-enter{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes ink-ai-glow{0%{outline-color:rgba(124,92,255,.95);box-shadow:0 0 0 6px rgba(124,92,255,.16)}70%{outline-color:rgba(124,92,255,.6);box-shadow:0 0 0 0 rgba(124,92,255,0)}100%{outline-color:rgba(124,92,255,0)}}
@media (prefers-reduced-motion:reduce){body.ink-builder-design .ink-ai-enter{animation:none}body.ink-builder-design .ink-ai-touched{animation-duration:.01s}}

/* Empty frame — a quiet tinted slot with one clear way to fill it, not a dashed drop zone */
body.ink-builder-design .ink-editor-empty,body.ink-builder-design .ink-editor-root-empty{position:relative;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;box-sizing:border-box;border:1px solid rgba(124,92,255,.18);background:rgba(124,92,255,.035);color:#8a8f98;font-family:Inter,system-ui,sans-serif;transition:background .15s,border-color .15s}
body.ink-builder-design .ink-editor-empty:hover,body.ink-builder-design .ink-editor-root-empty:hover{border-color:rgba(124,92,255,.45);background:rgba(124,92,255,.06)}
body.ink-builder-design .ink-editor-root-empty{width:100%;max-width:1160px;min-height:220px;margin:32px auto;padding:40px 16px;border-radius:12px}
body.ink-builder-design .ink-editor-empty{width:100%;min-height:72px;padding:14px 12px;border-radius:8px}
body.ink-builder-design .ink-empty-actions{display:flex;gap:6px;align-items:center;justify-content:center}
body.ink-builder-design .ink-empty-action{display:inline-flex;height:28px;gap:4px;align-items:center;justify-content:center;padding:0 10px 0 8px;border:1px solid rgba(17,24,39,.1);border-radius:999px;background:#fff;color:#374151;font:500 12px/1 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 1px 2px rgba(17,24,39,.06);transition:border-color .15s,color .15s,box-shadow .15s}
body.ink-builder-design .ink-empty-action.is-primary{border-color:transparent;background:#7c5cff;color:#fff;box-shadow:0 1px 2px rgba(124,92,255,.3)}
body.ink-builder-design .ink-empty-action:hover{border-color:rgba(124,92,255,.5);color:#5b3fe0;box-shadow:0 2px 6px rgba(17,24,39,.08)}
body.ink-builder-design .ink-empty-action.is-primary:hover{background:#6a48f5;color:#fff}
body.ink-builder-design .ink-empty-action .material-symbols-rounded{font-size:16px}
body.ink-builder-design .ink-empty-caption{font-size:11px;line-height:1.4;color:#9aa0a8}
body.ink-builder-design .ink-editor-empty .ink-empty-caption{display:none}

/* Structure preset gallery — a wide visual state, not an overlapping popover */
body.ink-builder-design .ink-empty-presets{display:flex;width:100%;max-width:650px;flex-direction:column;gap:14px}
body.ink-builder-design .ink-empty-presets[hidden]{display:none}
body.ink-builder-design .ink-empty-presets-header{display:flex;gap:8px;align-items:center}
body.ink-builder-design .ink-empty-back{display:flex;width:26px;height:26px;align-items:center;justify-content:center;padding:0;border:0;border-radius:50%;background:transparent;color:#a4afb7;cursor:pointer}
body.ink-builder-design .ink-empty-back:hover{background:rgba(0,0,0,.06);color:#495157}
body.ink-builder-design .ink-empty-back .material-symbols-rounded{font-size:18px}
body.ink-builder-design .ink-empty-presets-title{font-size:13px;font-weight:500;color:#495157}
body.ink-builder-design .ink-empty-preset-list{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:center}
body.ink-builder-design .ink-empty-preset{display:flex;flex-direction:column;gap:6px;align-items:center;padding:8px 6px;border:0;background:transparent;color:#495157;font:11px/16px Inter,ui-sans-serif,system-ui,sans-serif;cursor:pointer}
body.ink-builder-design .ink-empty-preset:hover{color:var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-empty-preset-bars{display:flex;width:88px;height:40px;gap:3px;align-items:stretch}
body.ink-builder-design .ink-empty-preset-bars i{display:block;border:1px solid #a4afb7;border-radius:2px;background:#fff;transition:background .15s,border-color .15s}
body.ink-builder-design .ink-empty-preset:hover .ink-empty-preset-bars i{border-color:var(--ink-editor-accent,#0099ff);background:color-mix(in srgb,var(--ink-editor-accent,#0099ff) 12%,#fff)}

/* Column resize handles + percentage feedback */
body.ink-builder-design .ink-el-column-resize{position:absolute;z-index:2;top:0;bottom:0;width:9px;cursor:col-resize;pointer-events:auto}
body.ink-builder-design .ink-el-column-resize.is-e{right:-5px}
body.ink-builder-design .ink-el-column-resize.is-w{left:-5px}
body.ink-builder-design .ink-el-column-resize::after{content:"";position:absolute;top:0;bottom:0;left:50%;width:2px;background:transparent;transition:background .15s}
body.ink-builder-design .ink-element:hover>.ink-editor-overlay .ink-el-column-resize::after,body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay .ink-el-column-resize::after{background:rgba(255,255,255,.7)}
body.ink-builder-design .ink-el-column-percent{position:fixed;z-index:9999;padding:4px 8px;border-radius:5px;background:#2c2c2c;color:#fff;font:11px/16px Inter,ui-sans-serif,system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .12s;transform:translate(-50%,-100%)}

/* Drag & drop indicators */
body.ink-builder-design .ink-element[data-ink-drop-position="inside"]{box-shadow:0 0 0 2px var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-imported-element[data-ink-drop-position="inside"]{outline:2px solid var(--ink-editor-accent,#0099ff);outline-offset:-2px}
body.ink-builder-design .ink-element[data-ink-drop-position="inside"].ink-el-columns>*,body.ink-builder-design .ink-el-columns[data-ink-drop-position="inside"]{box-shadow:none}
body.ink-builder-design [data-ink-drop-position="before"]{box-shadow:inset 0 4px 0 0 var(--ink-editor-accent,#0099ff)}
body.ink-builder-design [data-ink-drop-position="before"][data-ink-drop-axis="row"]{box-shadow:inset 4px 0 0 0 var(--ink-editor-accent,#0099ff)}
body.ink-builder-design [data-ink-drop-position="after"]{box-shadow:inset 0 -4px 0 0 var(--ink-editor-accent,#0099ff)}
body.ink-builder-design [data-ink-drop-position="after"][data-ink-drop-axis="row"]{box-shadow:inset -4px 0 0 0 var(--ink-editor-accent,#0099ff)}
body.ink-builder-design .ink-editor-drop-line{position:absolute;z-index:9995;display:block;background:var(--ink-editor-accent,#0099ff);pointer-events:none;border-radius:2px}
body.ink-builder-design .ink-editor-drop-line.is-before{top:0;left:0;right:0;height:4px}
body.ink-builder-design .ink-editor-drop-line.is-after{bottom:0;left:0;right:0;height:4px}

body.ink-builder-design .ink-editor-context-menu{position:fixed;z-index:10000;display:flex;width:180px;flex-direction:column;padding:5px 0;border:1px solid #d5dadf;border-radius:5px;background:#fff;box-shadow:0 2px 15px rgba(0,0,0,.2);font:11px/16px Inter,ui-sans-serif,system-ui,sans-serif;color:#495157}
body.ink-builder-design .ink-editor-context-menu button{display:flex;gap:10px;align-items:center;padding:8px 14px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}
body.ink-builder-design .ink-editor-context-menu button:hover{background:#f1f3f5;color:var(--ink-editor-accent,#0099ff)}body.ink-builder-design .ink-editor-context-menu button:disabled{opacity:.4;cursor:not-allowed}body.ink-builder-design .ink-editor-context-menu span.material-symbols-rounded{font-size:16px}
body.ink-builder-design .ink-editor-inline-toolbar{position:absolute;z-index:9996;display:flex;top:calc(100% + 2px);left:0;padding:2px;border-radius:3px;background:#26292c;color:#fff;pointer-events:auto;box-shadow:0 2px 10px rgba(0,0,0,.2)}
body.ink-builder-design .ink-editor-inline-toolbar button{display:flex;width:26px;height:26px;align-items:center;justify-content:center;border:0;border-radius:3px;background:transparent;color:#fff;font-size:12px;cursor:pointer}
body.ink-builder-design .ink-editor-inline-toolbar button:hover{background:rgba(255,255,255,.15)}

body.ink-builder-design .ink-element[data-ink-hidden].ink-is-selected>.ink-editor-overlay::after{display:none}

/* Rotate handle — a drag knob above the selection, Framer-style. Revealed only when the
   element is selected and never in Preview. The stem connects the knob to the selection. */
body.ink-builder-design .ink-rotate-handle{position:absolute;left:50%;top:-32px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ink-editor-accent,#0099ff);border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.25);pointer-events:none;opacity:0;cursor:-webkit-grab;cursor:grab;transition:opacity .12s}
body.ink-builder-design .ink-rotate-handle::before{content:"";position:absolute;left:50%;bottom:-8px;width:1px;height:8px;background:var(--ink-editor-accent,#0099ff);transform:translateX(-50%)}
body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay>.ink-rotate-handle{opacity:1;pointer-events:auto}
body.ink-builder-design .ink-element[data-ink-kind="column"]>.ink-editor-overlay>.ink-rotate-handle{display:none}
body.ink-builder-design .ink-rotate-tooltip{position:fixed;z-index:10000;transform:translate(-50%,calc(-100% - 8px));padding:2px 5px;border-radius:3px;background:#17191c;color:#fff;font:10px/14px Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:.01em;pointer-events:none;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.22)}
/* Resize handles — corner squares and edge bars, shown on selection */
body.ink-builder-design .ink-resize-handle{position:absolute;pointer-events:none;opacity:0;transition:opacity .12s}
body.ink-builder-design .ink-resize-handle.is-corner{width:7px;height:7px;background:#fff;border:1.5px solid var(--ink-editor-accent,#0099ff);z-index:9991}
body.ink-builder-design .ink-resize-handle.is-edge{background:var(--ink-editor-accent,#0099ff);z-index:9991}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="n"],body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="s"]{left:20%;right:20%;height:4px;border-radius:2px}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="e"],body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="w"]{top:20%;bottom:20%;width:4px;border-radius:2px}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="n"]{top:-2px}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="s"]{bottom:-2px}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="e"]{right:-2px}
body.ink-builder-design .ink-resize-handle.is-edge[data-ink-resize-handle="w"]{left:-2px}
body.ink-builder-design .ink-resize-handle.is-corner[data-ink-resize-handle="nw"]{top:-4px;left:-4px}
body.ink-builder-design .ink-resize-handle.is-corner[data-ink-resize-handle="ne"]{top:-4px;right:-4px}
body.ink-builder-design .ink-resize-handle.is-corner[data-ink-resize-handle="se"]{bottom:-4px;right:-4px}
body.ink-builder-design .ink-resize-handle.is-corner[data-ink-resize-handle="sw"]{bottom:-4px;left:-4px}
body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay>.ink-resize-handle{opacity:1;pointer-events:auto}
body.ink-builder-design .ink-element[data-ink-kind="column"]>.ink-editor-overlay>.ink-resize-handle{display:none}
/* Radius handle — drag knob inset from the top-right corner, Framer-style.
   Offset inward to avoid colliding with the NE resize handle. */
body.ink-builder-design .ink-radius-handle{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--ink-editor-accent,#0099ff);border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.2);pointer-events:none;opacity:0;cursor:crosshair;z-index:9991;transition:opacity .12s}
body.ink-builder-design .ink-element.ink-is-selected>.ink-editor-overlay>.ink-radius-handle{opacity:1;pointer-events:auto}
body.ink-builder-design .ink-element[data-ink-kind="column"]>.ink-editor-overlay>.ink-radius-handle{display:none}
body.ink-builder-design.ink-is-resizing,body.ink-builder-design.ink-is-resizing *{cursor:inherit!important;user-select:none!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-corner[data-ink-resize-handle="nw"]{cursor:nwse-resize!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-corner[data-ink-resize-handle="ne"]{cursor:nesw-resize!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-corner[data-ink-resize-handle="se"]{cursor:nwse-resize!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-corner[data-ink-resize-handle="sw"]{cursor:nesw-resize!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-edge[data-ink-resize-handle="n"],body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-edge[data-ink-resize-handle="s"]{cursor:ns-resize!important}
body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-edge[data-ink-resize-handle="e"],body.ink-builder-design.ink-is-resizing .ink-resize-handle.is-edge[data-ink-resize-handle="w"]{cursor:ew-resize!important}
body.ink-builder-design.ink-is-resizing .ink-radius-handle{cursor:crosshair!important}
body.ink-builder-design .ink-resize-tooltip{position:fixed;z-index:10000;transform:translate(-50%,calc(-100% - 8px));padding:2px 5px;border-radius:3px;background:#17191c;color:#fff;font:10px/14px Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:.01em;pointer-events:none;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.22)}
body.ink-builder-design.ink-is-rotating,body.ink-builder-design.ink-is-rotating *{cursor:grabbing!important;user-select:none!important}

/* Hidden + locked element states (Phase 4 navigator toggles) */
body.ink-builder-design .ink-element[data-ink-hidden]{opacity:.4}
body.ink-builder-design .ink-element[data-ink-hidden]>.ink-editor-overlay{box-shadow:inset 0 0 0 1px dashed #6d7882}
body.ink-builder-design .ink-element[data-ink-hidden]>.ink-editor-overlay::after{content:"hidden";position:absolute;top:2px;left:2px;padding:1px 5px;border-radius:2px;background:rgba(84,89,95,.85);color:#fff;font:9px/12px Inter,ui-sans-serif,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.6px}
body.ink-builder-design .ink-editor-overlay.is-locked{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.04) 0 6px,transparent 6px 12px)}
body.ink-builder-design .ink-editor-overlay.is-locked::after{content:"lock";font-family:"Material Symbols Rounded";position:absolute;right:2px;bottom:2px;font-size:15px;color:#6d7882}
body.ink-builder-design .ink-element[data-ink-locked]{cursor:not-allowed}
body.ink-builder-design.ink-is-position-dragging,body.ink-builder-design.ink-is-position-dragging *{cursor:grabbing!important;user-select:none!important}
body.ink-builder-design .ink-element.ink-is-position-dragging>.ink-editor-overlay{box-shadow:0 0 0 2px var(--ink-editor-accent,#0099ff)}
body.ink-builder-design.ink-is-drawing-frame,body.ink-builder-design.ink-is-drawing-frame *{cursor:crosshair!important;user-select:none!important}
body.ink-builder-design .ink-frame-draw-preview{position:fixed;z-index:10001;border:1px solid #55b7ff;background:rgba(85,183,255,.12);pointer-events:none;box-shadow:0 0 0 1px rgba(255,255,255,.75) inset}
body.ink-builder-design .ink-marquee-selection{position:fixed;z-index:10001;border:1px solid var(--ink-editor-accent,#0099ff);background:color-mix(in srgb,var(--ink-editor-accent,#0099ff) 14%,transparent);pointer-events:none}
body.ink-builder-design .ink-position-tooltip{position:fixed;z-index:10000;transform:translate(-50%,calc(-100% - 8px));padding:3px 7px;border-radius:4px;background:#17191c;color:#fff;font:11px/16px Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:.01em;pointer-events:none;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.28)}
body.ink-builder-design .ink-snap-guide{position:fixed;z-index:9998;background:#ff4ec7;pointer-events:none}
body.ink-builder-design .ink-snap-guide.is-vertical{width:1px}
body.ink-builder-design .ink-snap-guide.is-horizontal{height:1px}
body.ink-builder-design .ink-snap-guide.is-parent-center{background:#55b7ff}
body.ink-builder-design .ink-distance-measure{position:fixed;z-index:9999;color:#ff4ec7;pointer-events:none}
body.ink-builder-design .ink-distance-measure.is-horizontal{height:1px;border-top:1px solid currentColor}
body.ink-builder-design .ink-distance-measure.is-vertical{width:1px;border-left:1px solid currentColor}
body.ink-builder-design .ink-distance-measure::before,body.ink-builder-design .ink-distance-measure::after{content:"";position:absolute;background:currentColor}
body.ink-builder-design .ink-distance-measure.is-horizontal::before,body.ink-builder-design .ink-distance-measure.is-horizontal::after{top:-3px;width:1px;height:7px}
body.ink-builder-design .ink-distance-measure.is-horizontal::before{left:0}body.ink-builder-design .ink-distance-measure.is-horizontal::after{right:0}
body.ink-builder-design .ink-distance-measure.is-vertical::before,body.ink-builder-design .ink-distance-measure.is-vertical::after{left:-3px;width:7px;height:1px}
body.ink-builder-design .ink-distance-measure.is-vertical::before{top:0}body.ink-builder-design .ink-distance-measure.is-vertical::after{bottom:0}
body.ink-builder-design .ink-distance-measure span{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);padding:1px 4px;border-radius:3px;background:#17191c;color:#fff;font:10px/14px Inter,ui-sans-serif,system-ui,sans-serif;white-space:nowrap}
`;

export default class BuilderV2 {
    constructor(options = {}) {
        this.options = options;
        this.mainContainer = document.querySelector(options.mainContainer);
        this.settingsContainer = document.querySelector(options.settingsContainer);
        this.widgetsContainer = document.querySelector(options.widgetsContainer);
        this.assetUploadHandler = options.assetUploadHandler;
        this.mode = 'design';
        this.iframe = null;
        this.iframeDoc = null;
        this.runtime = null;
        this.pendingDevice = 'desktop';
        this.siteParts = options.siteParts || {};
        this.customCode = new CustomCodeManager(this, { css: options.customCss || '', js: options.customJs || '' });
        this.onKeyDown = this.onKeyDown.bind(this);
    }

    // Pages saved by older builders carry the design system inside custom CSS. Lift it into page
    // settings once, so the author's custom code is only what they wrote.
    migrateArchetypeLayers() {
        const canonical = (value) => JSON.stringify(value, (key, entry) => (entry && typeof entry === 'object' && !Array.isArray(entry) ? Object.fromEntries(Object.keys(entry).sort().map((name) => [name, entry[name]])) : entry));
        const defaults = new Map(['container', 'button', 'heading', 'paragraph', 'link'].map((type) => [type, canonical(this.runtime.elements.create(type).styles?.desktop?.base || {})]));
        const visit = (node) => {
            const lift = this.runtime.elements.has(node.type) ? liftStyleSettings(this.runtime.elements.get(node.type), node.settings, node.styles) : null;
            if (lift?.lifted.length) { node.settings = lift.settings; node.styles = lift.styles; }
            // FAQ sections saved before the accordion took `items` carried their questions as child
            // layers the accordion never drew; lift them into rows.
            if (node.type === 'timeline-accordion' && /\bink-arch-faq(?:-list)*(?![\w-])/.test(node.settings?.cssClasses || '')) {
                node.settings.cssClasses = node.settings.cssClasses.replace(/\bink-arch-faq(?:-list)*(?![\w-])/, 'ink-arch-faq-list');
            }
            if (node.type === 'timeline-accordion' && /\bink-arch-faq-list\b/.test(node.settings?.cssClasses || '') && node.children?.length) {
                const textOf = (child, type) => (child.children || []).find((entry) => entry.type === type)?.settings?.text || '';
                node.settings.items = node.children.map((child) => ({ eyebrow: '', title: textOf(child, 'heading'), content: textOf(child, 'paragraph') }));
                node.children = [];
            }
            if (defaults.has(node.type) && /\bink-arch-/.test(node.settings?.cssClasses || '') && canonical(node.styles?.desktop?.base || {}) === defaults.get(node.type)) {
                node.styles.desktop.base = {};
            }
            (node.children || []).forEach(visit);
        };
        (this.runtime.document.data.children || []).forEach(visit);
    }

    // Copies of a site component made out of date by an edit on another page take the newer design
    // when this page opens; each keeps its own text, images and links.
    syncSiteComponents() {
        const unshared = syncWithSite(this.runtime.document.data, siteComponentsFromHost());
        this.runtime.document.reindex();
        return unshared;
    }

    migrateInstalledDesignCss() {
        const { css, tokens } = extractInstalledDesignCss(this.customCode.getCss());
        if (!tokens) return;
        const settings = this.runtime.document.data.settings;
        if (!settings.designTokens) settings.designTokens = tokens;
        this.customCode.update(css, this.customCode.getJs());
    }

    async load(data = {}, _themeUrl, callback) {
        this.initIframe();
        const sourceStore = data?.version === 2 ? data : { version: 2, type: 'page', settings: { title: 'Blank' }, children: [] };
        const store = this.hydrateSiteParts(sourceStore);
        this.runtime = new EditorRuntime(store);
        this.migrateInstalledDesignCss();
        this.migrateArchetypeLayers();
        const unsharedComponents = this.syncSiteComponents();
        this.runtime.siteParts = this.siteParts;
        this.runtime.siteStyleDefaults = this.options.siteStyleDefaults || {};
        this.bindSitePartSync();
        this.runtime.assetUploadHandler = this.assetUploadHandler;
        this.runtime.mount(this.canvasRoot, { panel: this.widgetsContainer, settingsPanel: this.settingsContainer });
        const documentTitle = document.querySelector('.ink-appbar-document-name');
        if (documentTitle) documentTitle.textContent = this.runtime.document.data.settings.title || 'Untitled';
        this.bindEditorState();
        this.initEditorChrome();
        // Components made on this page before the site library existed join it now.
        unsharedComponents.forEach((id) => this.runtime.publishComponent(id));
        this.commands = createCommands(this); this.runtime.commands = this.commands;
        this.initHotkeys();
        this.navigator = new NavigatorManager(this.runtime).mount();
        this.navigator.onVisibilityChange = (open) => {
            const button = document.querySelector('#structureButton');
            if (button) button.classList.toggle('is-active', open);
        };
        this.finder = new FinderManager(this.runtime).mount();
        this.studio = new StudioManager(this).mount();
        this.textFinder = new TextFinder(this).mount();
        this.vector = new VectorEditor(this).mount();
        this.runtime.events.on('components:error', ({ message }) => this.studio.showSaveError(new Error(`Component not shared with the site: ${message}`)));
        if (this.options.collaboration) this.collaboration = new CollaborationManager(this, this.options.collaboration).mount();
        this.copilotTools = createCopilotTools(this.runtime, this);
        this.convertForms = convertForms;
        this.formProblems = () => formProblems(this.runtime.document.data.children);
        // One entry point for both the Elements library and section drag & drop, so a dropped
        // section and a clicked one are the same operation.
        this.runtime.events.on('archetype:insert', ({ name, variant, parentId = null, index = null, content, media, sticky } = {}) => {
            try { this.insertArchetype(name, { variant, parentId, index, content, media, sticky }); }
            catch (error) { if (typeof console !== 'undefined') console.error('[BuilderV2] section insert failed:', error); }
        });
        this.customCode.injectEffectStyles(document);
        this.customCode.inject();
        this.save = typeof window.saveToInkwell === 'function' ? window.saveToInkwell.bind(window) : null;
        this.setMode('design');
        this.setDevice(this.pendingDevice);
        this.noteGesture = this.noteGesture.bind(this);
        [document, this.iframeDoc].forEach((owner) => owner.addEventListener('keydown', this.noteGesture, true));
        document.addEventListener('keydown', this.onKeyDown);
        callback?.();
    }

    initIframe() {
        this.mainContainer.replaceChildren();
        this.iframe = document.createElement('iframe');
        this.iframe.title = 'Ink Builder canvas';
        this.iframe.style.cssText = 'width:100%;height:100%;border:0;background:#fff;transition:width .2s ease;';
        this.mainContainer.appendChild(this.iframe);
        this.iframeDoc = this.iframe.contentDocument;
        this.iframeDoc.open();
        this.iframeDoc.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Material+Symbols+Rounded"><style id="ink-canvas-base">${CANVAS_BASE_CSS}</style><style id="ink-site-styles">${this.options.siteStylesCss || ''}</style><style id="ink-canvas-styles">${inkCanvasCss}</style><style id="ink-magic-canvas-styles">${inkMagicCss}</style><style id="ink-editor-canvas-styles">${EDITOR_CANVAS_CSS}${inkCanvasEditorCss}</style></head><body><main class="ink-canvas-root" data-ink-canvas-root></main></body></html>`);
        this.iframeDoc.close();
        this.canvasIconObserver = installLucideIcons(this.iframeDoc, {
            filter: (icon) => Boolean(icon.closest('.ink-editor-toolbar, .ink-editor-context-menu, .ink-editor-empty, .ink-empty-action, .ink-empty-back, .ink-lightbox')),
        });
        this.viewport = new ViewportManager(this).mount(this.mainContainer);
        this.canvasRoot = this.iframeDoc.querySelector('[data-ink-canvas-root]');
        this.canvasRoot.addEventListener('click', (event) => { if (event.target === this.canvasRoot) this.runtime?.selection.clear(); });
        // Canvas focus lives inside the iframe; mirror the document hotkeys here so Group /
        // Ungroup works while users are actively arranging layers on the canvas.
        this.iframeDoc.addEventListener('keydown', this.onKeyDown);
    }

    // Lets the author watch the AI work: the canvas follows each change, a new section settles in,
    // and an edited layer glows once. It stays put while the author is
    // dragging, typing, or has just moved the canvas to look at something else.
    revealAiChange(id, { entering = false } = {}) {
        if (!id || !this.canvasRoot) return;
        requestAnimationFrame(() => {
            const element = this.canvasRoot.querySelector(`[data-ink-element-id="${CSS.escape(id)}"]`);
            if (!element) return;
            const busy = this.iframeDoc?.activeElement?.isContentEditable || this.runtime.drag?.active;
            if (!busy && !this.viewport.userIsLooking) this.viewport.reveal(element);
            const cls = entering ? 'ink-ai-enter' : 'ink-ai-touched';
            element.classList.remove('ink-ai-enter', 'ink-ai-touched'); void element.offsetWidth; element.classList.add(cls);
            setTimeout(() => element.classList.remove(cls), entering ? 700 : 1700);
        });
    }

    bindEditorState() {
        this.runtime.events.on('canvas:reveal', ({ id }) => this.viewport.reveal(this.runtime.canvas.instances.get(id)?.element));
        this.runtime.events.on('selection:change', ({ id, ids = id ? [id] : [] }) => {
            this.canvasRoot.querySelectorAll('.ink-is-selected').forEach((element) => element.classList.remove('ink-is-selected'));
            ids.forEach((selectedId) => this.canvasRoot.querySelector(`[data-ink-element-id="${CSS.escape(selectedId)}"]`)?.classList.add('ink-is-selected'));
            // Selecting a layer opens its design controls, except while the Agent tab is open: the AI
            // selects what it builds, and clicking a layer there points the AI at it. Neither should
            // take the conversation away; Design is one click away.
            const agentOpen = document.querySelector('[data-tab="copilot"]')?.getAttribute('aria-selected') === 'true';
            if (id && !agentOpen && window.sidebarTabManager) window.sidebarTabManager.openTab(document.querySelector('[data-tab="controls"]'));
        });
        this.runtime.events.on('responsive:change', ({ device }) => this.applyDeviceWidth(device));
        this.runtime.events.on('document:settings', ({ settings }) => { const title = document.querySelector('.ink-appbar-document-name'); if (title) title.textContent = settings?.title || 'Untitled'; });
        this.runtime.events.on('library:open', ({ parentId } = {}) => this.openPanelScreen('elements', { preserveSelection: Boolean(parentId) }));
        this.runtime.events.on('history:change', ({ canUndo, canRedo }) => {
            const undo = document.querySelector('.ink-appbar button[title="Undo"]'); if (undo) undo.disabled = !canUndo;
            const redo = document.querySelector('.ink-appbar button[title="Redo"]'); if (redo) redo.disabled = !canRedo;
        });
        this.runtime.events.on('canvas:render', () => {
            this.runtime.selection.selectedIds.forEach((id) => this.canvasRoot.querySelector(`[data-ink-element-id="${CSS.escape(id)}"]`)?.classList.add('ink-is-selected'));
        });
        // The frame height follows the design, so a section added below the fold is visible without
        // dragging the frame grip. Structural edits sync after the render; style edits are debounced
        // so live typing never resizes the frame mid-keystroke. A pinned frame is left alone.
        const syncFrameHeight = () => this.viewport?.syncHeightToContent();
        this.runtime.events.on('canvas:render', () => requestAnimationFrame(syncFrameHeight));
        ['document:insert', 'document:remove', 'document:move', 'document:replace'].forEach((event) => this.runtime.events.on(event, () => requestAnimationFrame(syncFrameHeight)));
        let frameHeightTimer = null;
        this.runtime.events.on('document:update', () => { clearTimeout(frameHeightTimer); frameHeightTimer = setTimeout(syncFrameHeight, 240); });
    }

    // Top-bar entry points: route the main left panel and bring it to the front.
    openPanelScreen(screen, { preserveSelection = false } = {}) {
        const panel = this.runtime?.panel;
        if (panel && ['elements', 'site', 'history'].includes(screen)) {
            if (screen === 'elements' && !preserveSelection) panel.insertionParentId = null;
            panel.route = screen;
            panel.render();
        }
        if (this.studio) this.studio.openExplorer(screen === 'site' ? 'page' : screen === 'history' ? 'history' : 'insert');
        else if (window.sidebarTabManager) window.sidebarTabManager.openTab(document.querySelector('[data-tab="widgets"]'));
        if (!preserveSelection) this.runtime.selection.clear();
        return panel;
    }

    initEditorChrome() {
        const sidebar = document.querySelector('.builder-sidebar');
        if (!sidebar || sidebar.querySelector('.ink-v2-panel-resizer')) return;
        const resizer = document.createElement('div'); resizer.className = 'ink-v2-panel-resizer';
        const collapse = document.createElement('button'); collapse.type = 'button'; collapse.className = 'ink-v2-panel-collapse'; collapse.title = 'Hide panel'; collapse.textContent = '‹';
        collapse.addEventListener('click', () => { const collapsed = document.body.classList.toggle('ink-panel-collapsed'); collapse.textContent = collapsed ? '›' : '‹'; collapse.title = collapsed ? 'Show panel' : 'Hide panel'; });
        resizer.addEventListener('pointerdown', (event) => {
            event.preventDefault(); const start = event.clientX, width = sidebar.getBoundingClientRect().width;
            const move = (pointer) => sidebar.style.setProperty('--ink-editor-panel-width', `${Math.max(240, Math.min(500, width - pointer.clientX + start))}px`);
            const stop = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', stop); document.removeEventListener('pointercancel', stop); };
            document.addEventListener('pointermove', move); document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop);
        });
        sidebar.append(resizer, collapse);
    }

    // Escape first ends whatever gesture is in progress. The gesture's own listener has already
    // cleared itself by the time the shortcut runs, so remember that there was one.
    noteGesture(event) {
        if (event.key !== 'Escape') return;
        const drag = this.runtime?.dragDrop;
        this.escapedGesture = Boolean(drag && (drag.positionDrag || drag.rotateDrag || drag.resizeDrag || drag.radiusDrag || drag.frameDraw || drag.marquee) || this.runtime?.selection.pendingPick);
    }

    onKeyDown(event) {
        if (event.defaultPrevented) return;
        const key = keyOf(event);
        const editable = event.target?.isContentEditable || event.target?.closest?.('input,textarea,select,[role="textbox"],.CodeMirror');
        if (editable && key !== 'mod+s') return;
        if (key === 'escape' && !this.hotkeys.hidden) { event.preventDefault(); this.hotkeys.hidden = true; return; }
        if (!this.finder.dialog.hidden || (!this.hotkeys.hidden && key !== '?')) return;
        const command = matchCommand(this.commands, key);
        if (this.mode !== 'design') {
            // Escape leaves the preview, as it does everywhere else.
            const step = { 'mod+.': 1, 'mod+,': -1 }[key];
            const run = step ? () => this.studio.stepDevice(step) : key === 'escape' ? () => window.toggleDesignMode?.() : command?.anywhere ? command.run : null;
            if (run) { event.preventDefault(); run(); }
            return;
        }
        // A focused panel button keeps its own keys: Return presses it, Tab moves on.
        const onControl = event.target?.ownerDocument === document && event.target.closest?.('button,a,summary,[tabindex]');
        if (onControl && /^(shift\+)?(enter|tab|space|arrow.*)$/.test(key)) return;
        if (key === 'escape') {
            event.preventDefault();
            if (this.escapedGesture) { this.escapedGesture = false; return; }
            if (this.studio.tool !== 'select') { this.studio.setTool('select'); return; }
        }
        if (this.studio.onKeyDown(event, key)) return;
        if (!command || !command.when()) return;
        event.preventDefault();
        if (!event.repeat || ['undo', 'redo', 'zoom-in', 'zoom-out', 'next-sibling', 'previous-sibling', 'forward', 'backward'].includes(command.id)) command.run();
    }

    initHotkeys() {
        this.hotkeys = document.createElement('div'); this.hotkeys.className = 'ink-hotkeys'; this.hotkeys.hidden = true;
        const row = (keys, label) => `<div><dt>${label}</dt><dd>${keys.map((key) => `<kbd>${key}</kbd>`).join('')}</dd></div>`;
        const gestures = [
            [['Double-click'], 'Edit text'], [['⇧ click'], 'Select several'], [['⌥ drag'], 'Duplicate while moving'], [['Space drag'], 'Pan the canvas'],
            [[`${displayKey('mod+scroll').replace('SCROLL', ' scroll')}`], 'Zoom'], [['Arrows'], 'Move 1 px, or reorder in a stack'], [['⇧ arrows'], 'Move 10 px'], [['1 – 9, 0'], 'Opacity 10 – 90%, 100%'],
        ];
        const groups = GROUPS.map((group) => `<section><h3>${group}</h3><dl>${this.commands.filter((command) => command.group === group && command.keys.length)
            .map((command) => row([displayKey(command.keys[0])], command.name || labelOf(command))).join('')}</dl></section>`).join('');
        this.hotkeys.innerHTML = `<div class="ink-hotkeys-surface" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><header><strong>Keyboard shortcuts</strong><small>The keys you know from Framer and Figma</small><button type="button" data-close aria-label="Close">×</button></header><div class="ink-hotkeys-groups"><div class="ink-hotkeys-columns"><section><h3>Mouse</h3><dl>${gestures.map(([keys, label]) => row(keys, label)).join('')}</dl></section>${groups}</div></div></div>`;
        this.hotkeys.addEventListener('pointerdown', (event) => { if (event.target === this.hotkeys) this.hotkeys.hidden = true; });
        this.hotkeys.querySelector('[data-close]').addEventListener('click', () => { this.hotkeys.hidden = true; });
        document.body.appendChild(this.hotkeys);
    }

    toggleHotkeys() { this.hotkeys.hidden = !this.hotkeys.hidden; }

    remove(id) {
        this.runtime.remove(id);
    }

    clear() {
        const before = this.runtime.serialize();
        const empty = { version: 2, type: 'page', settings: structuredClone(before.settings), children: [] };
        this.runtime.history.execute({ label: 'Clear page', do: () => this.runtime.document.replace(empty), undo: () => this.runtime.document.replace(before) });
        this.runtime.selection.clear();
    }

    // Load a store in place (used by the Copilot apply path and checkpoint restore). document.replace
    // normalizes the store (migrates legacy style buckets) and re-renders the canvas via events.
    parse(store) {
        const data = store && store.version === 2 ? store : { version: 2, type: 'page', settings: { title: 'Blank' }, children: [] };
        this.runtime.document.replace(data);
        this.runtime.selection.clear();
        this.applyCustomCode();
        return this;
    }

    render() {
        this.runtime.canvas.render();
        return this;
    }

    setDevice(device) {
        this.pendingDevice = device;
        if (this.runtime) this.runtime.responsive.setDevice(device);
        if (this.iframe) this.applyDeviceWidth(device);
    }
    applyDeviceWidth(device) { this.iframe.style.width = '100%'; this.viewport?.setDevice(device); }

    setMode(mode) {
        const previous = this.mode;
        this.mode = mode === 'design' ? 'design' : 'preview';
        if (previous === 'design' && this.mode === 'preview') this.designCamera = { x: this.viewport.x, y: this.viewport.y, scale: this.viewport.scale, fitted: this.viewport.fitted };
        this.iframeDoc.body.classList.toggle('ink-builder-design', this.mode === 'design');
        if (this.mode === 'design') this.iframeDoc.defaultView.scrollTo(0, 0);
        // Custom/imported runtime code is a preview/publish capability. Framework hydration in
        // Design mode can replace builder-owned nodes and silently remove IDs/listeners. Repaint
        // from the store when returning from Preview, then keep only CSS active while editing.
        if (this.mode === 'design' && previous === 'preview') this.runtime?.canvas?.render();
        this.customCode?.inject(this.iframeDoc, { executeJs: this.mode === 'preview' });
        document.body.classList.toggle('ink-studio-preview', this.mode === 'preview');
        this.runtime?.events.emit('editor:mode', { mode: this.mode });
        if (previous === 'preview' && this.mode === 'design' && this.designCamera) { Object.assign(this.viewport, this.designCamera); this.viewport.applyCamera(); }
    }
    getMode() { return this.mode; }
    applyMode() { this.setMode(this.mode); }
    applyCustomCode() { this.customCode.inject(); }

    // ------------------------------------------------------------------ sections

    // Insert a named archetype section. The Copilot composes pages with the same vocabulary; this is
    // the human entry point (Elements > Sections, and section drops). The design system stylesheet is
    // installed in the SAME undoable step, so a section dropped into an empty page cannot render as
    // an unstyled box, and undo removes both.
    insertArchetype(name, { variant, parentId = null, index = null, content, media, sticky } = {}) {
        const definition = archetype(name);
        if (!definition) throw new TypeError(`Unknown section "${name}".`);
        if (isArchetypeHidden(name)) throw new TypeError(`Section "${name}" is not available on this site.`);
        const runtime = this.runtime;
        const tokens = tokensFromPageSettings(runtime.document.data.settings);
        const built = buildSection(name, {
            variant, content: content || {}, media, sticky, tokens,
            uid: `ink-arch-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
        });
        let parent = parentId ? runtime.document.get(parentId) : null;
        if (parentId && !parent) throw new TypeError('Target not found.');
        // A drop can land on an element that cannot hold a section (a leaf, or a column the section
        // would overflow). Walk up to the nearest ancestor that accepts it, the same way an element
        // drop re-targets, so a drop never silently disappears.
        const probe = runtime.create('section', {});
        while (parent && !runtime.elements.accepts(parent, probe)) parent = runtime.document.parentOf(parent.id);
        const node = materializeSpec(runtime, built.spec, parent);
        const insertion = { parentId: parent?.id || null, index: index == null ? (parent ? (parent.children?.length || 0) : runtime.document.data.children.length) : index };
        // The design system rides in page settings (compiled by StyleEngine), in the same undoable
        // step, so a section dropped into an empty page cannot render unstyled and undo removes both.
        const settingsBefore = structuredClone(runtime.document.data.settings);
        const patch = designSystemPatch(settingsBefore, tokens);
        runtime.history.execute({
            label: `Add ${definition.label} section`,
            do: () => {
                runtime.document.insert(node, insertion);
                if (patch) runtime.document.updateSettings(patch);
            },
            undo: () => {
                runtime.document.remove(node.id);
                if (patch) { runtime.document.data.settings = structuredClone(settingsBefore); runtime.events.emit('document:settings', { settings: structuredClone(settingsBefore) }); }
            },
        });
        runtime.selection.select(node.id);
        return { id: node.id, archetype: name, variant: built.variant, role: built.role, nodes: specNodeCount(built.spec), sectionClass: sectionClass(name) };
    }

    cloneData(value) { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); }

    cloneSitePartInstance(part, reference = {}) {
        const instanceId = reference.id || crypto.randomUUID();
        const cloneNode = (source, root = false) => {
            const node = this.cloneData(source);
            const sourceId = source._sitePartSourceId || source.id || crypto.randomUUID();
            node.id = root ? instanceId : crypto.randomUUID();
            node._sitePartSourceId = sourceId;
            node._sitePartInstanceId = instanceId;
            node.children = (source.children || []).map((child) => cloneNode(child));
            return node;
        };
        const node = cloneNode(part, true);
        node.type = 'site-part';
        node.settings = { ...(part.settings || {}), ...(reference.settings || {}), partKey: reference.settings?.partKey || part.settings?.partKey };
        return node;
    }

    canonicalSitePart(instance) {
        const canonicalize = (source) => {
            const node = this.cloneData(source);
            node.id = source._sitePartSourceId || source.id || crypto.randomUUID();
            delete node._sitePartSourceId;
            delete node._sitePartInstanceId;
            node.children = (source.children || []).map(canonicalize);
            return node;
        };
        return canonicalize(instance);
    }

    hydrateSiteParts(store) {
        const result = this.cloneData(store);
        const hydrate = (source) => {
            let node = source;
            if (source?.type === 'site-part') {
                const key = source.settings?.partKey;
                const part = key && this.siteParts?.[key];
                if (part) return this.cloneSitePartInstance(part, source);
            }
            node.children = (node.children || []).map(hydrate);
            return node;
        };
        result.children = (result.children || []).map(hydrate);
        return result;
    }

    bindSitePartSync() {
        this.pendingSitePartSync = new Map();
        const contextFor = ({ id, node, parentId } = {}) => {
            const candidate = (id && this.runtime.document.get(id)) || (parentId && this.runtime.document.get(parentId)) || node;
            if (!candidate) return null;
            const path = candidate.id && this.runtime.document.get(candidate.id) ? this.runtime.document.pathTo(candidate.id) : [];
            const root = [...path].reverse().find((item) => item.type === 'site-part');
            const instanceId = root?.id || candidate._sitePartInstanceId;
            let instanceRoot = null;
            if (!root && instanceId) {
                const find = (nodes) => {
                    for (const item of nodes) { if (item.type === 'site-part' && item.id === instanceId) return item; const nested = find(item.children || []); if (nested) return nested; }
                    return null;
                };
                instanceRoot = find(this.runtime.document.data.children || []);
            }
            const key = root?.settings?.partKey || instanceRoot?.settings?.partKey || candidate.settings?.partKey;
            return key && instanceId ? { key, instanceId } : null;
        };
        const queue = (payload) => {
            const context = contextFor(payload);
            if (!context) return;
            this.pendingSitePartSync.set(context.key, context.instanceId);
            if (this.sitePartSyncQueued) return;
            this.sitePartSyncQueued = true;
            queueMicrotask(() => {
                this.sitePartSyncQueued = false;
                const pending = [...this.pendingSitePartSync.entries()];
                this.pendingSitePartSync.clear();
                pending.forEach(([key, instanceId]) => this.syncSitePartInstances(key, instanceId));
            });
        };
        ['document:update', 'document:insert', 'document:remove', 'document:move'].forEach((event) => this.runtime.events.on(event, queue));
    }

    syncSitePartInstances(key, sourceInstanceId) {
        const roots = [];
        const collect = (nodes) => nodes.forEach((node) => { if (node.type === 'site-part' && node.settings?.partKey === key) roots.push(node); (node.children || []).forEach((child) => collect([child])); });
        collect(this.runtime.document.data.children || []);
        const source = roots.find((node) => node.id === sourceInstanceId) || roots[0];
        if (!source) return;
        const stampSource = (node) => {
            node._sitePartSourceId ||= node.id;
            node._sitePartInstanceId = source.id;
            (node.children || []).forEach(stampSource);
        };
        stampSource(source);
        const canonical = this.canonicalSitePart(source);
        this.siteParts[key] = canonical;
        this.runtime.siteParts = this.siteParts;
        const replace = (nodes) => nodes.forEach((node, index) => {
            if (node.type === 'site-part' && node.settings?.partKey === key && node.id !== source.id) {
                nodes[index] = this.cloneSitePartInstance(canonical, { id: node.id, settings: node.settings });
                return;
            }
            replace(node.children || []);
        });
        replace(this.runtime.document.data.children || []);
        this.runtime.document.reindex();
        this.runtime.events.emit('document:replace', this.runtime.document.serialize());
    }

    getSiteParts() {
        const parts = {};
        const visit = (node) => {
            if (node.type === 'site-part' && node.settings?.partKey && !parts[node.settings.partKey]) {
                parts[node.settings.partKey] = this.cloneData(this.siteParts[node.settings.partKey] || this.canonicalSitePart(node));
            }
            (node.children || []).forEach(visit);
        };
        (this.runtime?.serialize()?.children || []).forEach(visit);
        return parts;
    }

    getData() {
        const data = this.runtime.serialize();
        const dehydrate = (node) => {
            if (node.type === 'site-part') return { id: node.id, type: 'site-part', settings: { partKey: node.settings?.partKey }, styles: {}, children: [] };
            return { ...node, children: (node.children || []).map(dehydrate) };
        };
        data.children = (data.children || []).map(dehydrate);
        return data;
    }

    exportClone() {
        this.runtime.styles.mount(this.iframeDoc, this.runtime.document);
        this.customCode.inject(this.iframeDoc, { executeJs: false });
        const clone = this.iframeDoc.documentElement.cloneNode(true);
        // Dynamic content elements serialize as their server token (e.g. {{ blocks }}) so the
        // published page renders live data. The canvas keeps the labelled placeholder.
        clone.querySelectorAll('[data-ink-dynamic]').forEach((element) => {
            element.replaceWith(this.iframeDoc.createTextNode(element.getAttribute('data-ink-dynamic') || ''));
        });
        this.customCode.injectIntoClone(clone);
        clone.querySelector('#ink-editor-canvas-styles')?.remove();
        clone.style.removeProperty('--ink-editor-canvas-scale');
        clone.querySelectorAll('[data-ink-editor-only], .ink-editor-overlay, .ink-editor-empty, .ink-editor-root-empty, .ink-editor-drop-line, .ink-editor-context-menu').forEach((element) => element.remove());
        clone.querySelectorAll('[data-ink-hidden]').forEach((element) => element.remove());
        clone.querySelectorAll('[data-ink-element-id],[data-ink-element-type],[data-ink-children],[data-ink-drop-position]').forEach((element) => {
            element.removeAttribute('data-ink-element-id'); element.removeAttribute('data-ink-element-type'); element.removeAttribute('data-ink-children'); element.removeAttribute('data-ink-drop-position');
            element.removeAttribute('data-ink-layout'); element.removeAttribute('data-ink-structure'); element.removeAttribute('draggable'); element.removeAttribute('contenteditable'); element.removeAttribute('data-ink-inline-editing'); element.classList.remove('ink-is-selected', 'ink-is-empty-w', 'ink-is-empty-h');
        });
        clone.querySelector('[data-ink-canvas-root]')?.removeAttribute('data-ink-canvas-root');
        clone.querySelector('body')?.classList.remove('ink-builder-design');
        return clone;
    }

    // Structural source is intentionally different from publish HTML. The v2 store owns
    // structure; this view is a clean, inspectable projection with no builder/runtime styles,
    // scripts, editor markers, or document wrapper mixed into the HTML file.
    getSourceHtml() {
        const clone = this.exportClone();
        const root = clone.querySelector('.ink-canvas-root');
        if (!root) return '';
        root.querySelectorAll('style,script,[data-ink-publish-styles],[data-ink-custom-style],[data-ink-custom-script]').forEach((element) => element.remove());
        return root.innerHTML.trim();
    }

    getHtml() {
        const clone = this.exportClone();
        // The saved HTML is a full document, but the public page renders only the <body>
        // (see PageBuilder::BuilderBlockComponent). Hoist the builder's canvas CSS — base
        // resets, the widget vocabulary, and the per-element scoped rules — into the body so a
        // published page stays fully styled after the head is dropped.
        const body = clone.querySelector('body');
        const root = clone.querySelector('.ink-canvas-root');
        if (body && root) {
            const holder = this.iframeDoc.createElement('div');
            holder.dataset.inkPublishStyles = '';
            // The fonts the canvas loads in its <head> ship with the body too, so a published page
            // sets the same type the author saw: Inter (the canvas default) and, when the page still
            // uses ligature icons, the icon font they need to draw as glyphs instead of words.
            const families = ['Inter:wght@400;500;600;700;800'];
            if (clone.querySelector('.material-symbols-rounded')) families.push('Material+Symbols+Rounded');
            const fonts = this.iframeDoc.createElement('link');
            fonts.rel = 'stylesheet';
            fonts.href = `https://fonts.googleapis.com/css2?${families.map((family) => `family=${family}`).join('&')}&display=swap`;
            holder.appendChild(fonts);
            ['#ink-canvas-base', '#ink-canvas-styles', '#ink-magic-canvas-styles', '#ink-builder-v2-styles']
                .map((selector) => clone.querySelector(selector))
                .filter(Boolean)
                .forEach((style) => holder.appendChild(style));
            root.prepend(holder);
        }
        return '<!doctype html>' + clone.outerHTML;
    }

    destroy() { [document, this.iframeDoc].forEach((owner) => owner?.removeEventListener('keydown', this.noteGesture, true)); this.collaboration?.destroy(); this.breakpoints?.destroy(); this.studio?.destroy(); this.viewport?.resizeObserver?.disconnect(); document.removeEventListener('keydown', this.onKeyDown); this.iframeDoc?.removeEventListener('keydown', this.onKeyDown); this.canvasIconObserver?.disconnect(); this.finder?.destroy(); this.textFinder?.destroy(); this.vector?.destroy(); this.navigator?.destroy(); this.runtime?.contextMenu?.destroy(); this.runtime?.canvas.destroy(); this.runtime?.panel?.destroy(); this.runtime?.settingsPanel?.destroy(); this.mainContainer.replaceChildren(); }
}
