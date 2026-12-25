//! JSON persistence for settings, preferences and focus history.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use chrono::{Duration, Local, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::timer::Settings;

const MAX_SESSIONS: usize = 20_000;

const THEMES: [&str; 3] = ["night", "light", "contrast"];
const AMBIENTS: [&str; 7] = ["off", "rain", "forest", "pad", "cafe", "white", "brown"];
const ACCENTS: [&str; 5] = ["teal", "purple", "orange", "pink", "blue"];

/// Aggregated focus for one local calendar day.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayStat {
    /// Local date formatted as YYYY-MM-DD.
    pub date: String,
    pub focus_minutes: u32,
    pub sessions: u32,
}

/// One completed focus session.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub date: String,
    pub task: String,
    pub minutes: u32,
    pub finished_at: String,
}

/// A task that can be selected for focus sessions.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub completed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskTotal {
    pub task: String,
    pub minutes: u32,
}

/// User preferences beyond the timer durations.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Preferences {
    pub notifications_enabled: bool,
    pub minimize_to_tray: bool,
    /// Hide the window to the tray when a focus session starts.
    pub quiet_focus: bool,
    /// Accelerator string, e.g. "CommandOrControl+Alt+P". Empty disables it.
    pub global_shortcut: String,
    pub daily_goal: u32,
    /// "night", "light" or "contrast".
    pub theme: String,
    pub reduced_motion: bool,
    /// "teal", "purple", "orange", "pink" or "blue".
    pub accent_color: String,
    /// "off", "rain", "forest", "pad", "cafe", "white" or "brown".
    pub ambient_sound: String,
    /// 0.0 to 1.0.
    pub ambient_volume: f32,
    pub ambient_during_breaks: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            notifications_enabled: true,
            minimize_to_tray: true,
            quiet_focus: false,
            global_shortcut: "CommandOrControl+Alt+P".to_string(),
            daily_goal: 4,
            theme: "night".to_string(),
            reduced_motion: false,
            accent_color: "teal".to_string(),
            ambient_sound: "off".to_string(),
            ambient_volume: 0.5,
            ambient_during_breaks: false,
        }
    }
}

