const DEFAULT_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];

function extractCleanJson(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    return JSON.parse(fenced[1].trim());
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(trimmed);
}

async function requestGemini({ modelName, apiKey, systemPrompt, userPrompt, timeoutMs, useSearch }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const body = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.25,
      ...(useSearch ? {} : { responseMimeType: 'application/json' }),
    },
    ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const err = new Error(`Gemini HTTP ${response.status} (${modelName}): ${errBody.slice(0, 180)}`);
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const rawText = parts.map((p) => p.text || '').join('\n').trim();
    if (!rawText) {
      throw new Error(`Empty response from Gemini (${modelName})`);
    }
    return extractCleanJson(rawText);
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Gemini request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiJson({
  systemPrompt,
  userPrompt,
  timeoutMs = 30000,
  model = null,
  enableSearchGrounding = false,
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }

  const preferred = model || process.env.GEMINI_MODEL;
  const modelsToTry = preferred
    ? [preferred, ...DEFAULT_MODELS.filter((m) => m !== preferred)]
    : DEFAULT_MODELS;

  let lastError = null;

  for (const modelName of modelsToTry) {
    // Attempt 1 (if enabled): Google Search Grounding for live web discovery
    if (enableSearchGrounding) {
      try {
        return await requestGemini({
          modelName,
          apiKey,
          systemPrompt,
          userPrompt,
          timeoutMs,
          useSearch: true,
        });
      } catch (searchErr) {
        lastError = searchErr;
        // Fall through cleanly to pure JSON mode on the same model
      }
    }

    // Attempt 2: Deterministic JSON Structured Output
    try {
      return await requestGemini({
        modelName,
        apiKey,
        systemPrompt,
        userPrompt,
        timeoutMs,
        useSearch: false,
      });
    } catch (err) {
      lastError = err;
      if (err.status === 404 || err.status === 429 || err.status === 500 || err.status === 502 || err.status === 503 || err.status === 504) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Gemini API call failed');
}

module.exports = {
  callGeminiJson,
  extractCleanJson,
};
