import { useModalOwner, activeModalOwner } from "./modalScope";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { triggerSlimeSplash } from "./slimeSplash";
import { useI18n } from "../../app/i18n";
import { formatPickerDisplay } from "../i18n/locale.js";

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

// Position in viewport coordinates, independently of scrollable modal bodies.
function getMenuPosition(rect, naturalHeight, viewportWidth, viewportHeight, placement) {
    const margin = 12;
    const gap = 8;
    const width = Math.max(0, Math.min(356, viewportWidth - margin * 2));
    const maxHeight = Math.max(0, viewportHeight - margin * 2);
    const height = Math.min(naturalHeight, maxHeight);
    const above = rect.top - gap - margin;
    const below = viewportHeight - margin - rect.bottom - gap;
    const preferTop = placement === "top";
    const useTop = preferTop
        ? (above >= height || (below < height && above >= below))
        : (below < height && (above >= height || above > below));
    const desiredTop = useTop ? rect.top - gap - height : rect.bottom + gap;
    return {
        left: Math.max(margin, Math.min(rect.left, viewportWidth - margin - width)),
        top: Math.max(margin, Math.min(desiredTop, viewportHeight - margin - height)),
        width,
        maxHeight,
    };
}

export default function DateTimePicker({
    value,
    onChange,
    placeholder,
    disabled = false,
    className = "",
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-labelledby": labelledBy,
    defaultTime = "00:00",
    menuPlacement = "top",
    dateOnly = false,
}) {
    const modalOwner = useModalOwner();
    const { intlLocale, t } = useI18n();
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);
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
        if (disabled) setOpen(false);
    }, [disabled]);

    useLayoutEffect(() => {
        if (!open || disabled) return undefined;
        const anchor = triggerRef.current;
        const menu = menuRef.current;
        if (!anchor || !menu) return undefined;

        let frame = 0;
        let disposed = false;
        // Cache clipping ancestors: a portal must not outlive a scrolled-away trigger.
        const clippingAncestors = [];
        // A fixed modal is not clipped by the page's scroll containers outside it.
        // Only inspect clipping ancestors within the owning modal (or the page for a normal picker).
        const boundary = anchor.closest(".modal-backdrop") || document.body;
        for (let parent = anchor.parentElement; parent && parent !== boundary; parent = parent.parentElement) {
            const style = window.getComputedStyle(parent);
            if (/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
                clippingAncestors.push(parent);
            }
        }

        function positionMenu() {
            if (disposed) return;
            const rect = anchor.getBoundingClientRect();
            const viewportWidth = document.documentElement.clientWidth;
            const viewportHeight = document.documentElement.clientHeight;
            const hidden = !anchor.isConnected || !rect.width || !rect.height
                || rect.bottom <= 0 || rect.top >= viewportHeight
                || rect.right <= 0 || rect.left >= viewportWidth
                || anchor.closest(".modal-backdrop-out")
                || clippingAncestors.some((parent) => {
                    const bounds = parent.getBoundingClientRect();
                    return rect.bottom <= bounds.top || rect.top >= bounds.bottom
                        || rect.right <= bounds.left || rect.left >= bounds.right;
                });
            if (hidden) {
                setOpen(false);
                return;
            }
            const setPx = (key, value) => {
                const next = `${Math.round(value)}px`;
                if (menu.style[key] !== next) menu.style[key] = next;
            };
            setPx("width", Math.max(0, Math.min(356, viewportWidth - 24)));
            setPx("maxHeight", Math.max(0, viewportHeight - 24));
            const naturalHeight = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
            const position = getMenuPosition(rect, naturalHeight, viewportWidth, viewportHeight, menuPlacement);
            setPx("left", position.left);
            setPx("top", position.top);
            if (menu.style.visibility !== "visible") menu.style.visibility = "visible";
            // Track modal animation, layout shifts and scrolling while the picker is open.
            frame = window.requestAnimationFrame(positionMenu);
        }

        function handleOutside(event) {
            if (!rootRef.current?.contains(event.target) && !menu.contains(event.target)) {
                setOpen(false);
            }
        }
        function handleEscape(event) {
            if (!activeModalOwner(modalOwner) || event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            anchor.focus();
        }

        positionMenu();
        // Capture is needed because Modal stops bubbling mouse events.
        document.addEventListener("pointerdown", handleOutside, true);
        document.addEventListener("keydown", handleEscape, true);
        return () => {
            disposed = true;
            window.cancelAnimationFrame(frame);
            document.removeEventListener("pointerdown", handleOutside, true);
            document.removeEventListener("keydown", handleEscape, true);
        };
    }, [open, disabled, menuPlacement, modalOwner]);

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
        if (disabled) return;
        triggerRef.current?.focus();
        onChange?.("");
    }

    const displayValue = formatPickerDisplay(selectedDate, dateOnly, intlLocale);
    const displayPlaceholder = t(placeholder ?? (dateOnly ? "дд.мм.гггг" : "дд.мм.гггг --:--"));

    return (
        <div
            ref={rootRef}
            className={`datetime-picker ${open ? "datetime-picker-open" : ""} ${className}`.trim()}
        >
            <button
                ref={triggerRef}
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-labelledby={labelledBy}
                type="button"
                aria-expanded={open && !disabled}
                className={`datetime-picker-trigger slime-interactive ${displayValue && !disabled ? "has-clear" : ""}`.trim()}
                disabled={disabled}
                onPointerDown={triggerSlimeSplash}
                onClick={() => setOpen((prev) => !prev)}
            >
                <CalendarDays size={16} className="datetime-picker-leading-icon" />
                <span className={displayValue ? "datetime-picker-value" : "datetime-picker-placeholder"}>
                    {displayValue || displayPlaceholder}
                </span>
            </button>
            {displayValue && !disabled ? (
                <button type="button" className="datetime-picker-clear" aria-label={t("Очистить дату")} onClick={clearValue}>
                    <X size={14} aria-hidden="true" />
                </button>
            ) : null}

            {open && !disabled && createPortal(
                <div
                    ref={menuRef}
                    data-modal-owner={modalOwner || undefined} className="datetime-picker-menu datetime-picker-menu-portal"
                    style={{ visibility: "hidden" }}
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
                            {t(MONTHS[viewDate.getMonth()])} {viewDate.getFullYear()}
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
                            <span key={day}>{t(day)}</span>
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
                </div>,
                document.body,
            )}
        </div>
    );
}

DateTimePicker.fieldControl = true;
