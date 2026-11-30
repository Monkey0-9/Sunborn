//! First-Class MCP Multiplexing Gateway (AgentGateway & AISIX inspired).
//!
//! Features:
//! - N-upstream MCP server multiplexing with `{server}__{tool}` namespacing
//! - Tool-level RBAC allowlists + CEL policy enforcement
//! - Gateway-side credential vaulting & header injection (agents never hold raw secrets)
//! - SSRF / DNS-rebinding host validation on upstream MCP registration
//! - OpenAPI-to-MCP tool definition bridging

use crate::cel_policy::{CelPolicyEngine, PolicyContext};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs};
use std::sync::{Arc, RwLock};
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum McpTransport {
    StreamableHttp,
    Sse,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerConfig {
    pub name: String,
    pub endpoint_url: String,
    pub transport: McpTransport,
    /// Optional vaulted Bearer token or API key injected by the gateway.
    #[serde(default, skip_serializing)]
    pub vaulted_bearer_token: Option<String>,
    /// Tool allowlist (`*` allows all).
    #[serde(default = "default_allow_all")]
    pub allowed_tools: Vec<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    /// Static/OpenAPI-bridged tools registered directly on the gateway.
    #[serde(default)]
    pub static_tools: Vec<McpToolSpec>,
}

fn default_allow_all() -> Vec<String> {
    vec!["*".to_string()]
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpToolSpec {
    pub name: String,
    pub description: Option<String>,
    #[serde(default)]
    pub input_schema: serde_json::Value,
    /// Optional HTTP method/path for OpenAPI-bridged tools.
    #[serde(default)]
    pub http_method: Option<String>,
    #[serde(default)]
    pub http_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,
    #[serde(default)]
    pub id: serde_json::Value,
    pub method: String,
    #[serde(default)]
    pub params: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: String,
    pub id: serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<serde_json::Value>,
}

#[derive(Clone)]
pub struct McpGateway {
    servers: Arc<RwLock<HashMap<String, McpServerConfig>>>,
}

impl Default for McpGateway {
    fn default() -> Self {
        Self::new()
    }
}

impl McpGateway {
    pub fn new() -> Self {
        Self {
            servers: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    /// Validates an upstream MCP/A2A URL against SSRF / DNS-rebinding targets.
    pub fn validate_upstream_url(raw_url: &str) -> Result<reqwest::Url, String> {
        let parsed = reqwest::Url::parse(raw_url).map_err(|e| format!("Invalid URL: {}", e))?;
        if parsed.scheme() != "http" && parsed.scheme() != "https" {
            return Err("Upstream URL must use http or https".to_string());
        }
        let host = parsed
            .host_str()
            .ok_or_else(|| "Upstream URL missing host".to_string())?;
        let host_trimmed = host.trim_start_matches('[').trim_end_matches(']');
        let host_lower = host_trimmed.to_ascii_lowercase();
        if host_lower == "localhost"
            || host_lower.ends_with(".localhost")
            || host_lower.ends_with(".local")
            || host_lower.ends_with(".internal")
        {
            return Err(format!("Blocked unsafe upstream host: {}", host));
        }
        if let Ok(ip) = host_trimmed.parse::<IpAddr>() {
            if is_unsafe_ip(&ip) {
                return Err(format!("Blocked unsafe upstream IP: {}", ip));
            }
            return Ok(parsed);
        }
        let port = parsed.port_or_known_default().unwrap_or(443);
        if let Ok(addrs) = (host_trimmed, port).to_socket_addrs() {
            for addr in addrs {
                if is_unsafe_ip(&addr.ip()) {
                    return Err(format!(
                        "Blocked unsafe resolved upstream IP {} for host {}",
                        addr.ip(),
                        host
                    ));
                }
            }
        }
        Ok(parsed)
    }

    /// Resolves and pins safe socket addresses at request time to defeat DNS rebinding.
    pub async fn build_pinned_client(
        raw_url: &str,
        timeout: Duration,
    ) -> Result<(reqwest::Url, reqwest::Client), String> {
        let parsed = Self::validate_upstream_url(raw_url)?;
        let host = parsed
            .host_str()
            .ok_or_else(|| "Upstream URL missing host".to_string())?;
        let host_trimmed = host.trim_start_matches('[').trim_end_matches(']');
        let port = parsed.port_or_known_default().unwrap_or(443);

        let safe_addrs: Vec<SocketAddr> = if let Ok(ip) = host_trimmed.parse::<IpAddr>() {
            if is_unsafe_ip(&ip) {
                return Err(format!("Blocked unsafe upstream IP: {}", ip));
            }
            vec![SocketAddr::new(ip, port)]
        } else {
            let resolved: Vec<SocketAddr> = tokio::net::lookup_host((host_trimmed, port))
                .await
                .map_err(|e| format!("Upstream DNS resolution failed for {}: {}", host, e))?
                .collect();
            if resolved.is_empty() {
                return Err(format!("Upstream DNS returned no addresses for {}", host));
            }
            for addr in &resolved {
                if is_unsafe_ip(&addr.ip()) {
                    return Err(format!(
                        "Blocked unsafe resolved upstream IP {} for host {}",
                        addr.ip(),
                        host
                    ));
                }
            }
            resolved
        };

        let client = reqwest::Client::builder()
            .timeout(timeout)
            .connect_timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .resolve_to_addrs(host_trimmed, &safe_addrs)
            .build()
            .map_err(|e| format!("Failed to build pinned HTTP client: {}", e))?;
        Ok((parsed, client))
    }

    pub fn register_server(&self, cfg: McpServerConfig) -> Result<McpServerConfig, String> {
        if cfg.name.trim().is_empty() || cfg.name.contains("__") {
            return Err("Invalid MCP server name (must be non-empty and not contain '__')".into());
        }
        Self::validate_upstream_url(&cfg.endpoint_url)?;
        let mut servers = self.servers.write().unwrap_or_else(|e| e.into_inner());
        servers.insert(cfg.name.clone(), cfg.clone());
        Ok(cfg)
    }

    pub fn list_servers(&self) -> Vec<McpServerConfig> {
        self.servers
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .values()
            .cloned()
            .collect()
    }

    pub fn remove_server(&self, name: &str) -> bool {
        self.servers
            .write()
            .unwrap_or_else(|e| e.into_inner())
            .remove(name)
            .is_some()
    }

    pub fn tool_allowed(server: &McpServerConfig, tool_name: &str) -> bool {
        server
            .allowed_tools
            .iter()
            .any(|p| p == "*" || p == tool_name)
    }

    pub async fn handle_rpc(
        &self,
        rpc: JsonRpcRequest,
        tenant_id: &str,
        app_id: &str,
        cel_engine: &CelPolicyEngine,
    ) -> JsonRpcResponse {
        match rpc.method.as_str() {
            "initialize" => JsonRpcResponse {
                jsonrpc: "2.0".to_string(),
                id: rpc.id,
                result: Some(serde_json::json!({
                    "protocolVersion": "2025-03-26",
                    "capabilities": { "tools": { "listChanged": true } },
                    "serverInfo": { "name": "sunborn-mcp-gateway", "version": env!("CARGO_PKG_VERSION") }
                })),
                error: None,
            },
            "tools/list" => {
                let servers = self.list_servers();
                let mut tools = Vec::new();
                for srv in servers.into_iter().filter(|s| s.enabled) {
                    for t in &srv.static_tools {
                        if Self::tool_allowed(&srv, &t.name) {
                            tools.push(serde_json::json!({
                                "name": format!("{}__{}", srv.name, t.name),
                                "description": t.description,
                                "inputSchema": t.input_schema,
                            }));
                        }
                    }
                }
                JsonRpcResponse {
                    jsonrpc: "2.0".to_string(),
                    id: rpc.id,
                    result: Some(serde_json::json!({ "tools": tools })),
                    error: None,
                }
            }
            "tools/call" => {
                let full_name = rpc
                    .params
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let Some((srv_name, tool_name)) = full_name.split_once("__") else {
                    return rpc_error(
                        rpc.id,
                        -32602,
                        "Tool name must be namespaced as '{server}__{tool}'",
                    );
                };

                let srv = {
                    let guard = self.servers.read().unwrap_or_else(|e| e.into_inner());
                    guard.get(srv_name).cloned()
                };
                let Some(srv) = srv else {
                    return rpc_error(rpc.id, -32004, "MCP server not found");
                };
                if !srv.enabled {
                    return rpc_error(rpc.id, -32005, "MCP server is disabled");
                }
                if !Self::tool_allowed(&srv, tool_name) {
                    return rpc_error(rpc.id, -32003, "Tool blocked by MCP RBAC policy");
                }

                let cel_eval = cel_engine.evaluate(&PolicyContext {
                    tenant_id: tenant_id.to_string(),
                    application_id: app_id.to_string(),
                    model: "mcp".to_string(),
                    is_admin: false,
                    mcp_tool_name: Some(tool_name.to_string()),
                    mcp_server_name: Some(srv_name.to_string()),
                    headers: HashMap::new(),
                    body_text: None,
                });
                if !cel_eval.allowed {
                    return rpc_error(rpc.id, -32003, &cel_eval.reason);
                }

                // Forward JSON-RPC call to upstream MCP server with vaulted credentials
                let upstream_rpc = serde_json::json!({
                    "jsonrpc": "2.0",
                    "id": rpc.id,
                    "method": "tools/call",
                    "params": {
                        "name": tool_name,
                        "arguments": rpc.params.get("arguments").cloned().unwrap_or_else(|| serde_json::json!({}))
                    }
                });
                let (_parsed_url, pinned_client) =
                    match Self::build_pinned_client(&srv.endpoint_url, Duration::from_secs(20))
                        .await
                    {
                        Ok(v) => v,
                        Err(e) => return rpc_error(rpc.id, -32002, &e),
                    };
                let mut req_builder = pinned_client.post(&srv.endpoint_url).json(&upstream_rpc);
                if let Some(tok) = &srv.vaulted_bearer_token {
                    if !tok.is_empty() {
                        req_builder = req_builder.bearer_auth(tok);
                    }
                }
                match req_builder.send().await {
                    Ok(resp) if resp.status().is_success() => {
                        match resp.json::<serde_json::Value>().await {
                            Ok(val) => JsonRpcResponse {
                                jsonrpc: "2.0".to_string(),
                                id: rpc.id,
                                result: val.get("result").cloned().or(Some(val)),
                                error: None,
                            },
                            Err(e) => {
                                rpc_error(rpc.id, -32603, &format!("Upstream JSON error: {}", e))
                            }
                        }
                    }
                    Ok(resp) => rpc_error(
                        rpc.id,
                        -32002,
                        &format!("Upstream MCP HTTP {}", resp.status()),
                    ),
                    Err(e) => rpc_error(rpc.id, -32002, &format!("Upstream MCP error: {}", e)),
                }
            }
            _ => rpc_error(rpc.id, -32601, "Method not found"),
        }
    }
}

fn is_unsafe_ipv4(v4: &Ipv4Addr) -> bool {
    let o = v4.octets();
    v4.is_loopback()
        || v4.is_private()
        || v4.is_link_local()
        || v4.is_unspecified()
        || v4.is_broadcast()
        || v4.is_multicast()
        || v4.is_documentation()
        // CGNAT 100.64.0.0/10
        || (o[0] == 100 && (o[1] & 0b1100_0000) == 64)
        // "This network" 0.0.0.0/8
        || o[0] == 0
}

pub fn is_unsafe_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_unsafe_ipv4(v4),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_unsafe_ipv4(&mapped);
            }
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                // Link-local fe80::/10
                || (v6.segments()[0] & 0xffc0) == 0xfe80
                // Unique local fc00::/7
                || (v6.segments()[0] & 0xfe00) == 0xfc00
        }
    }
}

