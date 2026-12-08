// Pure geometry and keyboard helpers shared by Select and regression tests.
export const enabledOptionIndexes = options => options.flatMap((option, index) => option.disabled ? [] : [index]);
export function initialOptionIndex(indexes, selected, last = false) {
    return indexes.includes(selected) ? selected : (last ? indexes.at(-1) : indexes[0]) ?? -1;
}
export function moveOptionIndex(indexes, current, key) {
    if (!indexes.length) return -1;
    if (key === 'Home') return indexes[0];
    if (key === 'End') return indexes.at(-1);
    const offset = key === 'ArrowDown' ? 1 : -1;
    return indexes[Math.max(0, Math.min(indexes.length - 1, indexes.indexOf(current) + offset))];
}
export function portalPlacement(rect, vw, vh, placement) {
    const gap = 8, margin = 12;
    const width = Math.max(0, Math.min(Math.round(rect.width), vw - 2 * margin));
    const below = Math.max(0, vh - rect.bottom - gap - margin);
    const above = Math.max(0, rect.top - gap - margin);
    const up = (placement === 'top' && above >= Math.min(below, 72)) || (below < 120 && above > below);
    return {width, left: Math.max(margin, Math.min(rect.left, vw - margin - width)),
        top: up ? null : rect.bottom + gap, bottom: up ? vh - rect.top + gap : null,
        maxHeight: Math.max(0, Math.min(292, up ? above : below))};
}
