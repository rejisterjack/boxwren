use crate::{Event, EventKind, caps::event};
const MAX_EVENTS: usize = 1024;
pub(crate) const MAX_TARGET: usize = 1024;
const MAX_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub(crate) struct Journal {
    events: Vec<Event>,
    bytes: usize,
    truncated: bool,
}

impl Journal {
    pub fn remaining(&self) -> usize {
        if self.events.len() >= MAX_EVENTS {
            0
        } else {
            MAX_TARGET.min(MAX_BYTES - self.bytes)
        }
    }
    pub fn capture(&mut self, raw: &[u8]) -> Option<String> {
        let limit = self.remaining();
        self.truncated |= raw.len() > limit || limit == 0;
        if limit == 0 {
            return None;
        }
        let text = String::from_utf8_lossy(&raw[..raw.len().min(limit)]);
        self.truncated |= text.len() > limit;
        Some(text[..text.floor_char_boundary(limit)].to_owned())
    }
    pub fn record(&mut self, kind: EventKind, raw: &[u8], allowed: bool) {
        if let Some(target) = self.capture(raw) {
            self.push(event(kind, target, allowed));
        }
    }
    pub fn push(&mut self, mut e: Event) {
        let limit = self.remaining();
        if limit == 0 {
            self.truncated = true;
            return;
        }
        if e.target.len() > limit {
            self.truncated = true;
            e.target.truncate(e.target.floor_char_boundary(limit));
        }
        self.bytes += e.target.len();
        self.events.push(e);
    }
    pub fn take(&mut self, warnings: &mut Vec<String>) -> Vec<Event> {
        let journal = std::mem::take(self);
        if journal.truncated {
            warnings.push("event journal truncated".into());
        }
        journal.events
    }
}

#[test]
fn limits_survive_lossy_decoding_and_many_attempts() {
    let mut j = Journal::default();
    for _ in 0..2048 {
        j.record(EventKind::Filesystem, &[0xff; 2048], false);
    }
    assert!(j.bytes <= MAX_BYTES && j.truncated);
    let mut warnings = vec![];
    assert!(
        j.take(&mut warnings)
            .iter()
            .all(|e| e.target.len() <= MAX_TARGET)
    );
    assert_eq!(warnings.len(), 1);
    for _ in 0..1025 {
        j.record(EventKind::Env, b"a", true);
    }
    assert_eq!(j.take(&mut warnings).len(), MAX_EVENTS);
}
