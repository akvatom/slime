import React, { useEffect, useState } from "react";
import { BookOpenText, ExternalLink, RefreshCw, Search } from "lucide-react";
import Button from "./Button";
import TextInput from "./TextInput";
import "./KnowledgeSuggestions.css";
import { articleReadPath } from "../navigation/articleLinks";

function reasonLabel(reason) {
    if (reason === "taxonomy_and_text") return "Тема + текст";
    if (reason === "taxonomy") return "По теме";
    if (reason === "text") return "По тексту";
    return "Рекомендация";
}

export default function KnowledgeSuggestions({
    entityId,
    request,
    enabled = true,
    title = "База знаний",
    limit = 6,
    refreshKey = "",
    emptyText = "Подходящих опубликованных статей пока нет.",
}) {
    const [state, setState] = useState({ loading: false, available: false, items: [], error: "" });
    const [query, setQuery] = useState("");

    async function load(searchText = "") {
        if (!enabled || !entityId || typeof request !== "function") return;
        setState((prev) => ({ ...prev, loading: true, error: "" }));
        try {
            const data = await request(entityId, { q: searchText.trim(), limit });
            setState({
                loading: false,
                available: data?.available !== false,
                items: Array.isArray(data?.items) ? data.items : [],
                error: "",
            });
        } catch (error) {
            setState({
                loading: false,
                available: true,
                items: [],
                error: error?.message || "Не удалось загрузить рекомендации",
            });
        }
    }

    useEffect(() => {
        setQuery("");
        if (enabled && entityId) {
            setState({ loading: true, available: false, items: [], error: "" });
            load("");
        } else {
            setState({ loading: false, available: false, items: [], error: "" });
        }
        // request functions are module-level imports and intentionally stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entityId, enabled, refreshKey]);

    if (!enabled || !entityId || state.available === false) return null;

    function openArticle(item) {
        if (!item?.id || typeof window === "undefined") return;
        window.open(articleReadPath(item.id), "_blank", "noopener,noreferrer");
    }

    return <div className="knowledge-suggestions">
        <div className="knowledge-suggestions-head">
            <div><BookOpenText size={16} /><strong>{title}</strong></div>
            <Button type="button" variant="secondary" onClick={() => load(query)} disabled={state.loading} title="Обновить рекомендации">
                <RefreshCw size={14} />
            </Button>
        </div>
        <div className="knowledge-suggestions-search">
            <TextInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") load(query); }}
                placeholder="Поиск по базе знаний…"
            />
            <Button type="button" variant="secondary" onClick={() => load(query)} disabled={state.loading}>
                <Search size={14} />
            </Button>
        </div>
        {state.error ? <div className="knowledge-suggestions-error">{state.error}</div> : null}
        {state.loading && !state.items.length ? <div className="knowledge-suggestions-empty">Поиск статей…</div> : null}
        {!state.loading && !state.items.length && !state.error ? <div className="knowledge-suggestions-empty">{emptyText}</div> : null}
        <div className="knowledge-suggestions-list">
            {state.items.map((item) => <button type="button" key={item.id} className="knowledge-suggestion-card" onClick={() => openArticle(item)}>
                <span className="knowledge-suggestion-card-head">
                    <strong>{item.title}</strong>
                    <ExternalLink size={13} />
                </span>
                <span className="knowledge-suggestion-meta">
                    {item.space_name ? <span>{item.space_name}</span> : null}
                    <span>{reasonLabel(item.recommendation_reason)}</span>
                </span>
                {item.summary ? <span className="knowledge-suggestion-summary">{item.summary}</span> : null}
                {item.excerpt ? <span className="knowledge-suggestion-excerpt">{item.excerpt}</span> : null}
                {(item.taxonomy || []).length ? <span className="knowledge-suggestion-taxonomy">
                    {(item.taxonomy || []).map((row) => row.path_label).filter(Boolean).join(" · ")}
                </span> : null}
            </button>)}
        </div>
    </div>;
}
