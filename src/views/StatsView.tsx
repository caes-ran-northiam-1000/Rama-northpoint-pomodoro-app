import { useState } from "react";
import type { DayStat, FullState } from "../api";

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const MONTH_DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const MONTH_NAME = new Intl.DateTimeFormat(undefined, { month: "long" });

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function localDate(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

type Period = "week" | "month";

interface Props {
  data: FullState;
  onExport: (format: "csv" | "json") => void;
}

export function StatsView({ data, onExport }: Props) {
  const { today, week, heatmap, streak, taskTotals, prefs } = data;
  const [period, setPeriod] = useState<Period>("week");

  const max = Math.max(60, ...week.map((d) => d.focusMinutes));
  const weekMinutes = week.reduce((sum, d) => sum + d.focusMinutes, 0);
  const weekSessions = week.reduce((sum, d) => sum + d.sessions, 0);
  const maxTask = Math.max(1, ...taskTotals.map((t) => t.minutes));

  // Calculate monthly stats (last 30 days)
  const month = heatmap.slice(-30);
  const monthMinutes = month.reduce((sum, d) => sum + d.focusMinutes, 0);
  const monthSessions = month.reduce((sum, d) => sum + d.sessions, 0);
  const maxMonth = Math.max(60, ...month.map((d) => d.focusMinutes));

  // Trend calculation (compare last 7 days to previous 7 days)
  const currentWeek = week.slice(-7);
  const previousWeek = heatmap.slice(-14, -7);
  const currentWeekMinutes = currentWeek.reduce((sum, d) => sum + d.focusMinutes, 0);
  const previousWeekMinutes = previousWeek.reduce((sum, d) => sum + d.focusMinutes, 0);
  const trend = previousWeekMinutes > 0
    ? ((currentWeekMinutes - previousWeekMinutes) / previousWeekMinutes) * 100
    : 0;

  const displayData = period === "week" ? week : month;
  const displayMax = period === "week" ? max : maxMonth;
  const displayMinutes = period === "week" ? weekMinutes : monthMinutes;
  const displaySessions = period === "week" ? weekSessions : monthSessions;

  // Heatmap cells: pad the front so the first column starts on Sunday.
  const leading = heatmap.length ? localDate(heatmap[0].date).getDay() : 0;
  const cells: Array<DayStat | null> = [...Array.from({ length: leading }, () => null), ...heatmap];

  const level = (d: DayStat | null): number => {
    if (!d || d.sessions === 0) return 0;
    if (d.sessions >= prefs.dailyGoal) return 4;
    return Math.max(1, Math.min(3, Math.ceil((d.sessions / prefs.dailyGoal) * 3)));
  };

  return (
    <main className="panel stats-panel">
      <h2 className="panel-title">Focus stats</h2>

      <div className="stat-cards">
        <div className="stat-card">
          <span className="stat-label">Today</span>
          <span className="stat-value">{formatMinutes(today.focusMinutes)}</span>
          <span className="stat-sub">{today.sessions} sessions</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Streak</span>
          <span className="stat-value">
            {streak} {streak === 1 ? "day" : "days"}
          </span>
          <span className="stat-sub">at {prefs.dailyGoal}+ sessions a day</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            {period === "week" ? "Last 7 days" : "Last 30 days"}
          </span>
          <span className="stat-value">{formatMinutes(displayMinutes)}</span>
          <span className="stat-sub">{displaySessions} sessions</span>
          {period === "week" && previousWeekMinutes > 0 && (
            <span className={`stat-trend ${trend >= 0 ? "up" : "down"}`}>
              {trend >= 0 ? "↑" : "↓"} {Math.abs(Math.round(trend))}% vs previous week
            </span>
          )}
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            {period === "week" ? "This week" : "This month"}
          </h3>
          <div className="toggle-group">
            <button
              className={`toggle-btn ${period === "week" ? "active" : ""}`}
              onClick={() => setPeriod("week")}
            >
              Week
            </button>
            <button
              className={`toggle-btn ${period === "month" ? "active" : ""}`}
              onClick={() => setPeriod("month")}
            >
              Month
            </button>
          </div>
        </div>
        <div className="chart" role="img" aria-label={`Focus minutes per day for the last ${period === "week" ? "seven" : "thirty"} days`}>
          {displayData.map((d) => {
            const height = Math.max(4, (d.focusMinutes / displayMax) * 100);
            const label = period === "week"
              ? WEEKDAY.format(localDate(d.date))
              : MONTH_DAY.format(localDate(d.date));
            return (
              <div className="bar-col" key={d.date} title={`${d.date}: ${formatMinutes(d.focusMinutes)}`}>
                <span className="bar-value">{d.focusMinutes > 0 ? d.focusMinutes : ""}</span>
                <div className="bar-track">
                  <div className="bar" style={{ height: `${height}%` }} />
                </div>
                <span className="bar-label">{label}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">Activity, last 12 weeks</h3>
        <div className="heatmap" role="img" aria-label="Daily focus activity heatmap">
          {cells.map((d, i) =>
            d ? (
              <span
                key={d.date}
                className={`hm-cell level-${level(d)}`}
                title={`${MONTH_DAY.format(localDate(d.date))}: ${d.sessions} sessions`}
              />
            ) : (
              <span key={`pad-${i}`} className="hm-cell pad" />
            ),
          )}
        </div>
        <div className="heatmap-legend small muted">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={`hm-cell level-${l}`} />
          ))}
          More
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">Time by task, last 30 days</h3>
        {taskTotals.length === 0 ? (
          <p className="small muted">Name a task on the timer and finish a session to see it here.</p>
        ) : (
          <ul className="task-list">
            {taskTotals.map((t) => (
              <li key={t.task || "__none"}>
                <div className="task-row">
                  <span className="task-name">{t.task || "Unlabelled"}</span>
                  <span className="tabular">{formatMinutes(t.minutes)}</span>
                </div>
                <div className="task-bar">
                  <div style={{ width: `${(t.minutes / maxTask) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card export-card">
        <h3 className="card-title">Export history</h3>
        <p className="small muted">Saved to your app data folder. Includes every session with its task.</p>
        <div className="row-actions">
          <button className="btn ghost" onClick={() => onExport("csv")}>
            Export CSV
          </button>
          <button className="btn ghost" onClick={() => onExport("json")}>
            Export JSON
          </button>
        </div>
      </section>
    </main>
  );
}
