// Builds the n8n credentials LendLoop's workflows reference, from environment
// variables. provision.sh writes the output to a private temp file, imports it
// (n8n encrypts it with N8N_ENCRYPTION_KEY) and deletes it. Secrets therefore
// live in env + n8n's encrypted credential store, never in the repository or
// in the exported workflow JSON (which only holds credential ids and names).

function secret(name) {
  const value = process.env[name];
  if (!value || value.length < 32) {
    console.error(`[provision] ${name} is missing or shorter than 32 characters. Run \`npm run setup\`.`);
    process.exit(1);
  }
  return value;
}

const credentials = [
  {
    id: "llCryptoInbound1",
    name: "LendLoop · Convex → n8n signing key",
    type: "crypto",
    data: { hmacSecret: secret("LENDLOOP_CONVEX_TO_N8N_SECRET") },
  },
  {
    id: "llCryptoOutbnd01",
    name: "LendLoop · n8n → Convex signing key",
    type: "crypto",
    data: { hmacSecret: secret("LENDLOOP_N8N_TO_CONVEX_SECRET") },
  },
  {
    id: "llSmtpMailpit001",
    name: "Mailpit (local SMTP)",
    type: "smtp",
    data: { host: "mailpit", port: 1025, secure: false, disableStartTls: true, user: "", password: "" },
  },
];

process.stdout.write(JSON.stringify(credentials));
