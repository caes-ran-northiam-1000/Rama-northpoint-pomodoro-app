//! Pure timer state machine. No threads, no I/O: the ticker in `lib.rs`
//! calls `tick()` once per second and this module decides what happens next.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Work,
    ShortBreak,
    LongBreak,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Idle,
    Running,
    Paused,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub work_minutes: u32,
    pub short_break_minutes: u32,
    pub long_break_minutes: u32,
    /// A long break follows every N completed focus sessions.
    pub long_break_interval: u32,
    pub auto_start_breaks: bool,
    pub auto_start_work: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            work_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            long_break_interval: 4,
            auto_start_breaks: false,
            auto_start_work: false,
        }
    }
}

impl Settings {
    /// Clamp every field into a sane range so bad input can never break the timer.
    pub fn sanitized(mut self) -> Self {
        self.work_minutes = self.work_minutes.clamp(1, 600);
        self.short_break_minutes = self.short_break_minutes.clamp(1, 60);
        self.long_break_minutes = self.long_break_minutes.clamp(1, 120);
        self.long_break_interval = self.long_break_interval.clamp(1, 12);
        self
    }

    fn seconds_for(&self, phase: Phase) -> u32 {
        match phase {
            Phase::Work => self.work_minutes * 60,
            Phase::ShortBreak => self.short_break_minutes * 60,
            Phase::LongBreak => self.long_break_minutes * 60,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub phase: Phase,
    pub status: Status,
    pub remaining_secs: u32,
    pub total_secs: u32,
    /// Completed focus sessions in the current set (0..interval).
    pub completed_in_set: u32,
    pub interval: u32,
}

/// Emitted to the frontend whenever a phase ends.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Transition {
    pub finished: Phase,
    pub next: Phase,
    pub status: Status,
    pub completed_focus: bool,
    pub focus_minutes: u32,
}

pub struct Engine {
    phase: Phase,
    status: Status,
    remaining: u32,
    /// Total completed focus sessions since the app was first used this run.
    cycle: u32,
    settings: Settings,
}

impl Engine {
    pub fn new(settings: Settings) -> Self {
        let settings = settings.sanitized();
        Self {
            phase: Phase::Work,
            status: Status::Idle,
            remaining: settings.seconds_for(Phase::Work),
            cycle: 0,
            settings,
        }
    }

    fn total(&self) -> u32 {
        self.settings.seconds_for(self.phase)
    }

    pub fn snapshot(&self) -> Snapshot {
        let interval = self.settings.long_break_interval;
        Snapshot {
            phase: self.phase,
            status: self.status,
            remaining_secs: self.remaining,
            total_secs: self.total(),
            completed_in_set: self.cycle % interval,
            interval,
        }
    }

    pub fn start(&mut self) {
        if self.status != Status::Running {
            self.status = Status::Running;
        }
    }

    pub fn pause(&mut self) {
        if self.status == Status::Running {
            self.status = Status::Paused;
        }
    }

    pub fn reset(&mut self) {
        self.status = Status::Idle;
        self.remaining = self.total();
    }

    /// Skip the current phase without counting focus time.
    pub fn skip(&mut self) -> Transition {
        self.advance(false)
    }

    pub fn set_settings(&mut self, settings: Settings) {
        self.settings = settings.sanitized();
        if self.status == Status::Idle {
            self.remaining = self.total();
        } else {
            self.remaining = self.remaining.min(self.total());
        }
    }

    /// Called once per second. Returns a transition when a phase ends.
    pub fn tick(&mut self) -> Option<Transition> {
        if self.status != Status::Running {
            return None;
        }
        self.remaining = self.remaining.saturating_sub(1);
        if self.remaining == 0 {
            Some(self.advance(true))
        } else {
            None
        }
    }

    fn advance(&mut self, completed: bool) -> Transition {
        let finished = self.phase;
        let focus_minutes = self.settings.work_minutes;
        let completed_focus = completed && finished == Phase::Work;

        if completed_focus {
            self.cycle += 1;
        }

        let next = match finished {
            Phase::Work => {
                if completed_focus && self.cycle % self.settings.long_break_interval == 0 {
                    Phase::LongBreak
                } else {
                    Phase::ShortBreak
                }
            }
            Phase::ShortBreak | Phase::LongBreak => Phase::Work,
        };

        let auto = match next {
            Phase::Work => self.settings.auto_start_work,
            _ => self.settings.auto_start_breaks,
        };

        self.phase = next;
        self.remaining = self.total();
        self.status = if auto && completed {
            Status::Running
        } else {
            Status::Idle
        };

        Transition {
            finished,
            next,
            status: self.status,
            completed_focus,
            focus_minutes,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fast_settings() -> Settings {
        Settings {
            work_minutes: 1,
            short_break_minutes: 1,
            long_break_minutes: 2,
            long_break_interval: 2,
            auto_start_breaks: false,
            auto_start_work: false,
        }
    }

    fn run_phase(engine: &mut Engine) -> Transition {
        engine.start();
        let total = engine.snapshot().total_secs;
        let mut last = None;
        for _ in 0..total {
            last = engine.tick();
        }
        last.expect("phase should finish after total seconds")
    }

    #[test]
    fn idle_timer_does_not_tick() {
        let mut e = Engine::new(fast_settings());
        assert!(e.tick().is_none());
        assert_eq!(e.snapshot().remaining_secs, 60);
    }

    #[test]
    fn pause_stops_ticking() {
        let mut e = Engine::new(fast_settings());
        e.start();
        e.tick();
        e.pause();
        assert!(e.tick().is_none());
        assert_eq!(e.snapshot().remaining_secs, 59);
    }

    #[test]
    fn focus_then_short_break_then_long_break_cycle() {
        let mut e = Engine::new(fast_settings());

        let t1 = run_phase(&mut e);
        assert_eq!(t1.finished, Phase::Work);
        assert_eq!(t1.next, Phase::ShortBreak);
        assert!(t1.completed_focus);
        assert_eq!(t1.focus_minutes, 1);

        let t2 = run_phase(&mut e);
        assert_eq!(t2.finished, Phase::ShortBreak);
        assert_eq!(t2.next, Phase::Work);
        assert!(!t2.completed_focus);

        // Second completed focus hits the interval of 2 -> long break.
        let t3 = run_phase(&mut e);
        assert_eq!(t3.next, Phase::LongBreak);
        assert_eq!(e.snapshot().completed_in_set, 0);
    }

    #[test]
    fn skipping_focus_does_not_count() {
        let mut e = Engine::new(fast_settings());
        let t = e.skip();
        assert!(!t.completed_focus);
        assert_eq!(e.snapshot().completed_in_set, 0);
        assert_eq!(e.snapshot().phase, Phase::ShortBreak);
    }

    #[test]
    fn settings_are_clamped() {
        let s = Settings {
            work_minutes: 0,
            short_break_minutes: 999,
            long_break_minutes: 0,
            long_break_interval: 0,
            ..Settings::default()
        }
        .sanitized();
        assert_eq!(s.work_minutes, 1);
        assert_eq!(s.short_break_minutes, 60);
        assert_eq!(s.long_break_minutes, 1);
        assert_eq!(s.long_break_interval, 1);
    }

    #[test]
    fn auto_start_breaks_runs_next_phase() {
        let mut s = fast_settings();
        s.auto_start_breaks = true;
        let mut e = Engine::new(s);
        run_phase(&mut e);
        assert_eq!(e.snapshot().status, Status::Running);
        assert_eq!(e.snapshot().phase, Phase::ShortBreak);
    }
}
