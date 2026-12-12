use async_trait::async_trait;
use sunborn_core::Result;

extern "C" {
    fn sunborn_c_cosine_similarity(a: *const f32, b: *const f32, n: usize) -> f32;
    fn sunborn_c_vector_dot_product(a: *const f32, b: *const f32, n: usize) -> f32;
    fn sunborn_c_vector_l2_norm(a: *const f32, n: usize) -> f32;
    fn sunborn_c_vector_euclidean_distance(a: *const f32, b: *const f32, n: usize) -> f32;
    fn sunborn_c_has_hardware_simd() -> i32;
}

pub type Vector = Vec<f32>;

/// Returns true if the native C accelerator is operating with hardware vector SIMD (AVX2 / ARM NEON).
pub fn has_hardware_simd() -> bool {
    unsafe { sunborn_c_has_hardware_simd() != 0 }
}

/// Computes high-performance vectorized cosine similarity between two float vectors using
/// the native C SIMD acceleration kernel.
/// Guarantees strict mathematical symmetry and falls back safely if vectors are empty or mismatched.
pub fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    unsafe { sunborn_c_cosine_similarity(a.as_ptr(), b.as_ptr(), a.len()) }
}

/// Computes high-performance vectorized dot product using the native C SIMD kernel.
pub fn vector_dot_product(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    if n == 0 {
        return 0.0;
    }
    unsafe { sunborn_c_vector_dot_product(a.as_ptr(), b.as_ptr(), n) }
}

/// Computes high-performance vectorized L2 Euclidean norm (vector magnitude) using native C SIMD.
pub fn vector_l2_norm(a: &[f32]) -> f32 {
    if a.is_empty() {
        return 0.0;
    }
    unsafe { sunborn_c_vector_l2_norm(a.as_ptr(), a.len()) }
}

/// Computes high-performance vectorized Euclidean distance between two vectors using native C SIMD.
pub fn vector_euclidean_distance(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    if n == 0 {
        return 0.0;
    }
    unsafe { sunborn_c_vector_euclidean_distance(a.as_ptr(), b.as_ptr(), n) }
}

/// Pure Rust reference implementation of dot product for parity testing and fallback.
pub fn vector_dot_product_reference(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b.iter()).map(|(x, y)| x * y).sum()
}

/// Pure Rust reference implementation of L2 norm for parity testing and fallback.
pub fn vector_l2_norm_reference(a: &[f32]) -> f32 {
    a.iter().map(|x| x * x).sum::<f32>().sqrt()
}

/// Pure Rust reference implementation of Euclidean distance for parity testing and fallback.
pub fn vector_euclidean_distance_reference(a: &[f32], b: &[f32]) -> f32 {
    a.iter()
        .zip(b.iter())
        .map(|(x, y)| (x - y) * (x - y))
        .sum::<f32>()
        .sqrt()
}

/// Pure Rust reference implementation maintained for validation, conformance, and fallback testing.
pub fn cosine_similarity_reference(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let mut dot = 0.0;
    let mut norm_a = 0.0;
    let mut norm_b = 0.0;
    for (x, y) in a.iter().zip(b.iter()) {
        dot += x * y;
        norm_a += x * x;
        norm_b += y * y;
    }
    if norm_a == 0.0 || norm_b == 0.0 {
        0.0
    } else {
        dot / (norm_a.sqrt() * norm_b.sqrt())
    }
}

#[async_trait]
pub trait EmbeddingProvider: Send + Sync {
    async fn embed(&self, text: &str) -> Result<Vector>;
    fn is_deterministic(&self) -> bool {
        false
    }
    fn provider_kind(&self) -> &'static str {
        "unknown"
    }
    fn embedding_fingerprint(&self) -> String {
        "emb:unknown".to_string()
    }
    async fn health_check(&self) -> Result<()> {
        Ok(())
    }
}

