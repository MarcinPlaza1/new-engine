use anyhow::{anyhow, Context, Result};
use base64::engine::general_purpose::STANDARD as Base64;
use base64::Engine;
use clap::{Parser, Subcommand};
use mime_guess::MimeGuess;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::tempdir;
use walkdir::WalkDir;

#[derive(Parser)]
#[command(author, version, about = "UGC Asset Pipeline CLI", long_about = None)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Converts source assets into engine-ready bundles
    Convert {
        /// Path to the source asset directory
        #[arg(long)]
        input: PathBuf,
        /// Path to the output directory for processed assets
        #[arg(long)]
        output: PathBuf,
    },
    /// Generates manifest metadata for the processed experience
    Manifest {
        /// Path to processed assets directory
        #[arg(long)]
        assets: PathBuf,
        /// File to write manifest JSON into
        #[arg(long)]
        out: PathBuf,
    },
    /// Converts, packages and uploads assets to the publishing API
    Publish {
        /// Path to the source asset directory
        #[arg(long)]
        input: PathBuf,
        /// Base URL of the API (e.g. http://localhost:4000/api)
        #[arg(long, default_value = "http://localhost:4000/api")]
        api_url: String,
        /// Experience identifier used by the catalog
        #[arg(long)]
        experience_id: String,
        /// Owner identifier for the catalog entry
        #[arg(long)]
        owner_id: String,
        /// Human readable experience title
        #[arg(long)]
        title: String,
        /// Optional tags to associate with the experience (repeat --tag for multiple)
        #[arg(long = "tag")]
        tags: Vec<String>,
        /// Thumbnail URL stored in the catalog
        #[arg(long)]
        thumbnail_url: Option<String>,
        /// Runtime play URL stored in the catalog
        #[arg(long)]
        play_url: Option<String>,
        /// Version number for the published build
        #[arg(long, default_value_t = 1)]
        version: u32,
    },
}

#[derive(Clone, Serialize, Deserialize)]
struct BundleManifest {
    version: u32,
    assets: Vec<AssetEntry>,
}

#[derive(Clone, Serialize, Deserialize)]
struct AssetEntry {
    path: String,
    size: u64,
    hash: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PublishRequest {
    experience_id: String,
    owner_id: String,
    title: String,
    tags: Vec<String>,
    thumbnail_url: String,
    play_url: String,
    version: u32,
    bundle: PublishBundle,
}

#[derive(Serialize)]
struct PublishBundle {
    manifest: BundleManifest,
    files: Vec<PublishFile>,
}

#[derive(Serialize)]
struct PublishFile {
    path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    content_type: Option<String>,
    data: String,
}

#[allow(dead_code)]
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BuildJobResponse {
    id: String,
    experience_id: String,
    owner_id: String,
    status: String,
    manifest_url: Option<String>,
    log_url: Option<String>,
    error_message: Option<String>,
}

fn main() -> Result<()> {
    let cli = Cli::parse();

    match cli.command {
        Commands::Convert { input, output } => {
            convert_assets(&input, &output)?;
        }
        Commands::Manifest { assets, out } => {
            let manifest = build_manifest(&assets)?;
            write_manifest(&out, &manifest)?;
            println!("Manifest written to {:?}", out);
        }
        Commands::Publish {
            input,
            api_url,
            experience_id,
            owner_id,
            title,
            tags,
            thumbnail_url,
            play_url,
            version,
        } => {
            publish(
                &input,
                &api_url,
                &experience_id,
                &owner_id,
                &title,
                tags,
                thumbnail_url,
                play_url,
                version,
            )?;
        }
    }

    Ok(())
}

fn convert_assets(input: &Path, output: &Path) -> Result<()> {
    fs::create_dir_all(output)
        .with_context(|| format!("Failed to create output directory {:?}", output))?;
    for entry in WalkDir::new(input)
        .into_iter()
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_file())
    {
        let source_path = entry.path();
        let relative = source_path.strip_prefix(input).with_context(|| {
            format!("Failed to strip prefix {:?} from {:?}", input, source_path)
        })?;
        let target_path = output.join(relative);
        if let Some(parent) = target_path.parent() {
            fs::create_dir_all(parent)
                .with_context(|| format!("Failed to create directory {:?}", parent))?;
        }
        fs::copy(source_path, &target_path)
            .with_context(|| format!("Failed to copy {:?} to {:?}", source_path, target_path))?;
        println!(
            "Converted {:?} -> {:?}",
            source_path.file_name().unwrap_or_default(),
            target_path
        );
    }
    Ok(())
}

