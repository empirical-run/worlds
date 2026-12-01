import { highlight } from "./highlight.server";

const worldExample = `curl -X POST https://makeworlds.dev/api/worlds \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{
    "name": "Picker test",
    "google": {
      "users": [
        { "email": "alice@acme.test", "name": "Alice Tester" },
        { "email": "bob@acme.test", "name": "Bob Tester" }
      ],
      "apps": [{
        "name": "My app",
        "redirect_uris": ["https://staging.example.com/google/callback"]
      }],
      "files": [
        { "id": "1evalsFolder000000000000000001", "name": "evals",
          "mime_type": "application/vnd.google-apps.folder", "owner": "alice@acme.test" },
        { "name": "notes.txt", "mime_type": "text/plain", "owner": "alice@acme.test",
          "parent": "1evalsFolder000000000000000001", "content": "hello" },
        { "name": "Plan", "mime_type": "application/vnd.google-apps.document",
          "owner": "bob@acme.test", "content": "Ship it",
          "shared_with": [{ "user": "alice@acme.test", "role": "reader" }] }
      ]
    }
  }'`;

const configExample = `const app = world.services.google.spec.apps[0];

const google = {
  accountsUrl: world.services.google.accounts_url, // accounts.google.com, apis.google.com
  apiUrl: world.services.google.api_url, // oauth2.googleapis.com, www.googleapis.com
  clientId: app.credentials.client_id,
  clientSecret: app.credentials.client_secret,
  apiKey: app.credentials.api_key, // the Picker's developer key
  appId: app.project_number, // the Picker's setAppId
};`;

const signInExample = `const authorize = new URL("/o/oauth2/v2/auth", google.accountsUrl);
authorize.search = new URLSearchParams({
  client_id: google.clientId,
  redirect_uri: "https://staging.example.com/google/callback",
  response_type: "code",
  scope: "https://www.googleapis.com/auth/drive.file",
  access_type: "offline",
  state,
}).toString();

const tokens = await fetch(\`\${google.apiUrl}/token\`, {
  method: "POST",
  body: new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: "https://staging.example.com/google/callback",
    client_id: google.clientId,
    client_secret: google.clientSecret,
  }),
}).then((response) => response.json());`;

const scriptExample = `<script src="https://{world}-google.makeworlds.dev/js/api.js"></script>`;

const pickerExample = `gapi.load("picker", () => {
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true);

  new google.picker.PickerBuilder()
    .addView(view)
    .setOAuthToken(accessToken)
    .setDeveloperKey(google.apiKey)
    .setAppId(google.appId)
    .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
    .setCallback((data) => {
      if (data.action === google.picker.Action.PICKED) {
        savePicked(data.docs.map((doc) => doc.id));
      }
    })
    .build()
    .setVisible(true);
});`;

const fileCallback = `{
  "action": "picked",
  "viewToken": ["all", null, { "selectFolder": true, "includeFolders": true }],
  "docs": [{
    "id": "1PkTjKF2JCbeXbIsmB8hjuQgKKzJGKeZr",
    "serviceId": "DoclistBlob",
    "mimeType": "text/plain",
    "name": "notes.txt",
    "description": "",
    "type": "file",
    "lastEditedUtc": 1795770581558,
    "iconUrl": "https://drive-thirdparty.googleusercontent.com/16/type/text/plain",
    "url": "https://{world}-google.makeworlds.dev/file/d/1PkTjKF2JCbeXbIsmB8hjuQgKKzJGKeZr/view?usp=drive_web",
    "embedUrl": "https://{world}-google.makeworlds.dev/file/d/1PkTjKF2JCbeXbIsmB8hjuQgKKzJGKeZr/preview?usp=drive_web",
    "driveSuccess": true,
    "sizeBytes": 5,
    "parentId": "1evalsFolder000000000000000001"
  }]
}`;

const cspExample = `Content-Security-Policy:
  script-src 'self' https://apis.google.com https://*.makeworlds.dev;
  frame-src https://docs.google.com https://*.makeworlds.dev;
  connect-src 'self' https://www.googleapis.com https://*.makeworlds.dev`;

const grantExample = `curl -X POST "https://{world}-google.makeworlds.dev/_worlds/google/grants" \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{
    "app": "My app",
    "user": "alice@acme.test",
    "file": "1evalsFolder000000000000000001"
  }'`;

export async function googlePickerExamples() {
  const [world, config, signIn, script, picker, file, csp, grant] = await Promise.all([
    highlight(worldExample, "curl"),
    highlight(configExample, "ts"),
    highlight(signInExample, "ts"),
    highlight(scriptExample, "ts"),
    highlight(pickerExample, "ts"),
    highlight(fileCallback, "json"),
    highlight(cspExample, "bash"),
    highlight(grantExample, "curl"),
  ]);
  return { world, config, signIn, script, picker, file, csp, grant };
}