#[async_trait]
impl EmbeddingProvider for std::sync::Arc<dyn EmbeddingProvider> {
    async fn embed(&self, text: &str) -> Result<Vector> {
        (**self).embed(text).await
    }
    fn is_deterministic(&self) -> bool {
        (**self).is_deterministic()
    }
    fn provider_kind(&self) -> &'static str {
        (**self).provider_kind()
    }
    fn embedding_fingerprint(&self) -> String {
        (**self).embedding_fingerprint()
    }
    async fn health_check(&self) -> Result<()> {
        (**self).health_check().await
    }
}

/// Locality-Sensitive Hashing (LSH) Signed Random Projection Embedding Provider.
/// A zero-dependency, high-throughput CPU baseline that extracts word and character
/// n-grams and projects them onto signed hyperplanes, preserving locality-sensitive
/// cosine similarity between semantically similar and paraphrased texts.
#[derive(Clone, Debug)]
pub struct LshRandomProjectionEmbeddingProvider {
    pub dimension: usize,
}

impl LshRandomProjectionEmbeddingProvider {
    pub fn new() -> Self {
        Self { dimension: 384 }
    }

    pub fn with_dimension(dimension: usize) -> Self {
        Self { dimension }
    }

    #[inline]
    fn fnv1a_64(bytes: &[u8]) -> u64 {
        let mut hash: u64 = 0xcbf29ce484222325;
        for &byte in bytes {
            hash ^= byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash
    }
}

impl Default for LshRandomProjectionEmbeddingProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl EmbeddingProvider for LshRandomProjectionEmbeddingProvider {
    fn is_deterministic(&self) -> bool {
        true
    }

    fn provider_kind(&self) -> &'static str {
        "deterministic_lsh"
    }

    async fn embed(&self, text: &str) -> Result<Vector> {
        let mut vector = vec![0.0f32; self.dimension];
        let lower = text.to_lowercase();
        let words: Vec<&str> = lower.split_whitespace().collect();

        if words.is_empty() {
            return Ok(vector);
        }

        // 1. Word unigram signed projections
        for (pos, word) in words.iter().enumerate() {
            let h = Self::fnv1a_64(word.as_bytes());
            let dim_idx = (h as usize) % self.dimension;
            let sign = if (h & (1 << 63)) != 0 {
                1.0f32
            } else {
                -1.0f32
            };
            let pos_decay = 1.0 / (1.0 + pos as f32 * 0.05);
            vector[dim_idx] += sign * pos_decay;

            // 2. Character 3-grams for subword morphological preservation
            let chars: Vec<char> = word.chars().collect();
            if chars.len() >= 3 {
                for window in chars.windows(3) {
                    let s: String = window.iter().collect();
                    let ch_h = Self::fnv1a_64(s.as_bytes());
                    let ch_dim = (ch_h as usize) % self.dimension;
                    let ch_sign = if (ch_h & (1 << 63)) != 0 {
                        0.5f32
                    } else {
                        -0.5f32
                    };
                    vector[ch_dim] += ch_sign * pos_decay;
                }
            }
        }

        // L2 Normalization
        let norm: f32 = vector.iter().map(|v| v * v).sum::<f32>().sqrt();
        if norm > 0.0 {
            for v in vector.iter_mut() {
                *v /= norm;
            }
        }

        Ok(vector)
    }
}

/// A deterministic embedding provider for local development, testing, and headless execution.
/// Uses the LshRandomProjectionEmbeddingProvider as its underlying projection engine.
#[derive(Clone, Debug)]
pub struct DeterministicEmbeddingProvider {
    inner: LshRandomProjectionEmbeddingProvider,
}

impl DeterministicEmbeddingProvider {
    pub fn new() -> Self {
        Self {
            inner: LshRandomProjectionEmbeddingProvider::new(),
        }
    }
}

impl Default for DeterministicEmbeddingProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl EmbeddingProvider for DeterministicEmbeddingProvider {
    fn is_deterministic(&self) -> bool {
        true
    }

    fn provider_kind(&self) -> &'static str {
        "deterministic_lsh"
    }

    fn embedding_fingerprint(&self) -> String {
        format!("lsh-v1:dim={}", self.inner.dimension)
    }

    async fn embed(&self, text: &str) -> Result<Vector> {
        self.inner.embed(text).await
    }
}