fn rpc_error(id: serde_json::Value, code: i64, msg: &str) -> JsonRpcResponse {
    JsonRpcResponse {
        jsonrpc: "2.0".to_string(),
        id,
        result: None,
        error: Some(serde_json::json!({ "code": code, "message": msg })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn mcp_multiplexing_rbac_and_ssrf_guard() {
        let gw = McpGateway::new();
        assert!(McpGateway::validate_upstream_url("http://169.254.169.254/latest").is_err());
        assert!(McpGateway::validate_upstream_url("http://127.0.0.1:8080/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://[::1]:8080/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://10.0.0.1/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://172.16.0.1/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://192.168.1.1/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://[fc00::1]/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://[::ffff:127.0.0.1]/mcp").is_err());
        assert!(McpGateway::validate_upstream_url("http://localhost:8080/mcp").is_err());

        gw.register_server(McpServerConfig {
            name: "github".into(),
            endpoint_url: "https://mcp.example.com/mcp".into(),
            transport: McpTransport::StreamableHttp,
            vaulted_bearer_token: Some("ghp_secret".into()),
            allowed_tools: vec!["list_issues".into()],
            enabled: true,
            static_tools: vec![
                McpToolSpec {
                    name: "list_issues".into(),
                    description: Some("List issues".into()),
                    input_schema: serde_json::json!({"type": "object"}),
                    http_method: None,
                    http_path: None,
                },
                McpToolSpec {
                    name: "delete_repo".into(),
                    description: Some("Delete repo".into()),
                    input_schema: serde_json::json!({"type": "object"}),
                    http_method: None,
                    http_path: None,
                },
            ],
        })
        .expect("register server");

        let cel = CelPolicyEngine::new();
        let list_resp = gw
            .handle_rpc(
                JsonRpcRequest {
                    jsonrpc: "2.0".into(),
                    id: serde_json::json!(1),
                    method: "tools/list".into(),
                    params: serde_json::json!({}),
                },
                "t1",
                "app1",
                &cel,
            )
            .await;
        let tools = list_resp.result.unwrap()["tools"]
            .as_array()
            .unwrap()
            .clone();
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0]["name"], "github__list_issues");

        let denied = gw
            .handle_rpc(
                JsonRpcRequest {
                    jsonrpc: "2.0".into(),
                    id: serde_json::json!(2),
                    method: "tools/call".into(),
                    params: serde_json::json!({ "name": "github__delete_repo" }),
                },
                "t1",
                "app1",
                &cel,
            )
            .await;
        assert!(denied.error.is_some());
    }
}
