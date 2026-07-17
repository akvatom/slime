import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";

export default function NotFoundPage() {
    return (
        <div className="error-page">
            <div className="error-card">
                <div className="error-code">404</div>
                <h1>Страница не найдена</h1>
                <p>Такой страницы нет или она была перемещена.</p>

                <div className="actions">
                    <Link to="/">
                        <Button>На главную</Button>
                    </Link>
                </div>
            </div>
        </div>
    );
}