//! End-to-end device encoder -> ADB -> gateway -> ICE/DTLS/SRTP -> receiver.
use robot_stream::StreamManager;
use std::{sync::Arc, time::Duration};
use webrtc::{
    api::{APIBuilder, media_engine::MediaEngine},
    peer_connection::{
        configuration::RTCConfiguration, sdp::session_description::RTCSessionDescription,
    },
    rtp_transceiver::{
        RTCRtpTransceiverInit, rtp_codec::RTPCodecType,
        rtp_transceiver_direction::RTCRtpTransceiverDirection,
    },
};

#[tokio::test]
#[ignore = "requires DEVICE_BOT_TEST_ANDROID, ADB and scrcpy"]
async fn physical_device_stream_arrives_over_webrtc_and_stops() {
    let id = std::env::var("DEVICE_BOT_TEST_ANDROID").expect("DEVICE_BOT_TEST_ANDROID");
    let forwards_before = tokio::process::Command::new("adb")
        .args(["forward", "--list"])
        .output()
        .await
        .unwrap()
        .stdout;
    let robot = robot_android::AndroidRobot::new("adb", std::env::temp_dir());
    let mut media = MediaEngine::default();
    media.register_default_codecs().unwrap();
    let viewer = APIBuilder::new()
        .with_media_engine(media)
        .build()
        .new_peer_connection(RTCConfiguration::default())
        .await
        .unwrap();
    viewer
        .add_transceiver_from_kind(
            RTPCodecType::Video,
            Some(RTCRtpTransceiverInit {
                direction: RTCRtpTransceiverDirection::Recvonly,
                send_encodings: vec![],
            }),
        )
        .await
        .unwrap();
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    viewer.on_track(Box::new(move |track, _, _| {
        let tx = tx.clone();
        Box::pin(async move {
            assert_eq!(
                track.codec().capability.mime_type.to_lowercase(),
                "video/h264"
            );
            let mut packets = 0;
            while let Ok((packet, _)) = track.read_rtp().await {
                if !packet.payload.is_empty() {
                    packets += 1;
                }
                if packets >= 5 {
                    let _ = tx.send(packets).await;
                    break;
                }
            }
        })
    }));
    let offer = viewer.create_offer(None).await.unwrap();
    let mut gathered = viewer.gathering_complete_promise().await;
    viewer.set_local_description(offer).await.unwrap();
    tokio::time::timeout(Duration::from_secs(10), gathered.recv())
        .await
        .unwrap();
    let streams = Arc::new(StreamManager::default());
    let answer = streams
        .start(&robot, &id, viewer.local_description().await.unwrap().sdp)
        .await
        .unwrap();
    assert!(answer.width > 0 && answer.height > 0);
    viewer
        .set_remote_description(RTCSessionDescription::answer(answer.sdp).unwrap())
        .await
        .unwrap();
    let packets = tokio::time::timeout(Duration::from_secs(15), rx.recv())
        .await
        .unwrap()
        .unwrap();
    println!(
        "Received {packets} H.264 RTP packets from {}x{} physical Android",
        answer.width, answer.height
    );
    streams.stop(&answer.stream_id).await.unwrap();
    streams.stop(&answer.stream_id).await.unwrap();
    viewer.close().await.unwrap();
    tokio::time::sleep(Duration::from_millis(500)).await;
    let forwards_after = tokio::process::Command::new("adb")
        .args(["forward", "--list"])
        .output()
        .await
        .unwrap()
        .stdout;
    assert_eq!(
        forwards_before, forwards_after,
        "capture leaked an ADB forward"
    );
}

#[tokio::test]
async fn malformed_offer_never_starts_capture_and_stop_is_idempotent() {
    let robot = robot_android::AndroidRobot::new("must-not-run-adb", std::env::temp_dir());
    let streams = StreamManager::default();
    assert!(
        streams
            .start(&robot, "phone", "not an SDP offer".into())
            .await
            .is_err()
    );
    streams.stop("unknown").await.unwrap();
    streams.stop("unknown").await.unwrap();
    streams.stop_all().await;
}
