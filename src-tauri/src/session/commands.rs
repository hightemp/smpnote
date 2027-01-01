//! Commands through which the webview stores and restores the session.

use super::{
    restore::{Restored, restore},
    store::{Session, Store},
};
use std::{path::Path, sync::Mutex};
use tauri::State;

/// The store, or the reason why sessions cannot be saved.
pub struct SessionState(Mutex<Result<Store, String>>);

impl SessionState {
    pub fn open(directory: &Path) -> Self {
        Self(Mutex::new(
            Store::open(directory).map_err(|error| error.to_string()),
        ))
    }

    fn with<T>(&self, action: impl FnOnce(&Store) -> std::io::Result<T>) -> Result<T, String> {
        let store = self
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        action(store.as_ref().map_err(Clone::clone)?).map_err(|error| error.to_string())
    }
}

#[tauri::command(async)]
pub fn load_session(state: State<'_, SessionState>) -> Result<Restored, String> {
    state.with(restore)
}

#[tauri::command(async)]
pub fn write_session_tab(
    state: State<'_, SessionState>,
    id: String,
    revision: u64,
    text: String,
    keep_text: bool,
    history: Option<String>,
) -> Result<(), String> {
    state.with(|store| store.write_tab(&id, revision, &text, keep_text, history.as_deref()))
}

#[tauri::command(async)]
pub fn commit_session(state: State<'_, SessionState>, session: Session) -> Result<(), String> {
    state.with(|store| store.commit(&session))
}
