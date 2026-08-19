import React from "react";

export function TableActions({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`table-actions ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}

export default function Table({ className = "", children, ...props }) {
    return (
        <table className={`table ${className}`.trim()} {...props}>
            {children}
        </table>
    );
}
