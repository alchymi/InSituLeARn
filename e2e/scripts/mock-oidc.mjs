#!/usr/bin/env node
/**
 * Minimal OpenID Connect provider standing in for Authentik in e2e tests.
 * Authorization code flow: /authorize (auto-approves) → /token → /userinfo.
 * The identity returned by /userinfo can be switched by tests:
 *   POST /__e2e/identity  { sub, email, name, email_verified }
 */
import { OAuth2Server } from 'oauth2-mock-server';

const PORT = Number(process.env.MOCK_OIDC_PORT || 8098);
const server = new OAuth2Server();
await server.issuer.keys.generate('RS256');

let identity = { sub: 'sso-editor', email: 'sso.editor@e2e.test', name: 'Éditrice SSO', email_verified: true };

server.service.on('beforeUserinfo', (userInfoResponse) => {
  userInfoResponse.body = { ...identity };
});

// Test hook to choose who "logs in" at the identity provider
server.service.addRoute('POST', '/__e2e/identity', (req, res) => {
  identity = { ...identity, ...(req.body || {}) };
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(identity));
});

await server.start(PORT, '127.0.0.1');
console.log(`[mock-oidc] issuer ${server.issuer.url}`);
