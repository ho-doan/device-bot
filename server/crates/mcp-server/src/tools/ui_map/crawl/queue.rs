//! Schedules verified UI Map work by selector coverage and estimated replay cost.

use std::{
    collections::HashSet,
    hash::{DefaultHasher, Hash, Hasher},
    sync::Arc,
};

use super::{LiveControl, Navigation, PathStep, known_route};

#[derive(Clone, Copy)]
pub(super) enum Order {
    BreadthFirst,
    NewControlsFirst { use_known_routes: bool },
}

#[derive(Eq, Hash, PartialEq)]
pub(super) struct ActionIdentity {
    key: String,
    form: Option<u64>,
}

struct ScreenWork {
    fingerprint: u64,
    id: String,
    path: Vec<Arc<PathStep>>,
    pending: Vec<(LiveControl, ActionIdentity)>,
}

pub(super) struct Work {
    pub(super) fingerprint: u64,
    pub(super) from: String,
    pub(super) path: Vec<Arc<PathStep>>,
    pub(super) original: LiveControl,
    pub(super) action_identity: ActionIdentity,
}

pub(super) struct WorkQueue {
    order: Order,
    root: u64,
    max_depth: usize,
    screens: Vec<ScreenWork>,
    exercised: HashSet<ActionIdentity>,
}

impl WorkQueue {
    pub(super) fn new(order: Order, root: u64, max_depth: usize) -> Self {
        Self {
            order,
            root,
            max_depth,
            screens: Vec::new(),
            exercised: HashSet::new(),
        }
    }

    pub(super) fn push(
        &mut self,
        fingerprint: u64,
        id: String,
        path: Vec<Arc<PathStep>>,
        inventory: Vec<LiveControl>,
    ) {
        // A reused editor identifier on two forms should get an early attempt
        // in both. The field values and focus do not change this identity.
        let form = form_identity(&inventory);
        let pending = inventory
            .into_iter()
            .filter_map(|row| {
                let action = row.action?;
                let identity = ActionIdentity {
                    key: row.key.clone(),
                    form: (action == "input").then_some(form),
                };
                Some((row, identity))
            })
            .collect::<Vec<_>>();
        if !pending.is_empty() {
            self.screens.push(ScreenWork {
                fingerprint,
                id,
                path,
                pending,
            });
        }
    }

    pub(super) fn next(&mut self, navigation: &Navigation, current: Option<u64>) -> Option<Work> {
        let (screen_index, action_index) = match self.order {
            Order::BreadthFirst => (!self.screens.is_empty()).then_some((0, 0)),
            Order::NewControlsFirst { use_known_routes } => {
                // A nearby branch can be discovered through a longer path
                // before a later action reveals a shortcut from entry.
                for screen in &mut self.screens {
                    if screen.path.len() >= self.max_depth
                        && let Some(path) = known_route(navigation, self.root, screen.fingerprint)
                            .filter(|path| path.len() < self.max_depth)
                    {
                        screen.path = path;
                    }
                }
                self.best_candidate(use_known_routes.then_some(navigation), current)
            }
        }?;
        let screen = &mut self.screens[screen_index];
        let (original, action_identity) = screen.pending.remove(action_index);
        let work = Work {
            fingerprint: screen.fingerprint,
            from: screen.id.clone(),
            path: screen.path.clone(),
            original,
            action_identity,
        };
        if screen.pending.is_empty() {
            self.screens.remove(screen_index);
        }
        Some(work)
    }

    pub(super) fn discard(&mut self, fingerprint: u64) {
        self.screens
            .retain(|screen| screen.fingerprint != fingerprint);
    }

    pub(super) fn record_success(&mut self, identity: ActionIdentity) {
        if matches!(self.order, Order::NewControlsFirst { .. }) {
            self.exercised.insert(identity);
        }
    }

    fn best_candidate(
        &self,
        navigation: Option<&Navigation>,
        current: Option<u64>,
    ) -> Option<(usize, usize)> {
        self.screens
            .iter()
            .enumerate()
            .map(|(index, screen)| {
                let novel = screen
                    .pending
                    .iter()
                    .position(|(_, identity)| !self.exercised.contains(identity));
                let relaunch = screen.path.len() + 1;
                let cost = if current == Some(screen.fingerprint) {
                    0
                } else {
                    navigation
                        .zip(current)
                        .and_then(|(routes, here)| known_route(routes, here, screen.fingerprint))
                        .map_or(relaunch, |route| route.len().min(relaunch))
                };
                (
                    screen.path.len() >= self.max_depth,
                    novel.is_none(),
                    cost,
                    index,
                    novel.unwrap_or(0),
                )
            })
            .min()
            .map(|(_, _, _, screen, action)| (screen, action))
    }
}

fn form_identity(inventory: &[LiveControl]) -> u64 {
    let mut fields = inventory
        .iter()
        .filter(|row| row.control.kind == "input")
        .map(|row| row.key.as_str())
        .collect::<Vec<_>>();
    fields.sort_unstable();
    fields.dedup();
    let mut hasher = DefaultHasher::new();
    fields.hash(&mut hasher);
    hasher.finish()
}
