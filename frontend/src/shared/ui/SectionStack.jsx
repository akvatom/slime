import React from "react";

export default function SectionStack({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`section-stack ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
