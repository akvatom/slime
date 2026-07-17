const MODULE_LOADERS = {
    core: () => import("./core/manifest"),
};

const DEFAULT_MODULE_KEYS = ["core"];
const REQUIRED_MODULE_KEYS = ["core"];

let enabledModulesPromise = null;
let enabledModulesCache = null;

function normalizeModuleKeys(raw) {
    if (!raw || raw.trim() === "" || raw.trim() === "*") {
        return DEFAULT_MODULE_KEYS;
    }

    const selected = raw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    const unknown = selected.filter((key) => !MODULE_LOADERS[key]);
    if (unknown.length) {
        console.warn(`Unknown frontend modules ignored: ${unknown.join(",")}`);
    }

    return [...new Set([...REQUIRED_MODULE_KEYS, ...selected])]
        .filter((key) => Boolean(MODULE_LOADERS[key]));
}

export function getConfiguredModuleKeys() {
    return normalizeModuleKeys(import.meta.env.VITE_ENABLED_MODULES || "core");
}

export function getAvailableModuleKeys() {
    return DEFAULT_MODULE_KEYS;
}

export async function loadEnabledModules() {
    if (enabledModulesCache) return enabledModulesCache;

    if (!enabledModulesPromise) {
        enabledModulesPromise = Promise.all(
            getConfiguredModuleKeys().map(async (key) => {
                const loaded = await MODULE_LOADERS[key]();
                return loaded.default;
            }),
        ).then((modules) => {
            enabledModulesCache = modules;
            return enabledModulesCache;
        });
    }

    return enabledModulesPromise;
}
