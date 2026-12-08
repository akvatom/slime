// Vite resolves only manifests actually present in this checkout.
const manifestLoaders = import.meta.glob("./*/manifest.js");
const discovered = Object.entries(manifestLoaders).map(([path, loader]) => [path.split("/")[1], loader]);
const priority = (key) => key === "core" ? 0 : key === "constructor" ? 1 : 2;
const MODULE_LOADERS = Object.fromEntries(discovered.sort(([a], [b]) => priority(a) - priority(b) || a.localeCompare(b)));

const DEFAULT_MODULE_KEYS = Object.keys(MODULE_LOADERS);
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

    const merged = [...REQUIRED_MODULE_KEYS, ...selected];
    return [...new Set(merged)];
}

function validateModuleDependencies(modules) {
    const enabledKeys = new Set(modules.map((module) => module.key));

    for (const module of modules) {
        for (const dependency of module.dependencies || []) {
            if (!enabledKeys.has(dependency)) {
                throw new Error(
                    `Frontend module "${module.key}" requires "${dependency}". `
                    + `Enable the dependency or disable "${module.key}".`,
                );
            }
        }
    }
}

export function getConfiguredModuleKeys() {
    return normalizeModuleKeys(import.meta.env.VITE_ENABLED_MODULES || "");
}

export function getAvailableModuleKeys() {
    return DEFAULT_MODULE_KEYS;
}

export async function loadEnabledModules() {
    if (enabledModulesCache) {
        return enabledModulesCache;
    }

    if (!enabledModulesPromise) {
        enabledModulesPromise = Promise.all(
            getConfiguredModuleKeys().map(async (key) => {
                const loader = MODULE_LOADERS[key];

                if (!loader) {
                    console.warn(
                        `Unknown frontend module "${key}" in VITE_ENABLED_MODULES. `
                        + `Available modules: ${DEFAULT_MODULE_KEYS.join(",")}`,
                    );
                    return null;
                }

                const loaded = await loader();
                return loaded.default;
            }),
        ).then((modules) => {
            const enabledModules = modules.filter(Boolean);
            validateModuleDependencies(enabledModules);
            enabledModulesCache = enabledModules;
            return enabledModulesCache;
        });
    }

    return enabledModulesPromise;
}
