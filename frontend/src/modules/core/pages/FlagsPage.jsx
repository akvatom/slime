import React, { useEffect, useMemo, useState } from "react";
import { getFlagsRequest } from "../api";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import LoadingLogo from "../../../shared/ui/LoadingLogo";

function getFlagOwner(flag) {
    const key = flag.module || flag.source || "other";

    return {
        key,
        title: flag.module_title || key,
    };
}

function groupFlagsByModule(flags) {
    const map = new Map();

    for (const flag of flags) {
        const owner = getFlagOwner(flag);

        if (!map.has(owner.key)) {
            map.set(owner.key, {
                key: owner.key,
                title: owner.title,
                items: [],
            });
        }

        map.get(owner.key).items.push(flag);
    }

    return Array.from(map.values()).sort((left, right) => (
        left.key === "core" ? -1 : right.key === "core" ? 1 : left.title.localeCompare(right.title)
    ));
}

function stringToHslColor(value) {
    let hash = 0;

    for (let i = 0; i < value.length; i += 1) {
        hash = value.charCodeAt(i) + ((hash << 5) - hash);
    }

    const hue = Math.abs(hash % 360);

    return {
        border: `hsla(${hue}, 70%, 60%, 0.26)`,
        headerBg: `hsla(${hue}, 70%, 55%, 0.18)`,
        bodyBg: `hsla(${hue}, 50%, 18%, 0.42)`,
        title: `hsl(${hue}, 90%, 78%)`,
        soft: `hsla(${hue}, 70%, 70%, 0.18)`,
    };
}

export default function FlagsPage() {
    const [flags, setFlags] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    async function loadFlags() {
        setLoading(true);
        setError("");

        try {
            const data = await getFlagsRequest();
            setFlags(data);
        } catch (err) {
            setError(err.message || "Не удалось загрузить флаги");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadFlags();
    }, []);

    const groupedFlags = useMemo(() => groupFlagsByModule(flags), [flags]);

    return (
        <Page
            title="Флаги"
            subtitle="Permission flags are declared by the core and connected modules"
        >
            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            {loading ? (
                <LoadingLogo inline label="Загрузка флагов" />
            ) : (
                <div className="flag-groups-page">
                    {groupedFlags.map((group) => {
                        const colors = stringToHslColor(group.key);

                        return (
                            <div
                                key={group.key}
                                className="role-flag-group"
                                style={{
                                    borderColor: colors.border,
                                    background: colors.bodyBg,
                                }}
                            >
                                <div
                                    className="role-flag-group-toggle"
                                    style={{
                                        background: colors.headerBg,
                                        color: colors.title,
                                        cursor: "default",
                                    }}
                                >
                                    <span>{group.title}</span>
                                    <span>{group.items.length}</span>
                                </div>

                                <div
                                    className="role-flag-group-body"
                                    style={{
                                        background: colors.bodyBg,
                                        borderTopColor: colors.soft,
                                    }}
                                >
                                    {group.items.map((flag) => (
                                        <div key={flag.id} className="role-flag-item">
                                            <div className="role-flag-texts">
                                                <div className="role-flag-code">
                                                    {flag.code}
                                                </div>
                                                <div className="role-flag-description">
                                                    {flag.description || "Без описания"}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </Page>
    );
}