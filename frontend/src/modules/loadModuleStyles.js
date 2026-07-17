import { loadEnabledModules } from "./registry";

const loadedStyleKeys = new Set();

export async function loadModuleStyles() {
    const modules = await loadEnabledModules();

    for (const module of modules) {
        if (!module.styles?.length) {
            continue;
        }

        for (const [index, loadStyle] of module.styles.entries()) {
            const key = `${module.key}:${index}`;

            if (loadedStyleKeys.has(key)) {
                continue;
            }

            await loadStyle();

            loadedStyleKeys.add(key);
        }
    }
}
