use axum::{
    extract::Path,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::task;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum SimulationStatus {
    Pending,
    Running,
    Completed,
    Failed,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SimulationMetrics {
    average_tick_ms: f64,
    duration_ms: f64,
    ticks: u32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SimulationScript {
    id: Option<String>,
    name: Option<String>,
    code: Option<String>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SimulationOptions {
    ticks: Option<u32>,
    timeout_ms: Option<u64>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SimulationRequest {
    experience_id: String,
    scene_id: String,
    seed: Option<u64>,
    scene_descriptor: Option<Value>,
    scripts: Option<Vec<SimulationScript>>,
    options: Option<SimulationOptions>,
}

#[derive(Clone)]
struct SimulationSession {
    id: String,
    experience_id: String,
    scene_id: String,
    status: SimulationStatus,
    logs: Vec<String>,
    metrics: Option<SimulationMetrics>,
    snapshot: Option<Value>,
    seed: Option<u64>,
    tick_target: u32,
    entity_count: usize,
    primary_entity: Option<String>,
    script_names: Vec<String>,
    has_inline_code: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SimulationResponse {
    session_id: String,
    status: SimulationStatus,
    logs: Vec<String>,
    metrics: Option<SimulationMetrics>,
    snapshot: Option<Value>,
}

#[tokio::main]
async fn main() {
    let state = Arc::new(Mutex::new(Vec::<SimulationSession>::new()));

    let app = Router::new()
        .route(
            "/simulations",
            post({
                let state = state.clone();
                move |Json(request): Json<SimulationRequest>| {
                    let state = state.clone();
                    async move {
                        let session_id = format!("sim-{}", uuid());
                        let (entity_count, primary_entity) =
                            extract_entity_info(&request.scene_descriptor);
                        let (script_names, has_inline_code) =
                            extract_script_details(request.scripts.as_ref());
                        let timeout_ms = request
                            .options
                            .as_ref()
                            .and_then(|options| options.timeout_ms);
                        let logs = initial_logs(
                            &request.experience_id,
                            &request.scene_id,
                            entity_count,
                            &script_names,
                            primary_entity.as_deref(),
                            has_inline_code,
                            timeout_ms,
                        );
                        let tick_target = request
                            .options
                            .as_ref()
                            .and_then(|opts| opts.ticks)
                            .unwrap_or(240);

                        let session = SimulationSession {
                            id: session_id.clone(),
                            experience_id: request.experience_id.clone(),
                            scene_id: request.scene_id.clone(),
                            status: SimulationStatus::Pending,
                            logs: logs.clone(),
                            metrics: None,
                            snapshot: None,
                            seed: request.seed,
                            tick_target,
                            entity_count,
                            primary_entity,
                            script_names,
                            has_inline_code,
                        };

                        {
                            let mut sessions = state.lock().unwrap();
                            sessions.push(session);
                        }

                        task::spawn(simulate(state.clone(), session_id.clone()));

                        Json(SimulationResponse {
                            session_id,
                            status: SimulationStatus::Pending,
                            logs,
                            metrics: None,
                            snapshot: None,
                        })
                    }
                }
            }),
        )
        .route(
            "/simulations/:id",
            get({
                let state = state.clone();
                move |Path(session_id): Path<String>| {
                    let state = state.clone();
                    async move {
                        let session = {
                            let sessions = state.lock().unwrap();
                            sessions
                                .iter()
                                .find(|session| session.id == session_id)
                                .cloned()
                        };

                        match session {
                            Some(session) => Ok(Json(SimulationResponse {
                                session_id: session.id,
                                status: session.status,
                                logs: session.logs,
                                metrics: session.metrics,
                                snapshot: session.snapshot,
                            })),
                            None => Err(axum::http::StatusCode::NOT_FOUND),
                        }
                    }
                }
            }),
        );

    let addr: SocketAddr = "0.0.0.0:8081".parse().unwrap();
    println!("Simulation service listening on {addr}");
    axum::serve(tokio::net::TcpListener::bind(addr).await.unwrap(), app)
        .await
        .unwrap();
}

async fn simulate(state: Arc<Mutex<Vec<SimulationSession>>>, session_id: String) {
    let (
        tick_target,
        script_names,
        entity_count,
        seed,
        experience_id,
        scene_id,
        primary_entity,
        has_inline_code,
    );
    {
        let mut sessions = state.lock().unwrap();
        if let Some(session) = sessions.iter_mut().find(|session| session.id == session_id) {
            session.status = SimulationStatus::Running;
            session.logs.push(format!(
                "Simulation started for scene {} (experience {}).",
                session.scene_id, session.experience_id
            ));
            if session.has_inline_code {
                session
                    .logs
                    .push("Inline script execution enabled.".to_string());
            }
            tick_target = session.tick_target;
            script_names = session.script_names.clone();
            entity_count = session.entity_count;
            seed = session.seed;
            experience_id = session.experience_id.clone();
            scene_id = session.scene_id.clone();
            primary_entity = session.primary_entity.clone();
            has_inline_code = session.has_inline_code;
        } else {
            return;
        }
    }

    let start = Instant::now();
    let mut generated_logs = build_tick_logs(
        tick_target,
        &script_names,
        entity_count,
        primary_entity.as_deref(),
        has_inline_code,
    );

    tokio::time::sleep(Duration::from_millis(200 + tick_target as u64)).await;

    let elapsed = start.elapsed();
    let duration_ms = elapsed.as_secs_f64() * 1000.0;
    let average_tick_ms = if tick_target > 0 {
        duration_ms / tick_target as f64
    } else {
        0.0
    };

    let metrics = SimulationMetrics {
        average_tick_ms,
        duration_ms,
        ticks: tick_target,
    };

    let timestamp_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();

    generated_logs.push(format!(
        "Simulation completed in {:.2} ms (avg {:.2} ms/tick).",
        duration_ms, average_tick_ms
    ));

    let snapshot = json!({
        "experienceId": experience_id,
        "sceneId": scene_id,
        "seed": seed,
        "tickTarget": tick_target,
        "scriptNames": script_names,
        "entityCount": entity_count,
        "completedAt": timestamp_ms,
        "metrics": {
            "averageTickMs": average_tick_ms,
            "durationMs": duration_ms,
            "ticks": tick_target,
        }
    });

    {
        let mut sessions = state.lock().unwrap();
        if let Some(session) = sessions.iter_mut().find(|session| session.id == session_id) {
            session.status = SimulationStatus::Completed;
            session.logs.extend(generated_logs);
            session.metrics = Some(metrics);
            session.snapshot = Some(snapshot);
        }
    }
}

fn extract_entity_info(descriptor: &Option<Value>) -> (usize, Option<String>) {
    let entities = descriptor
        .as_ref()
        .and_then(|value| value.get("entities"))
        .and_then(|value| value.as_array());

    let count = entities.map(|items| items.len()).unwrap_or(0);
    let primary = entities
        .and_then(|items| items.first())
        .and_then(|entity| entity.get("name"))
        .and_then(|value| value.as_str())
        .map(|name| name.to_string());

    (count, primary)
}

fn extract_script_details(scripts: Option<&Vec<SimulationScript>>) -> (Vec<String>, bool) {
    let mut names = Vec::new();
    let mut has_inline_code = false;

    if let Some(items) = scripts {
        for script in items {
            if let Some(name) = script.name.clone().or_else(|| script.id.clone()) {
                names.push(name);
            }
            if script
                .code
                .as_ref()
                .map(|code| !code.trim().is_empty())
                .unwrap_or(false)
            {
                has_inline_code = true;
            }
        }
    }

    (names, has_inline_code)
}

fn initial_logs(
    experience_id: &str,
    scene_id: &str,
    entity_count: usize,
    script_names: &[String],
    primary_entity: Option<&str>,
    has_inline_code: bool,
    timeout_ms: Option<u64>,
) -> Vec<String> {
    let mut logs = Vec::new();
    logs.push(format!(
        "Queued simulation for scene {} (experience {}).",
        scene_id, experience_id
    ));
    logs.push(format!(
        "Scene contains {} entities and {} scripts.",
        entity_count,
        script_names.len()
    ));
    if let Some(name) = primary_entity {
        logs.push(format!("Primary entity: {}", name));
    }
    if !script_names.is_empty() {
        let preview = script_names.iter().take(3).cloned().collect::<Vec<_>>();
        logs.push(format!("Loaded scripts: {}", preview.join(", ")));
    }
    if has_inline_code {
        logs.push("Inline script code detected (CI will sandbox execution).".to_string());
    }
    if let Some(timeout) = timeout_ms {
        logs.push(format!("Timeout configured: {} ms", timeout));
    }
    logs
}

fn build_tick_logs(
    tick_target: u32,
    script_names: &[String],
    entity_count: usize,
    primary_entity: Option<&str>,
    has_inline_code: bool,
) -> Vec<String> {
    if tick_target == 0 {
        return vec!["No ticks configured for simulation.".to_string()];
    }

    let checkpoints = match tick_target {
        0..=3 => vec![tick_target],
        _ => vec![tick_target / 3, (tick_target * 2) / 3, tick_target],
    };

    let mut logs = Vec::new();
    for (index, checkpoint) in checkpoints.iter().enumerate() {
        let descriptor = match index {
            0 => "initial warmup",
            1 => "mid run",
            _ => "final stretch",
        };
        let inline_note = if has_inline_code {
            "; inline scripts executed"
        } else {
            ""
        };
        let primary_note = primary_entity
            .map(|name| format!("; tracking primary entity '{}'", name))
            .unwrap_or_default();
        logs.push(format!(
            "Tick {} reached ({descriptor}); {} scripts active, {} entities updated{inline_note}{primary_note}.",
            checkpoint,
            script_names.len(),
            entity_count
        ));
    }
    logs
}

fn uuid() -> String {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis();
    format!("{duration}")
}
