//! Owns the optional Android instrumentation process and its snapshot connection.

use std::{
    io::{self, Write},
    net::Ipv4Addr,
    process::{Output, Stdio},
    time::Duration,
};

use robot_core::{RobotError, UiElement};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader},
    net::TcpStream,
    process::Child,
    task::JoinHandle,
    time::{Instant, timeout},
};
use uuid::Uuid;

use crate::{helper_command, parse_uiautomator_xml};

const APK: &[u8] = include_bytes!("../ui-tree-helper/ui-tree-helper.apk");
const PACKAGE: &str = "io.devicebot.uitree.v2";
const COMPONENT: &str = "io.devicebot.uitree.v2/.TreeInstrumentation";
const MIN_ANDROID_API: u32 = 31;
const VERSION: u8 = 1;
const SNAPSHOT: u8 = 1;
const MAX_XML_BYTES: usize = 4 * 1024 * 1024;
const ADB_TIMEOUT: Duration = Duration::from_secs(4);
const SNAPSHOT_TIMEOUT: Duration = Duration::from_secs(4);
const ROOT_WAIT: Duration = Duration::from_secs(2);
const ROOT_POLL: Duration = Duration::from_millis(100);
const RECONNECT_DELAY: Duration = Duration::from_secs(5);
const RETRY_DELAY: Duration = Duration::from_secs(60);

/// The caller holds this serial's lock through helper and fallback operations.
#[derive(Debug, Default)]
pub(super) struct UiTree {
    startup: Option<JoinHandle<io::Result<Session>>>,
    helper: Option<Session>,
    retry_after: Option<Instant>,
}

impl UiTree {
    /// A capability probe can use a running helper without installing or starting one.
    pub(super) async fn elements(
        &mut self,
        start_on: Option<(&str, &str)>,
    ) -> Result<Option<Vec<UiElement>>, RobotError> {
        if self.helper.is_none()
            && self.startup.is_none()
            && self.retry_after.is_none_or(|time| Instant::now() >= time)
            && let Some((adb, serial)) = start_on
        {
            let (adb, serial) = (adb.to_owned(), serial.to_owned());
            // Retain the startup task in the slot if the requesting caller is cancelled.
            self.startup = Some(tokio::spawn(Session::start(adb, serial)));
        }
        self.finish_startup().await;
        let Some(helper) = &mut self.helper else {
            return Ok(None);
        };
        match helper.elements().await {
            Ok(Some(elements)) => return Ok(Some(elements)),
            Ok(None) => eprintln!(
                "Android UI tree helper on {} returned no snapshot",
                helper.serial
            ),
            Err(error) => eprintln!("Android UI tree helper on {}: {error}", helper.serial),
        };
        self.retry_after = Some(Instant::now() + RECONNECT_DELAY);
        // Do not start another UiAutomation instance while this helper still owns it.
        if !helper.close().await {
            return Err(RobotError::CommandFailed(
                "Android UI tree helper is still shutting down".into(),
            ));
        }
        self.helper = None;
        Ok(None)
    }

    async fn finish_startup(&mut self) {
        let Some(startup) = &mut self.startup else {
            return;
        };
        let result = startup.await;
        self.startup = None;
        match result {
            Ok(Ok(helper)) => self.helper = Some(helper),
            Ok(Err(error)) => {
                eprintln!("Android UI tree helper unavailable: {error}");
                self.retry_after = Some(Instant::now() + RETRY_DELAY);
            }
            Err(_) => self.retry_after = Some(Instant::now() + RETRY_DELAY),
        }
    }

    pub(super) async fn close(&mut self) {
        self.finish_startup().await;
        if let Some(mut helper) = self.helper.take() {
            helper.close().await;
        }
    }
}

#[derive(Debug)]
struct Session {
    adb: String,
    serial: String,
    child: Child,
    forward: Option<u16>,
    stream: Option<TcpStream>,
}

