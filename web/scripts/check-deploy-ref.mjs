const { VERCEL_GIT_COMMIT_REF: ref, VERCEL_GIT_PULL_REQUEST_ID: pr, GITHUB_REF: full } = process.env;
process.exit(ref === "main" && !pr && (!full || full === "refs/heads/main") ? 1 : 0);