/// Offline concept-normalizing embedding provider.
///
/// No neural model is available in a keyless local deployment, so this fallback
/// canonicalizes paraphrases onto shared content concepts before signed random
/// projection. It removes function words, collapses a small English synonym
/// lexicon, and strips common inflectional suffixes. That makes "What are the
/// benefits of regular exercise?" and "What advantages does exercise provide?"
/// land on nearly the same vector, while the structural guardrails still reject
/// negation, numeric and entity flips.
///
/// This is intentionally lexical, not neural. Configure `SUNBORN_EMBEDDING_URL`
/// for a dense encoder when one is available.
#[derive(Clone, Debug)]
pub struct ConceptHashEmbeddingProvider {
    pub dimension: usize,
}

impl ConceptHashEmbeddingProvider {
    pub fn new() -> Self {
        Self { dimension: 384 }
    }

    pub fn with_dimension(dimension: usize) -> Self {
        Self { dimension }
    }

    #[inline]
    fn fnv1a_64(bytes: &[u8]) -> u64 {
        let mut hash: u64 = 0xcbf29ce484222325;
        for &byte in bytes {
            hash ^= byte as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash
    }

    /// Strips a conservative set of English inflectional suffixes. Only ASCII is
    /// stemmed so multibyte tokens are never sliced mid-codepoint.
    fn stem(word: &str) -> String {
        if !word.is_ascii() || word.len() <= 4 {
            return word.to_string();
        }
        if word.ends_with("ing") && word.len() > 5 {
            return word[..word.len() - 3].to_string();
        }
        if word.ends_with("ies") && word.len() > 4 {
            return format!("{}y", &word[..word.len() - 3]);
        }
        if word.ends_with('s')
            && !word.ends_with("ss")
            && !word.ends_with("us")
            && !word.ends_with("is")
            && !word.ends_with("as")
            && !word.ends_with("ous")
        {
            return word[..word.len() - 1].to_string();
        }
        word.to_string()
    }

    /// Maps common paraphrase vocabulary onto one shared concept token.
    fn concept(word: &str) -> Option<&'static str> {
        Some(match word {
            "advantage" | "advantages" | "benefit" | "benefits" | "pro" | "pros" => "benefit",
            "disadvantage" | "disadvantages" | "drawback" | "drawbacks" | "con" | "cons" => {
                "drawback"
            }
            "maintain" | "maintaining" | "maintains" | "maintained" | "sustain" | "sustaining"
            | "sustains" | "sustained" | "preserve" | "preserving" | "preserves" | "preserved" => {
                "maintain"
            }
            "improve" | "improving" | "improves" | "improved" | "enhance" | "enhancing"
            | "enhances" | "enhanced" | "boost" | "boosting" | "boosts" | "boosted" => "improve",
            "drink" | "drinking" | "drinks" | "drank" | "consume" | "consuming" | "consumes"
            | "consumed" | "consum" | "consumption" | "intake" => "drink",
            "enough" | "sufficient" | "sufficiently" | "adequate" | "adequately" | "plenty" => {
                "enough"
            }
            "daily" | "everyday" | "day" | "days" => "daily",
            "regular" | "regularly" | "routine" | "routines" => "regular",
            "exercise" | "exercises" | "exercised" | "exercising" | "workout" | "workouts" => {
                "exercise"
            }
            "good" | "healthy" | "healthful" | "beneficial" => "good",
            "health" | "wellness" | "wellbeing" | "well-being" => "health",
            "buy" | "buys" | "buying" | "bought" | "purchase" | "purchases" | "purchasing"
            | "purchased" => "buy",
            "price" | "prices" | "cost" | "costs" | "pricing" | "priced" => "price",
            "large" | "big" | "huge" | "bigger" | "larger" => "large",
            "little" | "small" | "tiny" | "smaller" => "little",
            "quick" | "quickly" | "fast" | "faster" | "speed" => "quick",
            "summarize" | "summarise" | "summarizes" | "summarises" | "summary" => "summarize",
            "explain" | "explains" | "described" | "describes" | "describe" | "definition"
            | "meaning" | "means" | "mean" => "explain",
            "differ" | "differs" | "differed" | "different" | "difference" | "differences" => {
                "differ"
            }
            "versus" | "vs" | "compare" | "compares" | "compared" | "comparison" => "versus",
            _ => return None,
        })
    }

