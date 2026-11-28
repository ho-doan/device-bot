use std::time::Duration;

use robot_android::AndroidRobot;
use robot_core::{ElementType, Point, Robot, RobotError};

#[tokio::test]
#[ignore = "requires physical Android and installed com.example.android_app login fixture"]
async fn clears_the_focused_sample_editor_over_scrcpy_control() {
    let id = std::env::var("DEVICE_BOT_TEST_ANDROID").expect("DEVICE_BOT_TEST_ANDROID");
    let robot = AndroidRobot::new("adb", std::env::temp_dir());
    robot
        .launch_app(&id, "com.example.android_app")
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_secs(1)).await;
    let mut elements = robot.list_elements(&id).await.unwrap();
    // The fixture may already be in its demo workspace. Open its login screen.
    if !elements
        .iter()
        .any(|element| element.element_type == Some(ElementType::TextField))
    {
        for resource in ["account-avatar-control", "sign-out-button"] {
            let target = elements
                .iter()
                .find(|element| element.resource_id.as_deref() == Some(resource))
                .expect("sample fixture navigation control");
            robot
                .tap(
                    &id,
                    Point {
                        x: (target.bounds.left + target.bounds.right) as f64 / 2.,
                        y: (target.bounds.top + target.bounds.bottom) as f64 / 2.,
                    },
                )
                .await
                .unwrap();
            tokio::time::sleep(Duration::from_millis(300)).await;
            elements = robot.list_elements(&id).await.unwrap();
        }
    }
    let editor = elements
        .iter()
        .find(|element| element.element_type == Some(ElementType::TextField))
        .expect("sample login editor must be visible");
    let original = editor.text.clone().unwrap_or_default();
    robot
        .tap(
            &id,
            Point {
                x: (editor.bounds.left + editor.bounds.right) as f64 / 2.,
                y: (editor.bounds.top + editor.bounds.bottom) as f64 / 2.,
            },
        )
        .await
        .unwrap();
    let stream = robot.start_video_stream(&id).await.unwrap();
    let result = async {
        robot.clear_text(&id).await?;
        robot.type_text(&id, "device_bot_clear_probe").await?;
        let typed = robot.list_elements(&id).await?;
        if !typed.iter().any(|element| {
            element.focused == Some(true)
                && element.text.as_deref() == Some("device_bot_clear_probe")
        }) {
            return Err(RobotError::CommandFailed(
                "sample text did not reach focused editor".into(),
            ));
        }
        robot.clear_text(&id).await?;
        let cleared = robot.list_elements(&id).await?;
        if !cleared.iter().any(|element| {
            element.focused == Some(true)
                && element.element_type == Some(ElementType::TextField)
                && element.text.as_deref().unwrap_or("").is_empty()
        }) {
            return Err(RobotError::CommandFailed(
                "focused sample editor was not cleared".into(),
            ));
        }
        Ok::<(), RobotError>(())
    }
    .await;
    let _ = robot.clear_text(&id).await;
    if !original.is_empty() {
        let _ = robot.type_text(&id, &original).await;
    }
    drop(stream);
    tokio::time::sleep(Duration::from_millis(500)).await;
    result.unwrap();
    println!("Focused sample editor: type -> clear -> empty verified on physical Android");
}
