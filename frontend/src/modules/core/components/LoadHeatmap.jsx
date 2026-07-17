import React, { useMemo } from "react";

function getIntensity(value, max) {
    if (!max || value <= 0) return 0;
    return Math.min(1, value / max);
}

export default function LoadHeatmap({ data }) {
    const { days, max, matrix } = useMemo(() => {
        const uniqueDays = [...new Set(data.map((item) => item.day))];

        const map = new Map();
        data.forEach((item) => {
            map.set(`${item.day}:${item.hour}`, item.total);
        });

        const maxValue = data.reduce((acc, item) => Math.max(acc, item.total), 0);

        return {
            days: uniqueDays,
            max: maxValue,
            matrix: map,
        };
    }, [data]);

    return (
        <div className="heatmap-wrap">
            <div className="heatmap-hours">
                <div />
                {Array.from({ length: 24 }).map((_, hour) => (
                    <div key={hour} className="heatmap-hour">
                        {hour}
                    </div>
                ))}
            </div>

            {days.map((day) => (
                <div key={day} className="heatmap-row">
                    <div className="heatmap-day">{day}</div>

                    {Array.from({ length: 24 }).map((_, hour) => {
                        const value = matrix.get(`${day}:${hour}`) || 0;
                        const intensity = getIntensity(value, max);

                        return (
                            <div
                                key={`${day}-${hour}`}
                                className="heatmap-cell"
                                title={`${day} ${hour}:00 — ${value} requests`}
                                style={{
                                    opacity: 0.18 + intensity * 0.82,
                                }}
                            >
                                {value || ""}
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}