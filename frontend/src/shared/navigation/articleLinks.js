export function articleReadPath(id) {
    if (!/^[1-9]\d*$/.test(String(id))) throw new Error("Invalid article ID");
    return `/knowledge/read?article_id=${id}`;
}

// Return only to the exact local article route, never a caller-provided URL.
export function articleLoginTarget(value) {
    const match = String(value || "").match(/^\/knowledge\/read\?article_id=([1-9]\d*)$/);
    return match ? articleReadPath(match[1]) : "/";
}

export async function copyArticleLink(id) {
    const link = new URL(articleReadPath(id), window.location.origin).href;
    if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(link); return; } catch { /* Fallback for restricted clipboard contexts. */ }
    }
    const input = document.createElement("textarea");
    const focused = document.activeElement;
    input.value = link;
    input.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(input);
    try {
        input.select();
        if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
    } finally {
        input.remove();
        focused?.focus();
    }
}
