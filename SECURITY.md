# Security

Please don't open a public issue for anything that leaks data or bypasses the
row-level-security boundary. Use **Security → Report a vulnerability** on this
repo so the report stays private until it's fixed.

In scope: authentication and session handling, RLS bypasses, prompt-injection
paths that exfiltrate another user's documents, secret exposure in the client
bundle.

Out of scope: rate-limit tuning, findings that need your own Supabase project's
admin keys, and anything that only affects a self-hosted instance with
misconfigured environment variables.
