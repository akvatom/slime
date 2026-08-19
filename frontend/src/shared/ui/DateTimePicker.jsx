import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { triggerSlimeSplash } from "./slimeSplash";

const MONTHS = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
];

const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function pad(value) {
    return String(value).padStart(2, "0");
}

function parseDateTime(value) {
    if (!value) return null;

    const match = String(value)
        .trim()
        .replace(" ", "T")
        .match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);

    if (!match) return null;

    const [, year, month, day, hour = "00", minute = "00"] = match;
    const date = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        0,
        0,
    );

    if (Number.isNaN(date.getTime())) return null;

    return date;
}

function formatDateOnlyValue(date) {
    if (!date) return "";

    return [
        date.getFullYear(),
        pad(date.getMonth() + 1),
        pad(date.getDate()),
    ].join("-");
}

function formatDateTimeValue(date) {
    if (!date) return "";

    return [
        date.getFullYear(),
        pad(date.getMonth() + 1),
        pad(date.getDate()),
    ].join("-") + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDisplay(date, dateOnly = false) {
    if (!date) return "";

    const dateValue = `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
    return dateOnly ? dateValue : `${dateValue} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getCalendarDays(viewDate) {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDate = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leading = (firstDate.getDay() + 6) % 7;
    const cells = [];

    for (let index = 0; index < leading; index += 1) {
        cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
        cells.push(day);
    }

    while (cells.length % 7 !== 0) {
        cells.push(null);
    }

    return cells;
}

function normalizeHour(value) {
    const number = Number(value);

    if (Number.isNaN(number)) return "00";

    return pad(Math.min(23, Math.max(0, number)));
}

function normalizeMinute(value) {
    const number = Number(value);

    if (Number.isNaN(number)) return "00";

    return pad(Math.min(59, Math.max(0, number)));
}

export default function DateTimePicker({
    value,
    onChange,
    placeholder = "дд.мм.гггг --:--",
    disabled = false,
    className = "",
    defaultTime = "00:00",
    menuPlacement = "top",
    dateOnly = false,
}) {
    const rootRef = useRef(null);
    const selectedDate = useMemo(() => parseDateTime(value), [value]);
    const [open, setOpen] = useState(false);
    const [viewDate, setViewDate] = useState(() => selectedDate || new Date());

    const defaultTimeParts = defaultTime.split(":");
    const hour = selectedDate ? pad(selectedDate.getHours()) : normalizeHour(defaultTimeParts[0]);
    const minute = selectedDate ? pad(selectedDate.getMinutes()) : normalizeMinute(defaultTimeParts[1]);
    const days = useMemo(() => getCalendarDays(viewDate), [viewDate]);

    useEffect(() => {
        if (selectedDate) {
            setViewDate(selectedDate);
        }
    }, [selectedDate]);

    useEffect(() => {
        if (!open) return undefined;

        function handleDocumentClick(event) {
            if (!rootRef.current?.contains(event.target)) {
                setOpen(false);
            }
        }

        function handleEscape(event) {
            if (event.key === "Escape") {
                setOpen(false);
            }
        }

        document.addEventListener("mousedown", handleDocumentClick);
        document.addEventListener("keydown", handleEscape);

        return () => {
            document.removeEventListener("mousedown", handleDocumentClick);
            document.removeEventListener("keydown", handleEscape);
        };
    }, [open]);

    function commitDate(nextDate, shouldClose = false) {
        onChange?.(dateOnly ? formatDateOnlyValue(nextDate) : formatDateTimeValue(nextDate));

        if (shouldClose) {
            setOpen(false);
        }
    }

    function getWorkingDate() {
        const baseDate = selectedDate || viewDate || new Date();
        return new Date(
            baseDate.getFullYear(),
            baseDate.getMonth(),
            baseDate.getDate(),
            Number(hour),
            Number(minute),
            0,
            0,
        );
    }

    function selectDay(day) {
        const nextDate = new Date(
            viewDate.getFullYear(),
            viewDate.getMonth(),
            day,
            Number(hour),
            Number(minute),
            0,
            0,
        );

        commitDate(nextDate);
    }

    function changeMonth(direction) {
        setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + direction, 1));
    }

    function changeHour(event) {
        const next = getWorkingDate();
        next.setHours(Number(normalizeHour(event.target.value)));
        commitDate(next);
    }

    function changeMinute(event) {
        const next = getWorkingDate();
        next.setMinutes(Number(normalizeMinute(event.target.value)));
        commitDate(next);
    }

    function setToday() {
        const now = new Date();
        const next = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
            Number(hour),
            Number(minute),
            0,
            0,
        );

        setViewDate(next);
        commitDate(next);
    }

    function clearValue(event) {
        event.stopPropagation();
        onChange?.("");
    }

    const displayValue = formatDisplay(selectedDate, dateOnly);

    return (
        <div
            ref={rootRef}
            className={`datetime-picker ${open ? "datetime-picker-open" : ""} ${className}`.trim()}
        >
            <button
                type="button"
                className="datetime-picker-trigger slime-interactive"
                disabled={disabled}
                onPointerDown={triggerSlimeSplash}
                onClick={() => setOpen((prev) => !prev)}
            >
                <CalendarDays size={16} className="datetime-picker-leading-icon" />
                <span className={displayValue ? "datetime-picker-value" : "datetime-picker-placeholder"}>
                    {displayValue || placeholder}
                </span>
                {displayValue ? (
                    <span
                        className="datetime-picker-clear"
                        role="button"
                        tabIndex={0}
                        onClick={clearValue}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                clearValue(event);
                            }
                        }}
                    >
                        <X size={14} />
                    </span>
                ) : null}
            </button>

            {open && (
                <div
                    className={[
                        "datetime-picker-menu",
                        menuPlacement === "top" ? "datetime-picker-menu-up" : "datetime-picker-menu-down",
                    ].join(" ")}
                >
                    <div className="datetime-picker-header">
                        <button
                            type="button"
                            className="datetime-picker-icon-button slime-interactive"
                            onPointerDown={triggerSlimeSplash}
                            onClick={() => changeMonth(-1)}
                            aria-label="Предыдущий месяц"
                        >
                            <ChevronLeft size={16} />
                        </button>

                        <div className="datetime-picker-title">
                            {MONTHS[viewDate.getMonth()]} {viewDate.getFullYear()}
                        </div>

                        <button
                            type="button"
                            className="datetime-picker-icon-button slime-interactive"
                            onPointerDown={triggerSlimeSplash}
                            onClick={() => changeMonth(1)}
                            aria-label="Следующий месяц"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>

                    <div className="datetime-picker-weekdays">
                        {WEEK_DAYS.map((day) => (
                            <span key={day}>{day}</span>
                        ))}
                    </div>

                    <div className="datetime-picker-days">
                        {days.map((day, index) => {
                            if (!day) {
                                return <span key={`empty-${index}`} className="datetime-picker-day-empty" />;
                            }

                            const active = selectedDate
                                && selectedDate.getFullYear() === viewDate.getFullYear()
                                && selectedDate.getMonth() === viewDate.getMonth()
                                && selectedDate.getDate() === day;
                            const today = new Date();
                            const isToday = today.getFullYear() === viewDate.getFullYear()
                                && today.getMonth() === viewDate.getMonth()
                                && today.getDate() === day;

                            return (
                                <button
                                    key={day}
                                    type="button"
                                    className={`datetime-picker-day slime-interactive ${active ? "active" : ""} ${isToday ? "today" : ""}`.trim()}
                                    onPointerDown={triggerSlimeSplash}
                                    onClick={() => selectDay(day)}
                                >
                                    {day}
                                </button>
                            );
                        })}
                    </div>

                    {!dateOnly && (
                        <div className="datetime-picker-time-row">
                            <div className="datetime-picker-time-label">
                                <Clock size={15} />
                                Время
                            </div>

                            <div className="datetime-picker-time-controls">
                                <input
                                    type="number"
                                    min="0"
                                    max="23"
                                    value={hour}
                                    onChange={changeHour}
                                    aria-label="Часы"
                                />
                                <span>:</span>
                                <input
                                    type="number"
                                    min="0"
                                    max="59"
                                    value={minute}
                                    onChange={changeMinute}
                                    aria-label="Минуты"
                                />
                            </div>
                        </div>
                    )}

                    <div className="datetime-picker-actions">
                        <button
                            type="button"
                            className="datetime-picker-action slime-interactive"
                            onPointerDown={triggerSlimeSplash}
                            onClick={setToday}
                        >
                            Сегодня
                        </button>

                        <button
                            type="button"
                            className="datetime-picker-action datetime-picker-action-primary slime-interactive"
                            onPointerDown={triggerSlimeSplash}
                            onClick={() => commitDate(getWorkingDate(), true)}
                        >
                            <Check size={15} />
                            Готово
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
