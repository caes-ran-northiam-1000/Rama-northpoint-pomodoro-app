//! Lightweight JSON persistence for settings and daily focus statistics.

use std::fs;
use std::path::Path;

use chrono::{Duration, Local, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::timer::Settings;

/// Keep roughly one year of history.
const MAX_DAYS_KEPT: usize = 366;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayStat {
    /// Local date formatted as YYYY-MM-DD.
    pub date: String,
    pub focus_minutes: u32,
    pub sessions: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Persisted {
    pub settings: Settings,
    pub stats: Vec<DayStat>,
}

impl Default for Persisted {
    fn default() -> Self {
        Self {
            settings: Settings::default(),
            stats: Vec::new(),
        }
    }
}

fn today_key() -> String {
    Local::now().date_naive().format("%Y-%m-%d").to_string()
}

impl Persisted {
    pub fn load(path: &Path) -> Self {
        fs::read_to_string(path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Persisted>(&raw).ok())
            .map(|mut p| {
                p.settings = p.settings.sanitized();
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

    pub fn record_focus(&mut self, minutes: u32) {
        let key = today_key();
        match self.stats.iter_mut().find(|d| d.date == key) {
            Some(day) => {
                day.focus_minutes += minutes;
                day.sessions += 1;
            }
            None => self.stats.push(DayStat {
                date: key,
                focus_minutes: minutes,
                sessions: 1,
            }),
        }
        self.stats.sort_by(|a, b| a.date.cmp(&b.date));
        if self.stats.len() > MAX_DAYS_KEPT {
            let excess = self.stats.len() - MAX_DAYS_KEPT;
            self.stats.drain(0..excess);
        }
    }

    pub fn today(&self) -> DayStat {
        let key = today_key();
        self.stats
            .iter()
            .find(|d| d.date == key)
            .cloned()
            .unwrap_or(DayStat {
                date: key,
                ..Default::default()
            })
    }

    /// The last seven days, oldest first, with empty days filled in.
    pub fn week(&self) -> Vec<DayStat> {
        let today = Local::now().date_naive();
        (0..7)
            .rev()
            .map(|offset| {
                let day: NaiveDate = today - Duration::days(offset);
                let key = day.format("%Y-%m-%d").to_string();
                self.stats
                    .iter()
                    .find(|d| d.date == key)
                    .cloned()
                    .unwrap_or(DayStat {
                        date: key,
                        ..Default::default()
                    })
            })
            .collect()
    }
}
