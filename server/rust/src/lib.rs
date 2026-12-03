//! Compatibility-first replacement. Never route production traffic here until
//! every contract in compat-manifest.json has a tested Rust implementation.
pub mod auth;
pub mod postgres;
pub mod rating;
pub mod draughts;
pub mod gif;

use axum::{http::StatusCode, routing::get, Json, Router};
use serde_json::{json, Value};
use std::time::Instant;
use tower_http::{limit::RequestBodyLimitLayer, trace::TraceLayer};

pub fn app(started: Instant) -> Router {
    Router::new()
        .route("/api/health", get(move || async move {
            Json(json!({
                "ok": true, "db": "not-connected", "redis": "not-connected",
                "activeGames": 0, "onlineSockets": 0,
                "uptimeSec": started.elapsed().as_secs_f64().round() as u64
            }))
        }))
        // A green liveness check must not be mistaken for migration readiness.
        .route("/readyz", get(|| async {
            (StatusCode::SERVICE_UNAVAILABLE, Json(json!({
                "ok": false, "error": "MIGRATION_INCOMPLETE"
            })))
        }))
        .fallback(unimplemented_contract)
        .layer(RequestBodyLimitLayer::new(10 * 1024 * 1024))
        .layer(TraceLayer::new_for_http())
}

async fn unimplemented_contract() -> (StatusCode, Json<Value>) {
    (StatusCode::NOT_IMPLEMENTED, Json(json!({"error": "NOT_IMPLEMENTED"})))
}
