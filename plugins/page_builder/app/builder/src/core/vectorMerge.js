import paper from 'paper/dist/paper-core.min.js';
import { parsePath, pathData } from './vectorPath.js';

// Unite, subtract, intersect and exclude on real curves. Models share one coordinate space; the
// first is the bottom layer, the one the others are cut from.
let scope = null;
export const MERGES = { unite: 'Unite', subtract: 'Subtract', intersect: 'Intersect', exclude: 'Exclude' };

export function mergeModels(models, operation) {
    if (!MERGES[operation]) throw new TypeError(`Unknown merge "${operation}".`);
    if (!scope) { scope = new paper.PaperScope(); scope.setup(new scope.Size(1, 1)); }
    const items = models.map((model) => { const item = scope.PathItem.create(pathData(model.map((sub) => ({ ...sub, closed: true })), 4)); item.fillRule = 'evenodd'; return item; });
    const result = items.slice(1).reduce((all, item) => all[operation](item, { insert: false }), items[0]);
    const model = parsePath(result.pathData); scope.project.clear(); return model;
}
