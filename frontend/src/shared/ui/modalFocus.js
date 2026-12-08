const stack = [];

export function topModal() {
    // Child layout effects may run before parent layout effects on initial mount.
    let top = stack.at(-1);
    while (top) {
        const child = stack.findLast((entry) => entry.parent === top.id);
        if (!child) break;
        top = child;
    }
    return top;
}

export function activeModalOwner(owner) {
    const top = topModal();
    return !top || top.id === owner;
}

export function registerModal(entry) {
    stack.push(entry);
    return () => {
        const index = stack.indexOf(entry);
        if (index >= 0) stack.splice(index, 1);
    };
}

const SELECTOR = 'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]';
export function isVisibleFocusable(element) {
    return !!element && element.isConnected && !element.matches(':disabled,[aria-disabled="true"]') &&
        !element.closest('[inert],[hidden],[aria-hidden="true"]') && element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility === 'visible';
}

export function belongsToModal(entry, element) {
    if (!element?.closest) return false;
    const owner = element.closest('[data-modal-owner]');
    if (owner) return owner.dataset.modalOwner === entry.id;
    return entry.element.contains(element) && element.closest('[role="dialog"]') === entry.element;
}

export function modalTabStops(entry) {
    const roots = [entry.element, ...Array.from(document.querySelectorAll('[data-modal-owner]')).filter(e => e.dataset.modalOwner === entry.id)];
    return [...new Set(roots.flatMap(root => Array.from(root.querySelectorAll(SELECTOR))))]
        .filter(e => belongsToModal(entry, e) && e.tabIndex >= 0 && isVisibleFocusable(e))
        .filter((e, _, all) => {
            if (e.type !== 'radio' || !e.name) return true;
            const group = all.filter(r => r.type === 'radio' && r.name === e.name && r.form === e.form);
            return e === (group.find(r => r.checked) || group[0]);
        })
        .sort((a,b) => (a.tabIndex || Number.MAX_SAFE_INTEGER) - (b.tabIndex || Number.MAX_SAFE_INTEGER));
}

export function focusElement(element, preventScroll = true) {
    if (isVisibleFocusable(element)) element.focus({ preventScroll });
}
