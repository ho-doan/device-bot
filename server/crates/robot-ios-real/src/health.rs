//! Read-only physical iPhone health probes.

use crate::{xctest_agent::XCTestAgentBridge, xctest_robot::IosXCTestRobot};
use robot_core::health::{CheckStatus, HealthCheck, HealthReport};
use std::time::Instant;

pub use robot_ios_support::agent_health::{agent_check, agent_check_for};

/// Checks a physical iPhone without launching/reinstalling apps or rebooting it.
pub async fn physical_health(xcrun: &str, device: &str) -> HealthReport {
    let project = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("xctest-runner/MobileMcpRealRunner.xcodeproj");
    physical_health_with_project(xcrun, device, &project).await
}
pub async fn physical_health_with_project(
    xcrun: &str,
    device: &str,
    project: &std::path::Path,
) -> HealthReport {
    let start = Instant::now();
    let robot = IosXCTestRobot::with_artifact_dir(xcrun, XCTestAgentBridge::new(None), "artifacts")
        .with_runner_project(project.to_path_buf());
    let mut checks = Vec::new();
    match robot.connection_report(device, true).await {
        Ok(report) => {
            checks.push(item(
                "coredevice",
                CheckStatus::Pass,
                "CoreDevice responded",
            ));
            let connected = report.connected;
            checks.push(item(
                "device_connection",
                if connected {
                    CheckStatus::Pass
                } else {
                    CheckStatus::Fail
                },
                if connected {
                    "Physical device is connected/available"
                } else {
                    "Device is absent, offline or not ready; check pairing/trust/connection"
                },
            ));
            for probe in report.checks {
                let name = match probe.name {
                    "USB" => "usb_connection",
                    "Xcode destination" | "Xcode" => "xcode_destination",
                    _ => continue,
                };
                let status = match probe.status {
                    "pass" => CheckStatus::Pass,
                    "fail" => CheckStatus::Fail,
                    "warn" => CheckStatus::Warn,
                    _ => CheckStatus::Unknown,
                };
                checks.push(item(name, status, probe.detail));
            }
            if connected {
                let derived = project.parent().unwrap().join("build");
                let cache = crate::runner_cache::RunnerCache {
                    project,
                    derived_data: &derived,
                    simulator: false,
                };
                match cache.version() {
                    Ok(version) => checks.push(agent_check_for(false, device, &version).await),
                    Err(error) => {
                        checks.push(item("xctest_assets", CheckStatus::Fail, error.to_string()))
                    }
                }
            }
        }
        Err(e) => checks.push(item("coredevice", CheckStatus::Fail, e.to_string())),
    }
    HealthReport::from_checks(
        "ios_physical",
        device,
        start.elapsed().as_millis(),
        checks,
        vec![],
    )
}

fn item(name: &str, status: CheckStatus, detail: impl Into<String>) -> HealthCheck {
    HealthCheck {
        name: name.into(),
        status,
        detail: detail.into(),
    }
}
