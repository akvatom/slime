import React from "react";

export function TabButton({ active = false, className = "", children, type = "button", ...props }) {
    return (
        <button
            type={type}
            className={`tab-button ${active ? "active" : ""} ${className}`.trim()}
            {...props}
        >
            {children}
        </button>
    );
}

export default function Tabs({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`tabs ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
