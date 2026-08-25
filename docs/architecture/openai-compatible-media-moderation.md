# OpenAI-compatible managed-media moderation

## Scope

This adapter is an additional production provider for the existing managed-media classifier and OCR contracts. It does not create a new Story lifecycle, moderation policy, approval path or persistence family.

The managed-media pipeline remains:

`private upload → normalization → classifier + OCR → deterministic media policy → immutable delivery → approved asset`

Both `story_image` and `workout_post_image` continue through the same worker and policy boundary.

## Provider selection

Automatic media moderation may select either provider independently:

```dotenv
MEDIA_CLASSIFIER_PROVIDER=openai_compatible
MEDIA_OCR_PROVIDER=openai_compatible
```

Amazon Rekognition remains supported. Mixed composition is also valid when explicitly selected, for example an OpenAI-compatible classifier with Rekognition OCR.

The OpenAI-compatible media adapter deliberately reuses the existing backend-only Social moderation model credentials:

```dotenv
SOCIAL_CONTENT_MODERATION_BASE_URL=https://<approved-openai-compatible-endpoint>/v1
SOCIAL_CONTENT_MODERATION_API_KEY=<secret>
SOCIAL_CONTENT_MODERATION_MODEL=<vision-capable-model>
```

`SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED` controls proactive text moderation enforcement. It is not required to be enabled merely because the same provider credentials are used by managed-media workers.

When automatic media moderation is selected and uploads are enabled in production, the shared base URL, API key and model are mandatory and the base URL must use HTTPS. Missing or invalid configuration fails closed.

## Image transport and trust boundary

The media worker already normalizes accepted source images to bounded JPEG moderation masters. The provider receives that normalized JPEG encoded as a `data:image/jpeg;base64,...` image input in an OpenAI-compatible Chat Completions request.

No Garage object URL, private object key, presigned URL or storage credential is sent to the model provider. The provider does not receive direct storage access.

The classifier prompt asks only for the existing bounded media signal schema. The OCR prompt asks only for the existing bounded OCR schema. Provider output is parsed as JSON and then validated again with the authoritative local Zod schemas:

- `mediaClassifierOutputSchema`;
- `mediaOcrOutputSchema`.

Malformed, extra-field, out-of-enum or otherwise invalid output is not treated as an approval. It becomes a provider failure and follows the existing retry/review fail-closed path.

Classifier requests use low-detail vision input for bounded moderation cost. OCR requests use high-detail vision input for text legibility.

When either managed-media leg selects `openai_compatible`, the moderation worker also forces semantic moderation of extracted OCR text through the configured Social content-moderation provider. This remains independent of the public `SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED` switch: user-authored captions/comments are not enabled by this rule, while text embedded in an uploaded image cannot silently bypass media moderation.

## Decision authority

The model is a signal provider, not publication authority.

The provider cannot directly transition a media asset to `approved`, publish a Story, write an immutable descriptor or bypass manual review. Existing deterministic moderation policy and worker state transitions remain authoritative.

Ordinary adult gym photos, sportswear, fitness poses and progress photos are explicitly represented as fitness context rather than automatically treated as sexual content. Conservative ambiguity signals still flow into the same deterministic policy.

## Privacy and observability

Backend-only API keys are never returned through public/mobile capability DTOs. Raw provider response bodies, hidden prompts, provider reasoning and internal errors are not exposed to clients.

Configuration summaries report only bounded `configured`, `ready`, `enabled` and state information. They do not contain model endpoint, model name or credentials.

## Production smoke

After the selected endpoint/model is configured, run:

```bash
npm run openai-media:smoke
```

Require exactly the bounded success shape:

```json
{
  "schemaVersion": 1,
  "feature": "openai_compatible_media",
  "configured": true,
  "classifier": true,
  "ocr": true,
  "ready": true
}
```

The smoke creates an in-memory synthetic JPEG and exercises both provider calls. It prints no credential, endpoint, model name, image bytes or raw provider payload.

## Activation boundary

Source support does not prove production activation. Before enabling uploads with this provider, production still requires:

1. immutable public delivery smoke to pass;
2. a vision-capable model configured at the approved OpenAI-compatible endpoint;
3. `npm run openai-media:smoke` to return `ready:true`;
4. strict worker readiness;
5. managed-media capability state `available`;
6. a controlled real-device Story test.

If the external provider is unavailable or returns invalid output, the automatic path remains fail closed. Do not bypass the moderation state machine or mutate asset states directly in PostgreSQL.
