use std::collections::HashMap;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use tauri::State;

pub const DEFAULT_USER_AGENT: &str =
    "OAuth poe2-local-pricecheck/1.9.0 (contact: kariamoss@users.noreply.github.com)";
pub const DEFAULT_TIMEOUT_MS: u64 = 15_000;
const MIN_TIMEOUT_MS: u64 = 500;
const MAX_TIMEOUT_MS: u64 = 120_000;

pub struct HttpClientState {
    pub client: reqwest::Client,
}

impl HttpClientState {
    pub fn new() -> Result<Self, String> {
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| format!("Failed to initialize reqwest client: {e}"))?;
        Ok(Self { client })
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequestPayload {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponsePayload {
    pub status: u16,
    pub headers: HashMap<String, String>,
    pub body: String,
}

pub fn build_header_map(headers: &HashMap<String, String>) -> Result<HeaderMap, String> {
    let mut map = HeaderMap::new();
    let mut has_user_agent = false;
    let mut has_accept = false;

    for (raw_name, raw_value) in headers {
        let lower = raw_name.trim().to_ascii_lowercase();
        if lower.is_empty() {
            continue;
        }
        if lower == "user-agent" {
            if raw_value.trim().is_empty() {
                continue;
            }
            has_user_agent = true;
        } else if lower == "accept" {
            if raw_value.trim().is_empty() {
                continue;
            }
            has_accept = true;
        }
        let name = HeaderName::from_bytes(lower.as_bytes())
            .map_err(|e| format!("Invalid header name '{raw_name}': {e}"))?;
        let value = HeaderValue::from_str(raw_value)
            .map_err(|e| format!("Invalid header value for '{raw_name}': {e}"))?;
        map.insert(name, value);
    }

    if !has_user_agent {
        map.insert(
            HeaderName::from_static("user-agent"),
            HeaderValue::from_static(DEFAULT_USER_AGENT),
        );
    }
    if !has_accept {
        map.insert(
            HeaderName::from_static("accept"),
            HeaderValue::from_static("application/json"),
        );
    }

    Ok(map)
}

pub fn normalize_response_headers(headers: &HeaderMap) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for (name, value) in headers {
        let key = name.as_str().to_ascii_lowercase();
        let val = value.to_str().unwrap_or_default();
        out.entry(key)
            .and_modify(|existing: &mut String| {
                if !existing.is_empty() && !val.is_empty() {
                    existing.push_str(", ");
                }
                existing.push_str(val);
            })
            .or_insert_with(|| val.to_string());
    }
    out
}

pub fn validate_request_url(raw_url: &str) -> Result<&str, String> {
    let trimmed = raw_url.trim();
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        Ok(trimmed)
    } else {
        Err(format!(
            "Unsupported URL scheme for '{raw_url}' (expected http:// or https://)"
        ))
    }
}

#[tauri::command]
pub async fn http_request(
    state: State<'_, HttpClientState>,
    request: HttpRequestPayload,
) -> Result<HttpResponsePayload, String> {
    let url = validate_request_url(&request.url)?;
    let method = Method::from_bytes(request.method.trim().to_ascii_uppercase().as_bytes())
        .map_err(|e| format!("Invalid HTTP method '{}': {e}", request.method))?;

    let header_map = build_header_map(&request.headers)?;
    let timeout_ms = request
        .timeout_ms
        .unwrap_or(DEFAULT_TIMEOUT_MS)
        .clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);

    let mut builder = state
        .client
        .request(method, url)
        .headers(header_map)
        .timeout(Duration::from_millis(timeout_ms));

    if let Some(body) = request.body {
        builder = builder.body(body);
    }

    let response = builder
        .send()
        .await
        .map_err(|e| format!("HTTP request failed for {}: {e}", request.url))?;

    let status = response.status().as_u16();
    let headers = normalize_response_headers(response.headers());
    let body = response
        .text()
        .await
        .map_err(|e| format!("Failed reading HTTP response body: {e}"))?;

    Ok(HttpResponsePayload {
        status,
        headers,
        body,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_header_map_injects_defaults_and_preserves_custom_cookie() {
        let mut input = HashMap::new();
        input.insert("Cookie".to_string(), "POESESSID=abc123".to_string());
        input.insert("Content-Type".to_string(), "application/json".to_string());

        let map = build_header_map(&input).expect("headers should build");
        assert_eq!(
            map.get("user-agent").and_then(|v| v.to_str().ok()),
            Some(DEFAULT_USER_AGENT)
        );
        assert_eq!(
            map.get("accept").and_then(|v| v.to_str().ok()),
            Some("application/json")
        );
        assert_eq!(
            map.get("cookie").and_then(|v| v.to_str().ok()),
            Some("POESESSID=abc123")
        );
    }

    #[test]
    fn build_header_map_preserves_lowercase_poesessid_cookie_for_trade2() {
        let mut input = HashMap::new();
        input.insert("user-agent".to_string(), DEFAULT_USER_AGENT.to_string());
        input.insert("accept".to_string(), "application/json".to_string());
        input.insert("content-type".to_string(), "application/json".to_string());
        input.insert("cookie".to_string(), "POESESSID=deadbeef0123456789".to_string());

        assert!(validate_request_url(
            "https://www.pathofexile.com/api/trade2/search/Conquerors%20of%20Wraeclast"
        )
        .is_ok());

        let map = build_header_map(&input).expect("trade2 headers should build");
        assert_eq!(
            map.get("cookie").and_then(|v| v.to_str().ok()),
            Some("POESESSID=deadbeef0123456789")
        );
        assert_eq!(
            map.get("content-type").and_then(|v| v.to_str().ok()),
            Some("application/json")
        );
    }

    #[test]
    fn build_header_map_respects_custom_user_agent() {
        let mut input = HashMap::new();
        input.insert("User-Agent".to_string(), "CustomAgent/2.0".to_string());

        let map = build_header_map(&input).expect("headers should build");
        assert_eq!(
            map.get("user-agent").and_then(|v| v.to_str().ok()),
            Some("CustomAgent/2.0")
        );
    }

    #[test]
    fn validate_request_url_allows_github_raw_and_gist_and_rejects_non_http() {
        assert!(validate_request_url(
            "https://raw.githubusercontent.com/kariamoss/poe2-pricecheck/meta-data/meta-weights.json"
        ).is_ok());
        assert!(validate_request_url(
            "https://gist.githubusercontent.com/user/123/raw/meta-weights.json"
        ).is_ok());
        assert!(validate_request_url("https://www.pathofexile.com/api/trade2/data/stats").is_ok());
        assert!(validate_request_url(
            "https://web.poecdn.com/api/currency-exchange/poe2/1797868800"
        ).is_ok());
        assert!(validate_request_url("file:///C:/Windows/win.ini").is_err());
    }
}