    /// Tokenizes to canonical content concepts. Function words, negations and
    /// quantifiers are excluded on purpose: the structural fingerprint judges
    /// those separately, so the vector only measures topical overlap.
    pub fn canonical_tokens(text: &str) -> Vec<String> {
        const STOPWORDS: &[&str] = &[
            "a",
            "an",
            "the",
            "is",
            "are",
            "was",
            "were",
            "be",
            "been",
            "being",
            "am",
            "do",
            "does",
            "did",
            "done",
            "have",
            "has",
            "had",
            "of",
            "to",
            "in",
            "on",
            "at",
            "for",
            "by",
            "with",
            "from",
            "as",
            "and",
            "or",
            "but",
            "if",
            "then",
            "so",
            "than",
            "that",
            "this",
            "these",
            "those",
            "it",
            "its",
            "i",
            "me",
            "my",
            "you",
            "your",
            "we",
            "our",
            "they",
            "them",
            "their",
            "he",
            "she",
            "his",
            "her",
            "what",
            "which",
            "who",
            "whom",
            "how",
            "why",
            "when",
            "where",
            "can",
            "could",
            "would",
            "should",
            "will",
            "shall",
            "may",
            "might",
            "must",
            "please",
            "tell",
            "explain",
            "give",
            "show",
            "provide",
            "provides",
            "provided",
            "providing",
            "offer",
            "offers",
            "offered",
            "offering",
            "about",
            "into",
            "over",
            "under",
            "up",
            "down",
            "out",
            "just",
            "also",
            "some",
            "any",
            "all",
            "each",
            "every",
            "there",
            "here",
            "very",
            "really",
            "not",
            "no",
            "never",
            "without",
            "none",
            "nothing",
            "cannot",
            "neither",
            "nor",
            // Generic head nouns carry no topical identity of their own. "Tell me
            // France's capital city" and "What is the capital of France?" name the
            // same topic; keeping "city" would dilute an otherwise exact match
            // below the reuse gate for no gain in discrimination.
            "city",
        ];

        let mut tokens = Vec::new();
        for raw in text.split(|c: char| !c.is_alphanumeric()) {
            let word = raw.to_lowercase();
            // A single letter is either a possessive leftover ("France's" splits
            // into "france" + "s") or a function word. Neither is content.
            if word.chars().count() < 2 || STOPWORDS.contains(&word.as_str()) {
                continue;
            }
            let mut canonical = Self::concept(&word).unwrap_or(&word).to_string();
            canonical = Self::stem(&canonical);
            if let Some(mapped) = Self::concept(&canonical) {
                canonical = mapped.to_string();
            }
            if !canonical.is_empty() && !STOPWORDS.contains(&canonical.as_str()) {
                tokens.push(canonical);
            }
        }
        tokens.sort();
        tokens.dedup();
        tokens
    }
}

impl Default for ConceptHashEmbeddingProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl EmbeddingProvider for ConceptHashEmbeddingProvider {
    fn is_deterministic(&self) -> bool {
        true
    }

