type AuthUrlEnvironment = {
  NODE_ENV?: string;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  VERCEL_URL?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
};

function parseOrigin(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;

  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function isLocalOrigin(origin: string) {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export function resolveAuthUrls(env: AuthUrlEnvironment = process.env) {
  const production = env.NODE_ENV === "production";
  const configuredBaseUrl = parseOrigin(env.BETTER_AUTH_URL);
  const productionUrl = parseOrigin(env.VERCEL_PROJECT_PRODUCTION_URL);
  const deploymentUrl = parseOrigin(env.VERCEL_URL);
  const branchUrl = parseOrigin(env.VERCEL_BRANCH_URL);

  const baseURL = [configuredBaseUrl, productionUrl, deploymentUrl, production ? undefined : "http://localhost:3000"]
    .find((origin): origin is string => Boolean(origin && (!production || !isLocalOrigin(origin))));

  const configuredOrigins = (env.BETTER_AUTH_TRUSTED_ORIGINS || "")
    .split(",")
    .map(parseOrigin)
    .filter((origin): origin is string => Boolean(origin));
  const trustedOrigins = [...new Set([
    ...configuredOrigins,
    baseURL,
    deploymentUrl,
    branchUrl,
    productionUrl,
    production ? undefined : "http://localhost:3000",
  ].filter((origin): origin is string => Boolean(origin && (!production || !isLocalOrigin(origin)))))];

  return { baseURL, trustedOrigins };
}