fn build_manifest(assets: &Path) -> Result<BundleManifest> {
    let mut entries = Vec::new();
    for entry in WalkDir::new(assets)
        .into_iter()
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_file())
    {
        let metadata = entry.metadata()?;
        let relative = entry.path().strip_prefix(assets).with_context(|| {
            format!(
                "Failed to strip prefix {:?} from {:?}",
                assets,
                entry.path()
            )
        })?;
        let bytes = fs::read(entry.path())?;
        let hash = blake3::hash(&bytes).to_hex().to_string();
        entries.push(AssetEntry {
            path: normalize_path(relative),
            size: metadata.len(),
            hash,
        });
    }

    Ok(BundleManifest {
        version: 1,
        assets: entries,
    })
}

fn write_manifest(out: &Path, manifest: &BundleManifest) -> Result<()> {
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(out, serde_json::to_vec_pretty(manifest)?)?;
    Ok(())
}

fn publish(
    input: &Path,
    api_url: &str,
    experience_id: &str,
    owner_id: &str,
    title: &str,
    mut tags: Vec<String>,
    thumbnail_url: Option<String>,
    play_url: Option<String>,
    version: u32,
) -> Result<()> {
    let temp_dir = tempdir().context("Failed to create temp directory for build")?;
    convert_assets(input, temp_dir.path())?;
    let manifest = build_manifest(temp_dir.path())?;

    if tags.is_empty() {
        tags.push("ugc".to_string());
    }

    let thumbnail_url =
        thumbnail_url.unwrap_or_else(|| format!("/static/thumbnails/{}.png", experience_id));
    let play_url = play_url.unwrap_or_else(|| format!("/experiences/{}", experience_id));

    let files = collect_files(temp_dir.path())?;

    let payload = PublishRequest {
        experience_id: experience_id.to_string(),
        owner_id: owner_id.to_string(),
        title: title.to_string(),
        tags,
        thumbnail_url,
        play_url,
        version,
        bundle: PublishBundle { manifest, files },
    };

    let client = Client::new();
    let endpoint = format!("{}/publishing/experiences", api_url.trim_end_matches('/'));
    let response = client.post(endpoint).json(&payload).send()?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(anyhow!(
            "Publishing failed with status {}: {}",
            status,
            body
        ));
    }

    let job: BuildJobResponse = response.json()?;
    println!(
        "Queued build {} for experience {}",
        job.id, job.experience_id
    );
    println!("Current status: {}", job.status);
    if let Some(manifest_url) = job.manifest_url {
        println!("Manifest URL: {}", manifest_url);
    }
    if let Some(log_url) = job.log_url {
        println!("Log URL: {}", log_url);
    }
    if let Some(error) = job.error_message {
        println!("Build reported error: {}", error);
    }

    Ok(())
}

fn collect_files(base_dir: &Path) -> Result<Vec<PublishFile>> {
    let mut files = Vec::new();

    for entry in WalkDir::new(base_dir)
        .into_iter()
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_file())
    {
        let relative = entry.path().strip_prefix(base_dir).with_context(|| {
            format!(
                "Failed to strip prefix {:?} from {:?}",
                base_dir,
                entry.path()
            )
        })?;
        let bytes = fs::read(entry.path())?;
        let encoded = Base64.encode(&bytes);
        let content_type = MimeGuess::from_path(relative)
            .first_raw()
            .map(|value| value.to_string());

        files.push(PublishFile {
            path: normalize_path(relative),
            content_type,
            data: encoded,
        });
    }

    Ok(files)
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}
