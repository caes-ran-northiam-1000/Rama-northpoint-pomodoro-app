import type { DayStat } from "../api";

interface Props {
  today: DayStat;
  week: DayStat[];
}

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function StatsPanel({ today, week }: Props) {
  const max = Math.max(60, ...week.map((d) => d.focusMinutes));
  const weekTotal = week.reduce((sum, d) => sum + d.focusMinutes, 0);
  const weekSessions = week.reduce((sum, d) => sum + d.sessions, 0);

  return (
    <main className="panel">
      <h2 className="panel-title">Focus stats</h2>

      <div className="stat-cards">
        <div className="stat-card">
          <span className="stat-label">Today</span>
          <span className="stat-value">{formatMinutes(today.focusMinutes)}</span>
          <span className="stat-sub">{today.sessions} sessions</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Last 7 days</span>
          <span className="stat-value">{formatMinutes(weekTotal)}</span>
          <span className="stat-sub">{weekSessions} sessions</span>
        </div>
      </div>

      <div className="chart" role="img" aria-label="Focus minutes per day for the last seven days">
        {week.map((d) => {
          const height = Math.max(4, (d.focusMinutes / max) * 100);
          const day = WEEKDAY.format(new Date(`${d.date}T12:00:00`));
          return (
            <div className="bar-col" key={d.date} title={`${d.date}: ${formatMinutes(d.focusMinutes)}`}>
              <span className="bar-value">{d.focusMinutes > 0 ? d.focusMinutes : ""}</span>
              <div className="bar-track">
                <div className="bar" style={{ height: `${height}%` }} />
              </div>
              <span className="bar-label">{day}</span>
            </div>
          );
        })}
      </div>
      <p className="small muted">Minutes of focus per day</p>
    </main>
  );
}
