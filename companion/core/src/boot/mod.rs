//! Booting the local engine, as a workflow of its own before the app runs:
//! a closed set of states ([`BootState`]), the events that move between them
//! ([`BootEvent`]), and the effects each move asks for ([`BootEffect`]).
//!
//! [`step`] is the whole statechart as one pure function. It refuses an
//! event its state has no transition for with a [`BootError`], and never
//! drops one quietly. [`BootDriver`] owns the current state, keeps the
//! timers the states arm, and hands every other effect to a [`BootEffects`]
//! executor, so the machine runs the same against a fake executor in tests
//! as against the engine sidecar. What the window shows is [`BootView`],
//! derived from the state alone.
//!
//! Nothing here knows about Tauri or the window.

mod driver;
mod effect;
mod event;
mod machine;
mod state;
mod urls;
mod view;

pub use driver::{run_boot, BootDriver, BootEffects, BootTimeouts};
pub use effect::BootEffect;
pub use event::{BootEvent, BootTimer, EngineEvent, UserCommand};
pub use machine::{start, step, BootError, OPTIONAL_SERVICES, REQUIRED_SERVICES};
pub use state::{Boot, BootContext, BootFailure, BootState, ConflictNotice, PortConflict};
pub use urls::compute_new_source_urls;
pub use view::{BootServiceView, BootView};
