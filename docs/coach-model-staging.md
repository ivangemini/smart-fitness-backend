# Coach model provider staging

The structured Coach provider remains disabled in normal environments until it has passed a staging smoke check.

## GitHub staging environment

Create a protected GitHub environment named `staging` and configure:

- environment secret `COACH_MODEL_API_KEY`;
- environment variable `COACH_MODEL_BASE_URL`;
- environment variable `COACH_MODEL_DEFAULT_MODEL`;
- optional variables `COACH_MODEL_TIMEOUT_MS` and `COACH_MODEL_MAX_OUTPUT_TOKENS`.

The default model is provider-neutral and is used by every structured Coach domain unless an optional backend runtime override is configured:

- `COACH_NUTRITION_MODEL`;
- `COACH_STRENGTH_MODEL`;
- `COACH_COMBINED_MODEL`.

The smoke workflow intentionally tests `COACH_MODEL_DEFAULT_MODEL`. Domain overrides are validated by normal backend tests and can be introduced independently after the default provider path is healthy.

Do not store the API key in repository variables, Expo configuration, mobile build settings, logs, artifacts, or pull-request text.

## Manual smoke workflow

Run **Coach Model Staging Smoke** from GitHub Actions. The workflow:

1. builds the backend from the selected commit;
2. creates the existing OpenAI-compatible structured client from staging-only values;
3. sends a minimal deterministic JSON request with a random nonce;
4. requires an exact strict response contract;
5. prints only provider name, selected model name, latency, and token counts.

The prompt, request, and result contain no user fitness data. Raw provider output and credentials are not printed.

A successful output has this shape:

```json
{
  "status": "ok",
  "provider": "openai-compatible",
  "model": "configured-model",
  "latencyMs": 123
}
```

A failure exits non-zero with a sanitized error code. Provider response bodies are not included in smoke output.

## Rollout rule

Passing this smoke check proves transport and structured-output compatibility only. It does not enable the provider automatically. Production still requires an explicit backend environment change with `COACH_MODEL_ENABLED=true`, followed by the normal deployment and health verification process.