impl Preferences {
    pub fn sanitized(mut self) -> Self {
        self.daily_goal = self.daily_goal.clamp(1, 20);
        self.ambient_volume = self.ambient_volume.clamp(0.0, 1.0);
        self.global_shortcut = self.global_shortcut.trim().to_string();
        if !THEMES.contains(&self.theme.as_str()) {
            self.theme = "night".to_string();
        }
        if !ACCENTS.contains(&self.accent_color.as_str()) {
            self.accent_color = "teal".to_string();
        }
        if !AMBIENTS.contains(&self.ambient_sound.as_str()) {
            self.ambient_sound = "off".to_string();
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Persisted {
    pub settings: Settings,
    pub prefs: Preferences,
    pub sessions: Vec<Session>,
    pub tasks: Vec<Task>,
    /// Daily totals saved by version 1.0, kept so history is not lost on upgrade.
    #[serde(rename = "stats")]
    pub legacy_days: Vec<DayStat>,
}

impl Default for Persisted {
    fn default() -> Self {
        Self {
            settings: Settings::default(),
            prefs: Preferences::default(),
            sessions: Vec::new(),
            tasks: Vec::new(),
            legacy_days: Vec::new(),
        }
    }
}

fn key(day: NaiveDate) -> String {
    day.format("%Y-%m-%d").to_string()
}

fn csv_escape(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

impl Persisted {
    pub fn load(path: &Path) -> Self {
        fs::read_to_string(path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Persisted>(&raw).ok())
            .map(|mut p| {
                p.settings = p.settings.sanitized();
                p.prefs = p.prefs.sanitized();
                p
            })
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        // Write to a temp file first so a crash mid-write cannot corrupt the data.
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| e.to_string())?;
        fs::rename(&tmp, path).map_err(|e| e.to_string())
    }

    pub fn record_focus(&mut self, minutes: u32, task: &str) {
        let now = Local::now();
        self.sessions.push(Session {
            date: key(now.date_naive()),
            task: task.trim().to_string(),
            minutes,
            finished_at: now.to_rfc3339(),
        });
        if self.sessions.len() > MAX_SESSIONS {
            let excess = self.sessions.len() - MAX_SESSIONS;
            self.sessions.drain(0..excess);
        }
    }

    fn day_map(&self) -> BTreeMap<String, DayStat> {
        let mut map: BTreeMap<String, DayStat> = BTreeMap::new();
        for day in &self.legacy_days {
            map.insert(day.date.clone(), day.clone());
        }
        for s in &self.sessions {
            let entry = map.entry(s.date.clone()).or_insert_with(|| DayStat {
                date: s.date.clone(),
                ..Default::default()
            });
            entry.focus_minutes += s.minutes;
            entry.sessions += 1;
        }
        map
    }

    /// The last `count` days, oldest first, with empty days filled in.
    fn days_back(&self, count: i64) -> Vec<DayStat> {
        let map = self.day_map();
        let today = Local::now().date_naive();
        (0..count)
            .rev()
            .map(|offset| {
                let k = key(today - Duration::days(offset));
                map.get(&k).cloned().unwrap_or_else(|| DayStat {
                    date: k,
                    ..Default::default()
                })
            })
            .collect()
    }

    pub fn today(&self) -> DayStat {
        self.days_back(1).pop().unwrap_or_default()
    }

    pub fn week(&self) -> Vec<DayStat> {
        self.days_back(7)
    }

    /// Twelve weeks of days for the activity heatmap.
    pub fn heatmap(&self) -> Vec<DayStat> {
        self.days_back(84)
    }

    /// Consecutive days, ending today or yesterday, that met the daily goal.
    pub fn streak(&self, goal: u32) -> u32 {
        let map = self.day_map();
        let met = |day: NaiveDate| map.get(&key(day)).is_some_and(|s| s.sessions >= goal);
        let mut day = Local::now().date_naive();
        if !met(day) {
            // Today is still in progress, so count from yesterday.
            day -= Duration::days(1);
        }
        let mut count = 0;
        while met(day) {
            count += 1;
            day -= Duration::days(1);
        }
        count
    }

    pub fn task_totals(&self, days: i64, limit: usize) -> Vec<TaskTotal> {
        let since = key(Local::now().date_naive() - Duration::days(days - 1));
        let mut totals: BTreeMap<String, u32> = BTreeMap::new();
        for s in self.sessions.iter().filter(|s| s.date >= since) {
            *totals.entry(s.task.clone()).or_insert(0) += s.minutes;
        }
        let mut list: Vec<TaskTotal> = totals
            .into_iter()
            .map(|(task, minutes)| TaskTotal { task, minutes })
            .collect();
        list.sort_by(|a, b| b.minutes.cmp(&a.minutes).then_with(|| a.task.cmp(&b.task)));
        list.truncate(limit);
        list
    }

    pub fn export(&self, format: &str) -> Result<String, String> {
        match format {
            "json" => serde_json::to_string_pretty(&self.sessions).map_err(|e| e.to_string()),
            "csv" => {
                let mut out = String::from("date,finished_at,task,minutes\n");
                for s in &self.sessions {
                    out.push_str(&format!(
                        "{},{},{},{}\n",
                        s.date,
                        s.finished_at,
                        csv_escape(&s.task),
                        s.minutes
                    ));
                }
                Ok(out)
            }
            other => Err(format!("unsupported export format: {other}")),
        }
    }

    pub fn add_task(&mut self, title: String) -> Task {
        let id = uuid::Uuid::new_v4().to_string();
        let task = Task {
            id: id.clone(),
            title: title.trim().to_string(),
            created_at: Local::now().to_rfc3339(),
            completed: false,
        };
        self.tasks.push(task.clone());
        task
    }

    pub fn update_task(&mut self, id: String, title: String) -> Option<Task> {
        if let Some(task) = self.tasks.iter_mut().find(|t| t.id == id) {
            task.title = title.trim().to_string();
            Some(task.clone())
        } else {
            None
        }
    }

    pub fn delete_task(&mut self, id: String) -> bool {
        if let Some(pos) = self.tasks.iter().position(|t| t.id == id) {
            self.tasks.remove(pos);
            true
        } else {
            false
        }
    }

    pub fn toggle_task(&mut self, id: String) -> Option<Task> {
        if let Some(task) = self.tasks.iter_mut().find(|t| t.id == id) {
            task.completed = !task.completed;
            Some(task.clone())
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_escapes_commas_and_quotes() {
        assert_eq!(csv_escape("a,b"), "\"a,b\"");
        assert_eq!(csv_escape("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_escape("plain"), "plain");
    }

    #[test]
    fn streak_and_task_totals() {
        let mut p = Persisted::default();
        for _ in 0..4 {
            p.record_focus(25, "Thesis");
        }
        assert_eq!(p.streak(4), 1);
        assert_eq!(p.streak(5), 0);
        assert_eq!(p.task_totals(30, 5)[0].minutes, 100);
    }

    #[test]
    fn preferences_are_sanitized() {
        let p = Preferences {
            daily_goal: 0,
            theme: "neon".into(),
            accent_color: "yellow".into(),
            ambient_sound: "thunder".into(),
            ambient_volume: 3.0,
            ..Preferences::default()
        }
        .sanitized();
        assert_eq!(p.daily_goal, 1);
        assert_eq!(p.theme, "night");
        assert_eq!(p.accent_color, "teal");
        assert_eq!(p.ambient_sound, "off");
        assert_eq!(p.ambient_volume, 1.0);
    }
}