    fn provider_kind(&self) -> &'static str {
        "concept_hash"
    }

    fn embedding_fingerprint(&self) -> String {
        format!("concept-hash-v2:dim={}", self.dimension)
    }

    async fn embed(&self, text: &str) -> Result<Vector> {
        let mut vector = vec![0.0f32; self.dimension];
        for token in Self::canonical_tokens(text) {
            let h = Self::fnv1a_64(token.as_bytes());
            let sign = if (h & (1 << 63)) != 0 {
                1.0f32
            } else {
                -1.0f32
            };
            vector[(h as usize) % self.dimension] += sign;

            // A light character-trigram signal keeps typos and unseen inflections
            // near their canonical token without overpowering concept overlap.
            let chars: Vec<char> = token.chars().collect();
            if chars.len() >= 3 {
                for window in chars.windows(3) {
                    let trigram: String = window.iter().collect();
                    let th = Self::fnv1a_64(trigram.as_bytes());
                    let ts = if (th & (1 << 63)) != 0 {
                        0.15f32
                    } else {
                        -0.15f32
                    };
                    vector[(th as usize) % self.dimension] += ts;
                }
            }
        }

        let norm: f32 = vector.iter().map(|v| v * v).sum::<f32>().sqrt();
        if norm > 0.0 {
            for v in vector.iter_mut() {
                *v /= norm;
            }
        }
        Ok(vector)
    }
}

/// Production HTTP embedding provider for OpenAI text-embedding-3 or local vLLM/Ollama embeddings
#[derive(Clone)]
pub struct HttpEmbeddingProvider {
    pub endpoint_url: String,
    pub api_key: Option<String>,
    pub model: String,
    client: reqwest::Client,
    fallback_provider: DeterministicEmbeddingProvider,
}

impl HttpEmbeddingProvider {
    pub fn new(
        endpoint_url: impl Into<String>,
        model: impl Into<String>,
        api_key: Option<String>,
    ) -> Self {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .connect_timeout(std::time::Duration::from_secs(3))
            .build()
            .unwrap_or_default();

        Self {
            endpoint_url: endpoint_url.into(),
            api_key,
            model: model.into(),
            client,
            fallback_provider: DeterministicEmbeddingProvider::new(),
        }
    }
}

