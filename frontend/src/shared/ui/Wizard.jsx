import React from "react";

function Wrapper({ as: Component = "div", baseClassName, className = "", children, ...props }) {
    return (
        <Component className={`${baseClassName} ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}

export function WizardShell(props) {
    return <Wrapper baseClassName="wizard-shell" {...props} />;
}

export function WizardPanel(props) {
    return <Wrapper baseClassName="wizard-panel" {...props} />;
}

export function WizardSteps(props) {
    return <Wrapper baseClassName="wizard-steps" {...props} />;
}

export function WizardActions(props) {
    return <Wrapper baseClassName="wizard-actions" {...props} />;
}

export function WizardStep({ active = false, className = "", children, ...props }) {
    return (
        <div className={`wizard-step ${active ? "wizard-step-active" : ""} ${className}`.trim()} {...props}>
            {children}
        </div>
    );
}
