import assert from "node:assert/strict";
import test from "node:test";

const secret = "orgchem-test-secret-with-32-characters";
const origin = "https://orgchem.example.test";
const callback = `${origin}/api/auth/shijian/callback`;
process.env.REDIS_ENABLED = "false";
process.env.NODE_ENV = "test";
delete process.env.ORGCHEM_OAUTH_CLIENT_ID;
process.env.ORGCHEM_ORIGIN = ` ${origin}/// `;
process.env.ORGCHEM_INTEGRATION_SECRET = ` ${secret} `;

test("the organic chemistry site stays disabled without a sufficient secret or a callback origin", async t => {
  const { config } = await import("../src/config");
  const { isServiceOAuthClientId, serviceOAuthClient, oauthClientIsValid, oauthScopesAllowed } = await import("../src/services/oauthClients");
  const before = { ...config };
  t.after(() => Object.assign(config, before));
  assert.equal(config.orgchemOAuthClientId, "orgchem");
  assert.equal(config.orgchemOrigin, origin);
  assert.equal(isServiceOAuthClientId("orgchem"), true);
  for (const value of ["", "a".repeat(31)]) {
    config.orgchemIntegrationSecret = value;
    assert.equal(serviceOAuthClient("orgchem"), null);
    assert.equal(oauthClientIsValid("orgchem", callback), false);
    assert.equal(oauthScopesAllowed("orgchem", ["openid", "profile"]), false);
  }
  config.orgchemIntegrationSecret = secret;
  config.orgchemOrigin = "";
  assert.equal(oauthClientIsValid("orgchem", callback), false);
});

test("the organic chemistry site requires its exact HTTPS callback and profile scopes in production", async t => {
  const { config } = await import("../src/config");
  const { serviceOAuthClient, oauthClientIsValid, oauthScopesAllowed } = await import("../src/services/oauthClients");
  const before = { ...config };
  t.after(() => Object.assign(config, before));
  config.nodeEnv = "production";
  assert.deepEqual(serviceOAuthClient("orgchem"), { secret, callback });
  assert.equal(oauthClientIsValid("orgchem", callback), true);
  for (const uri of [
    `${origin}/other`, "https://evil.test/api/auth/shijian/callback", callback.replace("https:", "http:"),
    `${callback}/`, `${callback}?x=1`, `${callback}#x`,
  ]) assert.equal(oauthClientIsValid("orgchem", uri), false, uri);
  assert.equal(oauthScopesAllowed("orgchem", ["openid", "profile"]), true);
  for (const scopes of [[], ["ai"], ["openid", "profile", "ai"]]) assert.equal(oauthScopesAllowed("orgchem", scopes), false);
});
