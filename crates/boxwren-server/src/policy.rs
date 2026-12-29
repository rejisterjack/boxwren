use serde_json::json;
use std::time::Duration;

pub async fn preflight_keywarden(
    url: &str,
    account_id: &str,
    entry: &str,
) -> Result<(), super::ApiError> {
    let start = std::time::Instant::now();
    let result = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(1))
        .build()
        .map_err(|_| super::ApiError::unavailable())?
        .post(url)
        .json(&json!({"action":"boxwren.run","account_id":account_id,"entry":entry}))
        .send()
        .await;
    tracing::info!(elapsed_ms=start.elapsed().as_millis(),status=?result.as_ref().ok().map(|r|r.status()),"admission");
    match result {
        Ok(response) if response.status().is_success() => Ok(()),
        Ok(response) if matches!(response.status().as_u16(), 401 | 403) => {
            Err(super::ApiError::forbidden("policy denied"))
        }
        _ => Err(super::ApiError::unavailable()),
    }
}
