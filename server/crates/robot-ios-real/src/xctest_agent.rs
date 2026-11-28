//! Physical iPhone XCTest bridge and ReplayKit upload routes.

use std::time::Duration;

use axum::Router;
use robot_core::RobotError;
use robot_ios_support::XCTestAgentBridge as CommandBridge;
use serde_json::Value;

use crate::wifi_video::WifiVideoHub;

pub use robot_ios_support::AgentCommand;

/// Combines the shared command bridge with video uploads from a physical iPhone.
#[derive(Clone)]
pub struct XCTestAgentBridge {
    commands: CommandBridge,
    pub(crate) wifi_video: WifiVideoHub,
}

impl XCTestAgentBridge {
    /// Creates a bridge with separate command authentication and video sessions.
    pub fn new(token: Option<String>) -> Self {
        Self {
            commands: CommandBridge::new(token),
            wifi_video: WifiVideoHub::default(),
        }
    }

    /// Serves the XCTest command and ReplayKit video routes.
    pub fn router(&self) -> Router {
        self.commands.router().merge(self.wifi_video.router())
    }

    /// Queues a command for the next available XCTest runner.
    pub async fn dispatch(
        &self,
        method: impl Into<String>,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, RobotError> {
        self.commands.dispatch(method, params, timeout).await
    }

    /// Queues a command for the runner attached to the specified device.
    pub async fn dispatch_for(
        &self,
        device_id: &str,
        method: impl Into<String>,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, RobotError> {
        self.commands
            .dispatch_for(device_id, method, params, timeout)
            .await
    }

    /// Describes the last authenticated contact with the command bridge.
    pub async fn connection_diagnostic(&self) -> String {
        self.commands.connection_diagnostic().await
    }
}

impl From<XCTestAgentBridge> for CommandBridge {
    fn from(bridge: XCTestAgentBridge) -> Self {
        bridge.commands
    }
}

#[cfg(test)]
mod tests {
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use tower::ServiceExt;

    use super::XCTestAgentBridge;

    #[tokio::test]
    async fn physical_bridge_serves_the_video_session_it_created() {
        let bridge = XCTestAgentBridge::new(Some("runner-token".into()));
        let (source, _) = bridge.wifi_video.prepare("device", (320.0, 480.0)).await;
        let configuration = source.configuration("127.0.0.1", 18787);
        let request = || {
            Request::get(configuration.endpoint.as_str())
                .header("authorization", format!("Bearer {}", configuration.token))
                .body(Body::empty())
                .unwrap()
        };
        let physical = bridge.router().oneshot(request()).await.unwrap();
        let commands = robot_ios_support::XCTestAgentBridge::from(bridge);
        let shared = commands.router().oneshot(request()).await.unwrap();
        assert_eq!(physical.status(), StatusCode::NO_CONTENT);
        assert_eq!(shared.status(), StatusCode::NOT_FOUND);
    }
}
