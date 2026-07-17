export function triggerSlimeSplash(event) {
    const element = event?.currentTarget;

    if (!element || element.disabled) {
        return;
    }

    const rect = element.getBoundingClientRect();
    const clientX = event.clientX ?? rect.left + rect.width / 2;
    const clientY = event.clientY ?? rect.top + rect.height / 2;

    element.style.setProperty("--splash-x", `${clientX - rect.left}px`);
    element.style.setProperty("--splash-y", `${clientY - rect.top}px`);
    element.classList.remove("is-splashing");
    void element.offsetWidth;
    element.classList.add("is-splashing");

    window.setTimeout(() => {
        element.classList.remove("is-splashing");
    }, 620);
}
