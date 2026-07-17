import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";

export default function ServerErrorPage() {
    return (
        <div className="error-page">
            <div className="error-card">
                <div className="error-code">500</div>
                <h1>Ошибка сервера</h1>
                <p>Что-то пошло не так. Попробуйте обновить страницу.</p>

                <div className="actions">
                    <Button onClick={() => window.location.reload()}>
                        Обновить
                    </Button>

                    <Link to="/">
                        <Button variant="secondary">На главную</Button>
                    </Link>
                </div>
            </div>
        </div>
    );
}