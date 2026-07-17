import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";

export default function ForbiddenPage() {
    return (
        <div className="error-page">
            <div className="error-card">
                <div className="error-code">403</div>
                <h1>Нет доступа</h1>
                <p>У вашей роли нет прав для просмотра этой страницы.</p>

                <div className="actions">
                    <Link to="/">
                        <Button>На главную</Button>
                    </Link>
                </div>
            </div>
        </div>
    );
}