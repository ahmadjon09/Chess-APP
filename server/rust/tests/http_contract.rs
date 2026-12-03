use axum::{body::Body,http::{Request,StatusCode}};
use http_body_util::BodyExt;
use std::time::Instant;
use tower::ServiceExt;
#[tokio::test]
async fn health_keeps_current_field_names_and_types() {
    let response=farzin_server::app(Instant::now()).oneshot(Request::builder().uri("/api/health").body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(response.status(),StatusCode::OK);
    let json:serde_json::Value=serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(json["ok"],true);
    assert!(json["db"].is_string());assert!(json["redis"].is_string());
    for key in ["activeGames","onlineSockets","uptimeSec"] {assert!(json[key].is_u64());}
}
#[tokio::test]
async fn incomplete_backend_does_not_claim_readiness_or_accept_login() {
    let app=farzin_server::app(Instant::now());
    for (method,path,status) in [("GET","/readyz",StatusCode::SERVICE_UNAVAILABLE),("POST","/api/auth/login",StatusCode::NOT_IMPLEMENTED),("GET","/socket.io/?EIO=4&transport=polling",StatusCode::NOT_IMPLEMENTED)] {
        let response=app.clone().oneshot(Request::builder().method(method).uri(path).body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(response.status(),status);
    }
}
