import React, { useId } from "react";

export default function SlimeLogo({ className = "", title, ...props }) {
    const rawId = useId().replace(/:/g, "");
    const bodyGradientId = `slime-logo-body-${rawId}`;
    const glowGradientId = `slime-logo-glow-${rawId}`;
    const shineGradientId = `slime-logo-shine-${rawId}`;

    const classes = ["slime-logo-svg", className].filter(Boolean).join(" ");
    const ariaProps = title
        ? { role: "img", "aria-label": title }
        : { "aria-hidden": "true", focusable: "false" };

    return (
        <svg
            className={classes}
            viewBox="0 0 96 88"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            {...ariaProps}
            {...props}
        >
            {title ? <title>{title}</title> : null}
            <defs>
                <linearGradient id={bodyGradientId} x1="18" y1="9" x2="78" y2="82" gradientUnits="userSpaceOnUse">
                    <stop offset="0" className="slime-logo-stop-soft" />
                    <stop offset="0.48" className="slime-logo-stop-main" />
                    <stop offset="1" className="slime-logo-stop-deep" />
                </linearGradient>
                <radialGradient id={glowGradientId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(31 22) rotate(55) scale(45 54)">
                    <stop offset="0" stopColor="white" stopOpacity="0.76" />
                    <stop offset="0.36" stopColor="white" stopOpacity="0.24" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={shineGradientId} x1="20" y1="18" x2="66" y2="58" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="white" stopOpacity="0" />
                    <stop offset="0.52" stopColor="white" stopOpacity="0.72" />
                    <stop offset="1" stopColor="white" stopOpacity="0" />
                </linearGradient>
            </defs>

            <g className="slime-logo-blob-wrap">
                <path
                    className="slime-logo-blob"
                    d="M48.4 9.5C61.6 9.5 73.7 15.2 78.6 25.8C82.1 33.5 88.8 38.1 88.8 49.2C88.8 68.5 72.1 80.8 48.2 80.8C24.2 80.8 7.2 68.5 7.2 49.2C7.2 38.1 13.9 33.5 17.4 25.8C22.5 15.2 35.1 9.5 48.4 9.5Z"
                    fill={`url(#${bodyGradientId})`}
                />
                <path
                    className="slime-logo-glow"
                    d="M48.4 9.5C61.6 9.5 73.7 15.2 78.6 25.8C82.1 33.5 88.8 38.1 88.8 49.2C88.8 68.5 72.1 80.8 48.2 80.8C24.2 80.8 7.2 68.5 7.2 49.2C7.2 38.1 13.9 33.5 17.4 25.8C22.5 15.2 35.1 9.5 48.4 9.5Z"
                    fill={`url(#${glowGradientId})`}
                />
                <path
                    className="slime-logo-surface"
                    d="M20.8 46.2C24.6 57.9 35.4 64.9 49.5 64.9C64.8 64.9 75 56.9 77.9 45.4C80.2 56.8 69.8 72.8 48.3 72.8C26.9 72.8 15.2 58.6 20.8 46.2Z"
                    fill="currentColor"
                    opacity="0.24"
                />
                <ellipse
                    className="slime-logo-highlight"
                    cx="32.5"
                    cy="26"
                    rx="10.5"
                    ry="6.2"
                    fill="white"
                    fillOpacity="0.76"
                    transform="rotate(-25 32.5 26)"
                />
                <path
                    className="slime-logo-shine"
                    d="M12 23C31.2 4.8 68.6 5.7 83.4 32.1"
                    stroke={`url(#${shineGradientId})`}
                    strokeWidth="8"
                    strokeLinecap="round"
                    opacity="0.55"
                />
            </g>
        </svg>
    );
}