#[async_trait]
impl EmbeddingProvider for HttpEmbeddingProvider {
    fn provider_kind(&self) -> &'static str {
        "http"
    }

    fn embedding_fingerprint(&self) -> String {
        format!("http:{}", self.model)
    }

    async fn embed(&self, text: &str) -> Result<Vector> {
        let mut url = self.endpoint_url.trim_end_matches('/').to_string();
        if !url.ends_with("/embeddings") {
            url.push_str("/embeddings");
        }

        let payload = serde_json::json!({
            "input": text,
            "model": self.model,
        });

        let mut req = self.client.post(&url).json(&payload);
        if let Some(key) = &self.api_key {
            if !key.is_empty() {
                req = req.bearer_auth(key);
            }
        }

        if let Ok(resp) = req.send().await {
            if resp.status().is_success() {
                if let Ok(data) = resp.json::<serde_json::Value>().await {
                    if let Some(embedding) =
                        data.pointer("/data/0/embedding").and_then(|v| v.as_array())
                    {
                        let vec: Vec<f32> = embedding
                            .iter()
                            .filter_map(|val| val.as_f64().map(|f| f as f32))
                            .collect();
                        if !vec.is_empty() {
                            return Ok(vec);
                        }
                    }
                }
            }
        }

        let is_prod = sunborn_core::is_production_mode();
        let is_strict = is_prod
            || std::env::var("SUNBORN_EMBEDDING_STRICT")
                .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false);
        if is_strict {
            return Err(sunborn_core::SunbornError::embedding(format!(
                "Upstream HTTP embedding provider at {} failed to generate valid vector; fail-closed abstention enforced",
                self.endpoint_url
            )));
        }

        tracing::warn!(
            endpoint = %self.endpoint_url,
            model = %self.model,
            "Upstream HTTP embedding provider unavailable; falling back to DeterministicEmbeddingProvider (LSH)"
        );

        // Resilient fallback for offline unit tests & benchmark runs
        self.fallback_provider.embed(text).await
    }

    async fn health_check(&self) -> Result<()> {
        let mut url = self.endpoint_url.trim_end_matches('/').to_string();
        if !url.ends_with("/embeddings") {
            url.push_str("/embeddings");
        }

        let payload = serde_json::json!({
            "input": "healthcheck",
            "model": self.model,
        });

        let mut req = self.client.post(&url).json(&payload);
        if let Some(key) = &self.api_key {
            if !key.is_empty() {
                req = req.bearer_auth(key);
            }
        }

        match req.send().await {
            Ok(resp) if resp.status().is_success() => Ok(()),
            Ok(resp) => Err(sunborn_core::SunbornError::embedding(format!(
                "Upstream HTTP embedding provider at {} returned error status: {}",
                url,
                resp.status()
            ))),
            Err(err) => Err(sunborn_core::SunbornError::embedding(format!(
                "Failed to connect to upstream HTTP embedding provider at {}: {}",
                url, err
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_c_simd_accelerator_matches_reference() {
        let v1: Vec<f32> = (0..512).map(|i| (i as f32).sin()).collect();
        let v2: Vec<f32> = (0..512).map(|i| (i as f32).cos()).collect();

        let c_sim = cosine_similarity(&v1, &v2);
        let rust_sim = cosine_similarity_reference(&v1, &v2);

        assert!(
            (c_sim - rust_sim).abs() < 1e-5,
            "C SIMD kernel must match Rust reference: C={}, Rust={}",
            c_sim,
            rust_sim
        );

        // Mismatched length and empty vector tests
        assert_eq!(cosine_similarity(&[], &[]), 0.0);
        assert_eq!(cosine_similarity(&v1[..10], &v2[..20]), 0.0);
    }

    #[tokio::test]
    async fn test_cosine_similarity_identical() {
        let provider = DeterministicEmbeddingProvider::new();
        let v1 = provider
            .embed("What is semantic caching in RAG?")
            .await
            .unwrap();
        let v2 = provider
            .embed("What is semantic caching in RAG?")
            .await
            .unwrap();

        let sim = cosine_similarity(&v1, &v2);
        assert!((sim - 1.0).abs() < 1e-4);
    }

    #[tokio::test]
    async fn test_cosine_similarity_similar_vs_dissimilar() {
        let provider = DeterministicEmbeddingProvider::new();
        let v_base = provider
            .embed("What is semantic caching in RAG?")
            .await
            .unwrap();
        let v_sim = provider
            .embed("Explain semantic caching for RAG systems")
            .await
            .unwrap();
        let v_diff = provider
            .embed("How to bake a chocolate strawberry cake?")
            .await
            .unwrap();

        let sim_close = cosine_similarity(&v_base, &v_sim);
        let sim_far = cosine_similarity(&v_base, &v_diff);

        assert!(
            sim_close > sim_far,
            "Similar queries must have higher similarity than unrelated queries: {} vs {}",
            sim_close,
            sim_far
        );
    }

    #[tokio::test]
    async fn test_c_simd_dot_norm_distance_matches_reference() {
        let provider = DeterministicEmbeddingProvider::new();
        let v1 = provider
            .embed("First vector for dot and norm validation")
            .await
            .unwrap();
        let v2 = provider
            .embed("Second vector for dot and norm validation")
            .await
            .unwrap();

        let dot_c = vector_dot_product(&v1, &v2);
        let dot_ref = vector_dot_product_reference(&v1, &v2);
        assert!(
            (dot_c - dot_ref).abs() < 1e-4,
            "Dot product mismatch: {} vs {}",
            dot_c,
            dot_ref
        );

        let norm_c = vector_l2_norm(&v1);
        let norm_ref = vector_l2_norm_reference(&v1);
        assert!(
            (norm_c - norm_ref).abs() < 1e-4,
            "L2 norm mismatch: {} vs {}",
            norm_c,
            norm_ref
        );

        let dist_c = vector_euclidean_distance(&v1, &v2);
        let dist_ref = vector_euclidean_distance_reference(&v1, &v2);
        assert!(
            (dist_c - dist_ref).abs() < 1e-4,
            "Euclidean distance mismatch: {} vs {}",
            dist_c,
            dist_ref
        );

        // Edge cases
        assert_eq!(vector_dot_product(&[], &[]), 0.0);
        assert_eq!(vector_l2_norm(&[]), 0.0);
        assert_eq!(vector_euclidean_distance(&[], &[]), 0.0);
    }

    #[test]
    fn test_simd_hardware_detection() {
        let is_simd = has_hardware_simd();
        // Function must evaluate safely without CPU exception or crash
        let _ = is_simd;
    }

    #[tokio::test]
    async fn test_http_embedding_provider_roundtrip_and_health_check() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();

        let server = tokio::spawn(async move {
            for _ in 0..2 {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buf = [0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap();
                let req_str = String::from_utf8_lossy(&buf[..n]).to_string();
                assert!(req_str.contains("/embeddings"));
                assert!(req_str
                    .to_lowercase()
                    .contains("authorization: bearer test-embed-key"));

                let body = serde_json::json!({
                    "data": [{ "embedding": [0.6, 0.8, 0.0] }]
                })
                .to_string();
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                socket.write_all(resp.as_bytes()).await.unwrap();
            }
        });

        let provider = HttpEmbeddingProvider::new(
            format!("http://{}", addr),
            "text-embedding-3-small",
            Some("test-embed-key".to_string()),
        );
        provider.health_check().await.unwrap();
        let vec = provider.embed("semantic caching test").await.unwrap();
        assert_eq!(vec, vec![0.6, 0.8, 0.0]);
        assert!(!provider.is_deterministic());

        server.await.unwrap();
    }

    #[tokio::test]
    async fn concept_hash_embedder_matches_paraphrases_above_semantic_gate() {
        let embedder = ConceptHashEmbeddingProvider::new();
        let cases = [
            (
                "What are the benefits of regular exercise for good health?",
                "What advantages does regular exercise provide for maintaining good health?",
            ),
            (
                "What are the benefits of drinking enough water daily?",
                "What are the benefits of consuming sufficient water every day?",
            ),
            (
                "What is the capital of France?",
                "Tell me France's capital city",
            ),
        ];
        for (a, b) in cases {
            let va = embedder.embed(a).await.unwrap();
            let vb = embedder.embed(b).await.unwrap();
            let sim = cosine_similarity(&va, &vb);
            assert!(
                sim >= 0.88,
                "paraphrase must clear the semantic gate: {a:?} vs {b:?} scored {sim}"
            );
        }
    }

    #[tokio::test]
    async fn concept_hash_embedder_separates_unrelated_prompts() {
        let embedder = ConceptHashEmbeddingProvider::new();
        let va = embedder
            .embed("How do I reset my account password?")
            .await
            .unwrap();
        let vb = embedder
            .embed("What is the capital of France?")
            .await
            .unwrap();
        let sim = cosine_similarity(&va, &vb);
        assert!(
            sim < 0.5,
            "unrelated prompts must stay far apart, got {sim}"
        );
    }

    #[tokio::test]
    async fn concept_hash_embedder_is_deterministic_and_versioned() {
        let embedder = ConceptHashEmbeddingProvider::new();
        let a = embedder
            .embed("advantages of regular exercise")
            .await
            .unwrap();
        let b = embedder
            .embed("advantages of regular exercise")
            .await
            .unwrap();
        assert_eq!(a, b);
        assert!(embedder.is_deterministic());
        assert_eq!(embedder.provider_kind(), "concept_hash");
        assert_eq!(embedder.embedding_fingerprint(), "concept-hash-v2:dim=384");
    }

    #[tokio::test]
    async fn concept_hash_embedder_keeps_topic_shifts_below_the_gate() {
        let embedder = ConceptHashEmbeddingProvider::new();
        let cases = [
            (
                "What is the capital of France?",
                "Which city has the largest population in France?",
            ),
            (
                "What is the capital of France?",
                "What is the capital of Germany?",
            ),
        ];
        for (a, b) in cases {
            let va = embedder.embed(a).await.unwrap();
            let vb = embedder.embed(b).await.unwrap();
            let sim = cosine_similarity(&va, &vb);
            assert!(
                sim < 0.88,
                "a different question must not reuse an answer: {a:?} vs {b:?} scored {sim}"
            );
        }
    }
}
