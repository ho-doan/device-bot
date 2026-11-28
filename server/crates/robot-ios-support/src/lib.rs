//! XCTest runner and WebKit inspection support shared by the two iOS drivers.

pub mod agent_health;
pub mod runner_cache;
pub mod webview;
mod xctest_agent;

pub use xctest_agent::{AgentCommand, XCTestAgentBridge};