impl Session {
    async fn start(adb: String, serial: String) -> io::Result<Self> {
        prepare_apk(&adb, &serial).await?;
        let token = Uuid::new_v4().simple().to_string();
        let child = helper_command(&adb)
            .args([
                "-s",
                &serial,
                "shell",
                "-T",
                "am",
                "instrument",
                "-w",
                "-r",
                "-e",
                "token",
                &token,
                COMPONENT,
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let mut helper = Self {
            adb,
            serial,
            child,
            forward: None,
            stream: None,
        };
        // A failed handshake can still leave a process to reap before the legacy dump.
        match helper.connect(&token).await {
            Ok(()) => eprintln!("Android UI tree helper ready on {}", helper.serial),
            Err(error) => {
                eprintln!(
                    "Android UI tree helper on {} could not connect: {error}",
                    helper.serial
                );
                helper.close().await;
            }
        }
        Ok(helper)
    }

    async fn connect(&mut self, token: &str) -> io::Result<()> {
        let stdout = self
            .child
            .stdout
            .as_mut()
            .ok_or_else(|| io::Error::other("Android UI tree helper stdout is unavailable"))?;
        let remote = timeout(ADB_TIMEOUT, instrumentation_port(stdout)).await??;
        let remote = format!("tcp:{remote}");
        let out = adb_output(
            &self.adb,
            &self.serial,
            &["forward", "tcp:0", &remote],
            ADB_TIMEOUT,
        )
        .await?;
        let port = parse_port(std::str::from_utf8(&out.stdout).unwrap_or_default())?;
        self.forward = Some(port);
        self.stream = Some(
            timeout(ADB_TIMEOUT, async {
                let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await?;
                stream.set_nodelay(true)?;
                stream.write_all(token.as_bytes()).await?;
                if stream.read_u8().await? != VERSION {
                    return Err(io::Error::other(
                        "unexpected Android UI tree helper version",
                    ));
                }
                Ok::<_, io::Error>(stream)
            })
            .await??,
        );
        Ok(())
    }

    async fn elements(&mut self) -> io::Result<Option<Vec<UiElement>>> {
        // Take ownership across awaits. If the request is cancelled or times out,
        // the stream closes instead of leaving an unread reply on the next request.
        let mut stream = self
            .stream
            .take()
            .ok_or_else(|| io::Error::other("Android UI tree helper is disconnected"))?;
        let elements = timeout(SNAPSHOT_TIMEOUT, request_when_ready(&mut stream)).await??;
        self.stream = Some(stream);
        Ok(elements)
    }

    async fn close(&mut self) -> bool {
        self.stream.take();
        let stopped = matches!(timeout(ADB_TIMEOUT, self.child.wait()).await, Ok(Ok(_)));
        if let Some(port) = self.forward {
            if remove_forward(&self.adb, &self.serial, port).await.is_ok() {
                self.forward = None;
            }
        }
        stopped
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        self.stream.take();
        // Explicit shutdown handles normal exits. This covers cancellation or partial startup.
        if let Some(port) = self.forward.take()
            && let Ok(runtime) = tokio::runtime::Handle::try_current()
        {
            let (adb, serial) = (self.adb.clone(), self.serial.clone());
            runtime.spawn(async move {
                let _ = remove_forward(&adb, &serial, port).await;
            });
        }
    }
}

async fn request_when_ready(
    stream: &mut (impl AsyncRead + AsyncWrite + Unpin),
) -> io::Result<Option<Vec<UiElement>>> {
    // Android can publish the active root after instrumentation connects or
    // after a window transition. Wait only while the root is absent.
    let deadline = Instant::now() + ROOT_WAIT;
    loop {
        let elements = request(stream).await?;
        if elements.is_some() || Instant::now() >= deadline {
            return Ok(elements);
        }
        tokio::time::sleep(ROOT_POLL).await;
    }
}

async fn request(
    stream: &mut (impl AsyncRead + AsyncWrite + Unpin),
) -> io::Result<Option<Vec<UiElement>>> {
    stream.write_u8(SNAPSHOT).await?;
    let size = stream.read_u32().await? as usize;
    if size == 0 {
        return Ok(None);
    }
    if size > MAX_XML_BYTES {
        return Err(io::Error::other("Android UI tree snapshot is too large"));
    }
    let mut bytes = vec![0; size];
    stream.read_exact(&mut bytes).await?;
    let xml = std::str::from_utf8(&bytes).map_err(io::Error::other)?;
    if !xml.trim_end().ends_with("</hierarchy>") {
        return Err(io::Error::other("incomplete Android UI tree snapshot"));
    }
    let elements = parse_uiautomator_xml(xml).map_err(io::Error::other)?;
    Ok((!elements.is_empty()).then_some(elements))
}

async fn instrumentation_port(stdout: impl AsyncRead + Unpin) -> io::Result<u16> {
    const PREFIX: &str = "INSTRUMENTATION_STATUS: device_bot_tree_port=";
    let mut lines = BufReader::new(stdout.take(8 * 1024)).lines();
    while let Some(line) = lines.next_line().await? {
        if let Some(port) = line.strip_prefix(PREFIX) {
            return parse_port(port);
        }
    }
    Err(io::Error::other(
        "Android UI tree helper did not publish a port",
    ))
}

fn parse_port(output: &str) -> io::Result<u16> {
    output
        .trim()
        .parse::<u16>()
        .ok()
        .filter(|port| *port != 0)
        .ok_or_else(|| io::Error::other("invalid Android UI tree helper port"))
}

async fn prepare_apk(adb: &str, serial: &str) -> io::Result<()> {
    let sdk = adb_output(
        adb,
        serial,
        &["shell", "getprop", "ro.build.version.sdk"],
        ADB_TIMEOUT,
    )
    .await?;
    if String::from_utf8_lossy(&sdk.stdout)
        .trim()
        .parse::<u32>()
        .unwrap_or(0)
        < MIN_ANDROID_API
    {
        return Err(io::Error::other(format!(
            "Android UI tree helper requires API {MIN_ANDROID_API}"
        )));
    }
    let path = adb_command(adb, serial, &["shell", "pm", "path", PACKAGE], ADB_TIMEOUT).await?;
    if path.status.success() {
        let path = std::str::from_utf8(&path.stdout).map_err(io::Error::other)?;
        let path = path.trim().strip_prefix("package:").filter(|path| {
            path.starts_with("/data/app/")
                && path.ends_with("/base.apk")
                && path
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"/.~_=-".contains(&c))
        });
        let path = path.ok_or_else(|| io::Error::other("unexpected installed helper path"))?;
        let installed = adb_output(adb, serial, &["exec-out", "cat", path], ADB_TIMEOUT).await?;
        if installed.stdout != APK {
            return Err(io::Error::other(
                "installed Android UI tree helper differs from the bundled APK",
            ));
        }
        let running = adb_command(adb, serial, &["shell", "pidof", PACKAGE], ADB_TIMEOUT).await?;
        if !running.stdout.is_empty() {
            return Err(io::Error::other(
                "another Android UI tree helper is running",
            ));
        }
    } else {
        let mut file = tempfile::Builder::new().suffix(".apk").tempfile()?;
        file.write_all(APK)?;
        let path = file
            .path()
            .to_str()
            .ok_or_else(|| io::Error::other("non-UTF-8 helper APK path"))?;
        adb_output(
            adb,
            serial,
            &["install", "-R", path],
            Duration::from_secs(15),
        )
        .await?;
    }
    Ok(())
}

async fn remove_forward(adb: &str, serial: &str, port: u16) -> io::Result<()> {
    adb_output(
        adb,
        serial,
        &["forward", "--remove", &format!("tcp:{port}")],
        ADB_TIMEOUT,
    )
    .await
    .map(|_| ())
}

async fn adb_output(adb: &str, serial: &str, args: &[&str], limit: Duration) -> io::Result<Output> {
    let out = adb_command(adb, serial, args, limit).await?;
    if !out.status.success() {
        return Err(io::Error::other(
            "ADB rejected an Android UI tree helper command",
        ));
    }
    Ok(out)
}

async fn adb_command(
    adb: &str,
    serial: &str,
    args: &[&str],
    limit: Duration,
) -> io::Result<Output> {
    timeout(
        limit,
        helper_command(adb)
            .args(["-s", serial])
            .args(args)
            .stdin(Stdio::null())
            .output(),
    )
    .await?
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn snapshot_response(size: u32, xml: &[u8]) -> io::Result<Option<Vec<UiElement>>> {
        let (mut client, mut server) = tokio::io::duplex(MAX_XML_BYTES.min(1024));
        let (result, ()) = tokio::join!(request(&mut client), async {
            assert_eq!(server.read_u8().await.unwrap(), SNAPSHOT);
            server.write_u32(size).await.unwrap();
            server.write_all(xml).await.unwrap();
        });
        result
    }

    #[tokio::test]
    async fn framed_snapshot_preserves_driver_selectors_and_bounds() {
        let xml = br#"<hierarchy><node resource-id="fixture:id/task" class="android.widget.CheckBox" bounds="[5,10][25,40]" clickable="true" checked="true"/></hierarchy>"#;
        let elements = snapshot_response(xml.len() as u32, xml)
            .await
            .unwrap()
            .unwrap();
        let [element] = elements.as_slice() else {
            panic!("expected one native element");
        };
        assert_eq!(element.resource_id.as_deref(), Some("fixture:id/task"));
        assert_eq!(element.checked, Some(true));
        assert!(element.clickable);
        assert_eq!(element.bounds.left, 5);
        assert_eq!(element.bounds.bottom, 40);
    }

    #[tokio::test]
    async fn empty_incomplete_and_oversized_snapshots_cannot_resolve_input() {
        assert!(snapshot_response(0, &[]).await.unwrap().is_none());
        let truncated = b"<hierarchy><node bounds=\"[0,0][1,1]\"/>";
        assert!(
            snapshot_response(truncated.len() as u32, truncated)
                .await
                .is_err()
        );
        assert!(
            snapshot_response(MAX_XML_BYTES as u32 + 1, &[])
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn retries_an_unpublished_root_on_the_same_connection() {
        let (mut client, mut server) = tokio::io::duplex(256);
        let (result, ()) = tokio::join!(request_when_ready(&mut client), async {
            assert_eq!(server.read_u8().await.unwrap(), SNAPSHOT);
            server.write_u32(0).await.unwrap();
            assert_eq!(server.read_u8().await.unwrap(), SNAPSHOT);
            let xml = br#"<hierarchy><node bounds="[0,0][1,1]"/></hierarchy>"#;
            server.write_u32(xml.len() as u32).await.unwrap();
            server.write_all(xml).await.unwrap();
        });
        assert_eq!(result.unwrap().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn ready_port_must_be_a_valid_nonzero_instrumentation_status() {
        let output = b"other output\nINSTRUMENTATION_STATUS: device_bot_tree_port=4321\n";
        assert_eq!(instrumentation_port(&output[..]).await.unwrap(), 4321);
        for invalid in [
            b"4321\n".as_slice(),
            b"INSTRUMENTATION_STATUS: device_bot_tree_port=0\n",
        ] {
            assert!(instrumentation_port(invalid).await.is_err());
        }
    }
}
