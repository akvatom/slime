import { useEffect, useRef } from "react";

const CREDIT_KEY = Object.freeze([19, 43, 7, 61, 29, 47, 11]);
const CREDIT_DATA = Object.freeze({
    role: Object.freeze([89, 118, 123, 64, 113, 88, 113, 78, 87]),
    name: Object.freeze([89, 114, 73, 98, 70, 123, 96, 110, 61, 79, 102, 70, 92]),
    handle: Object.freeze([126, 100, 91, 124, 75, 108, 74, 83]),
});

function decodeCredit(values) {
    return [...values]
        .reverse()
        .map((value, index) => String.fromCodePoint(value ^ CREDIT_KEY[index % CREDIT_KEY.length]))
        .join("");
}

function readThemeColor(name, fallback) {
    const value = window
        .getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim();

    return value || fallback;
}

export default function DeveloperCreditsCanvas() {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;

        const context = canvas.getContext("2d");
        if (!context) return undefined;

        function draw() {
            const bounds = canvas.getBoundingClientRect();
            const width = Math.max(240, Math.floor(bounds.width));
            const height = 72;
            const ratio = Math.max(1, window.devicePixelRatio || 1);
            const canvasStyles = window.getComputedStyle(canvas);
            const fontFamily = canvasStyles.fontFamily || "system-ui, sans-serif";

            canvas.width = Math.floor(width * ratio);
            canvas.height = Math.floor(height * ratio);
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.clearRect(0, 0, width, height);
            context.textBaseline = "top";

            context.fillStyle = readThemeColor("--text-on-dark-soft", "#aeb7c5");
            context.font = `500 13px ${fontFamily}`;
            context.fillText(decodeCredit(CREDIT_DATA.role), 0, 0);

            context.fillStyle = readThemeColor("--text-on-dark", "#ffffff");
            context.font = `700 18px ${fontFamily}`;
            context.fillText(decodeCredit(CREDIT_DATA.name), 0, 22);

            context.fillStyle = readThemeColor("--text-on-dark-soft", "#aeb7c5");
            context.font = `500 12px ${fontFamily}`;
            context.fillText(decodeCredit(CREDIT_DATA.handle), 0, 50);
        }

        draw();

        const resizeObserver = new ResizeObserver(draw);
        resizeObserver.observe(canvas);

        const themeObserver = new MutationObserver(draw);
        themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class", "style", "data-theme"],
        });

        return () => {
            resizeObserver.disconnect();
            themeObserver.disconnect();
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            className="developer-credits-canvas"
            role="img"
            aria-label="Сведения об авторе ядра"
        />
    );
}
