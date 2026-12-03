import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, apiKey, worldOrigin } from "../../../smoke/kit";

const callbackUrl = "http://localhost:5555/oauth/callback";
const driveFileScope = "https://www.googleapis.com/auth/drive.file";
const run = Date.now();
const credentials = {
  client_id: `622449777375-smoke${run}.apps.googleusercontent.com`,
  client_secret: `GOCSPX-smoke-secret-${run}`,
  api_key: `AIzaSmokeKey${run}`,
};
const ids = {
  projects: "1projectsFolder000000000000000001",
  picked: "1pickedTextFile00000000000000000002",
  plan: "1planGoogleDoc0000000000000000000003",
  bobDoc: "1bobSharedDoc00000000000000000000004",
  notes: "1notesNotPicked000000000000000000005",
  bobPrivate: "1bobPrivateFile00000000000000000006",
};
const spec = {
  users: [
    { name: "alice", full_name: "Alice Tester", email: "alice@smoke.test" },
    { name: "bob", full_name: "Bob Tester", email: "bob@smoke.test" },
  ],
  apps: [
    {
      name: "Probe",
      project_number: "622449777375",
      redirect_uris: [callbackUrl],
      credentials,
    },
  ],
  files: [
    {
      id: ids.projects,
      name: "Projects",
      mime_type: "application/vnd.google-apps.folder",
      owner: "alice@smoke.test",
    },
    {
      id: ids.picked,
      name: "language_model.py",
      mime_type: "text/plain",
      owner: "alice@smoke.test",
      parent: ids.projects,
      content: "print('hi')\n",
    },
    {
      id: ids.plan,
      name: "Plan",
      mime_type: "application/vnd.google-apps.document",
      owner: "alice@smoke.test",
      content: "Ship the picker",
    },
    {
      id: ids.bobDoc,
      name: "JAPAN",
      mime_type: "application/vnd.google-apps.document",
      owner: "bob@smoke.test",
      content: "Itinerary",
      shared_with: [{ user: "alice@smoke.test", role: "reader" }],
    },
    {
      id: ids.notes,
      name: "notes.txt",
      mime_type: "text/plain",
      owner: "alice@smoke.test",
      content: "private",
    },
    {
      id: ids.bobPrivate,
      name: "bob.txt",
      mime_type: "text/plain",
      owner: "bob@smoke.test",
      content: "bob only",
    },
  ],
  grants: [{ app: "Probe", user: "alice@smoke.test", file: ids.picked }],
};
const treeView = { viewId: "all", options: { selectFolder: true, includeFolders: true } };
const boundary = "smoke-boundary";

type GoogleUser = { id: string; root_folder_id: string };
type DriveFile = { id: string };

let world: any;
let accounts = "";
let googleApi = "";
let alice: GoogleUser;
let code = "";
let tokens: any;
let token = "";
let rootUploadId = "";
let refreshedToken = "";

function endingWith(suffix: string): RegExp {
  return new RegExp(`${suffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

function control(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

function form(body: Record<string, string>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  };
}

function authorize(overrides: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    client_id: credentials.client_id,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: driveFileScope,
    access_type: "offline",
    prompt: "consent",
    state: "smoke-state",
    ...overrides,
  });
}

async function signIn(user: GoogleUser) {
  const accepted = await fetch(`${accounts}/o/oauth2/v2/auth`, {
    method: "POST",
    body: new URLSearchParams([...authorize(), ["user_id", user.id], ["decision", "accept"]]),
    redirect: "manual",
  });
  const location = new URL(accepted.headers.get("location") ?? "");
  return { accepted, location, code: location.searchParams.get("code") ?? "" };
}

function exchangeCode(authorizationCode: string) {
  return fetch(
    `${googleApi}/token`,
    form({
      grant_type: "authorization_code",
      code: authorizationCode,
      redirect_uri: callbackUrl,
      ...credentials,
    }),
  );
}

function auth(bearer: string) {
  return { authorization: `Bearer ${bearer}` };
}

function driveGet(path: string) {
  return fetch(`${googleApi}${path}`, { headers: auth(token) });
}

function picker(path: string, body: unknown, bearer = token) {
  return fetch(`${accounts}/picker/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` },
    body: JSON.stringify(body),
  });
}

function upload(parent?: string) {
  const metadata = {
    name: "probe.txt",
    mimeType: "text/plain",
    ...(parent ? { parents: [parent] } : {}),
  };
  return fetch(
    `${googleApi}/upload/drive/v3/files?uploadType=multipart&fields=id,parents,isAppAuthorized`,
    {
      method: "POST",
      headers: { ...auth(token), "content-type": `multipart/related; boundary=${boundary}` },
      body: `--${boundary}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\ncontent-type: text/plain\r\n\r\nhello\r\n--${boundary}--`,
    },
  );
}

function fileIds(files: DriveFile[]): string[] {
  return files.map((file) => file.id);
}

beforeAll(async () => {
  const created = await api("POST", "/api/worlds", {
    name: "Google smoke",
    services: { google: spec },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  world = created.body;
  accounts = worldOrigin(world.id, "google");
  googleApi = worldOrigin(world.id, "google-api");
  alice = world.services.google.spec.users[0];
});

afterAll(async () => {
  if (world?.id) {
    await api("POST", `/api/worlds/${world.id}/archive`);
  }
});

describe("google", () => {
  test("a Google spec that grants an unknown file is refused", async () => {
    const invalid = await api("POST", "/api/worlds", {
      name: "Invalid",
      services: {
        google: {
          ...spec,
          grants: [{ app: "Probe", user: "alice@smoke.test", file: "1doesNotExist0000000" }],
        },
      },
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain("no file with id");
  });

  test("POST /api/worlds creates Google accounts, ids and both hosts", () => {
    const short = world.id.slice("world_".length);
    expect(world.services.google.accounts_url).toContain(`${short}-google.`);
    expect(world.services.google.api_url).toContain(`${short}-google-api.`);
    expect(alice.root_folder_id).toMatch(/^0A/);
    expect(world.services.google.spec.apps[0].credentials.api_key).toBe(credentials.api_key);
  });

  test("authorize refuses an unregistered redirect_uri with redirect_uri_mismatch", async () => {
    const mismatch = await fetch(
      `${accounts}/o/oauth2/v2/auth?${authorize({ redirect_uri: "http://evil.test/cb" })}`,
    );
    expect(mismatch.status).toBe(400);
    expect(await mismatch.text()).toContain("redirect_uri_mismatch");
  });

  test("scopes other than drive.file, email and profile are refused", async () => {
    const wideScope = await fetch(
      `${accounts}/o/oauth2/v2/auth?${authorize({ scope: "https://www.googleapis.com/auth/drive" })}`,
    );
    expect(wideScope.status).toBe(400);
  });

  test("authorize shows an account chooser with the drive.file consent text", async () => {
    const consent = await fetch(`${accounts}/o/oauth2/v2/auth?${authorize()}`);
    expect(consent.status).toBe(200);
    const consentHtml = await consent.text();
    expect(consentHtml).toContain(`value="${alice.id}"`);
    expect(consentHtml).toContain("only the specific Google Drive files");
  });

  test("consent redirects with code, state and scope", async () => {
    const signedIn = await signIn(alice);
    code = signedIn.code;
    expect(signedIn.accepted.status).toBe(302);
    expect(signedIn.location.origin + signedIn.location.pathname).toBe(callbackUrl);
    expect(signedIn.location.searchParams.get("state")).toBe("smoke-state");
    expect(signedIn.location.searchParams.get("scope")).toBe(driveFileScope);
    expect(code).toMatch(/^4\/0/);
  });

  test("a wrong client secret is invalid_client", async () => {
    const badSecret = await fetch(
      `${googleApi}/token`,
      form({
        grant_type: "authorization_code",
        code,
        redirect_uri: callbackUrl,
        client_id: credentials.client_id,
        client_secret: "nope-nope-nope-nope",
      }),
    );
    expect(badSecret.status).toBe(401);
    expect((await badSecret.json()).error).toBe("invalid_client");
  });

  test("the code exchanges for tokens with a 7-day Testing-mode refresh token", async () => {
    const exchange = await exchangeCode(code);
    tokens = await exchange.json();
    expect(exchange.status).toBe(200);
    expect(tokens.access_token).toMatch(/^ya29\./);
    expect(tokens.refresh_token).toMatch(/^1\/\/0/);
    expect(tokens).toMatchObject({ expires_in: 3599, scope: driveFileScope });
    expect(tokens.refresh_token_expires_in).toBeGreaterThan(604_000);
    token = tokens.access_token;
  });

  test("a used code is invalid_grant", async () => {
    const reused = await exchangeCode(code);
    expect(reused.status).toBe(400);
    expect((await reused.json()).error).toBe("invalid_grant");
  });

  test("tokeninfo reports the client, drive.file scope and offline access", async () => {
    const info = await (
      await fetch(`${googleApi}/tokeninfo?access_token=${tokens.access_token}`)
    ).json();
    expect(info).toMatchObject({
      aud: credentials.client_id,
      scope: driveFileScope,
      access_type: "offline",
    });
  });

  test("Drive without a token answers 401 required", async () => {
    const anonymous = await fetch(`${googleApi}/drive/v3/files`);
    expect(anonymous.status).toBe(401);
    const anonymousBody = await anonymous.json();
    expect(anonymousBody.error.errors[0].reason).toBe("required");
    expect(anonymousBody.error.status).toBe("UNAUTHENTICATED");
  });

  test("files.list returns only granted files, with the default fields", async () => {
    const listed = await (await driveGet("/drive/v3/files")).json();
    expect(listed.kind).toBe("drive#fileList");
    expect(fileIds(listed.files)).toEqual([ids.picked]);
    expect(Object.keys(listed.files[0]).sort()).toEqual(["id", "kind", "mimeType", "name"]);
  });

  test("a granted file has isAppAuthorized, its parent id and Drive's links", async () => {
    const picked = await (
      await driveGet(
        `/drive/v3/files/${ids.picked}?fields=id,parents,isAppAuthorized,capabilities(canEdit,canListChildren),webViewLink`,
      )
    ).json();
    expect(picked).toMatchObject({
      isAppAuthorized: true,
      capabilities: { canEdit: true, canListChildren: false },
    });
    expect(picked.parents[0]).toBe(ids.projects);
    expect(picked.webViewLink).toMatch(endingWith(`/file/d/${ids.picked}/view?usp=drivesdk`));
  });

  test("alt=media returns a granted file's bytes", async () => {
    const media = await driveGet(`/drive/v3/files/${ids.picked}?alt=media`);
    expect(media.status).toBe(200);
    expect(await media.text()).toBe("print('hi')\n");
  });

  test("an ungranted file is 404 notFound, even the granted file's parent", async () => {
    const hidden = await driveGet(`/drive/v3/files/${ids.projects}`);
    expect(hidden.status).toBe(404);
    const hiddenBody = await hidden.json();
    expect(hiddenBody.error.message).toBe(`File not found: ${ids.projects}.`);
    expect(hiddenBody.error.errors[0]).toMatchObject({ reason: "notFound", location: "fileId" });
  });

  test("listing an ungranted folder's children returns only granted children", async () => {
    const children = await (
      await driveGet(`/drive/v3/files?q=${encodeURIComponent(`'${ids.projects}' in parents`)}`)
    ).json();
    expect(fileIds(children.files)).toEqual([ids.picked]);
  });

  test("export of an ungranted Doc is 403 appNotAuthorizedToFile naming the project", async () => {
    const exportHidden = await driveGet(`/drive/v3/files/${ids.plan}/export?mimeType=text/plain`);
    expect(exportHidden.status).toBe(403);
    const exportHiddenBody = await exportHidden.json();
    expect(exportHiddenBody.error.errors[0].reason).toBe("appNotAuthorizedToFile");
    expect(exportHiddenBody.error.message).toContain("app 622449777375");
  });

  test("unknown fields are invalidParameter", async () => {
    const badField = await driveGet("/drive/v3/files?fields=files(nope)");
    expect(badField.status).toBe(400);
    expect((await badField.json()).error.errors[0].reason).toBe("invalidParameter");
  });

  test("unsupported q is Invalid Value", async () => {
    const badQuery = await driveGet(
      `/drive/v3/files?q=${encodeURIComponent("fullText contains 'x'")}`,
    );
    expect(badQuery.status).toBe(400);
    expect((await badQuery.json()).error.errors[0].location).toBe("q");
  });

  test("/js/api.js serves the Picker shim bound to the world", async () => {
    const script = await (await fetch(`${accounts}/js/api.js`)).text();
    expect(script).toContain("PickerBuilder");
    expect(script).toContain(JSON.stringify(accounts));
  });

  test("the Picker refuses an unknown developer key", async () => {
    const badKey = await picker("files", {
      developerKey: "AIzaWrong",
      view: { viewId: "all", options: {} },
    });
    expect(badKey.status).toBe(400);
    expect((await badKey.json()).error.message).toBe("The API developer key is invalid.");
  });

  test("the Picker lists every file the user can see, granted or not", async () => {
    const listing = await (
      await picker("files", { developerKey: credentials.api_key, view: treeView })
    ).json();
    expect(listing.root_id).toBe(alice.root_folder_id);
    const pickable = fileIds(listing.files);
    expect(pickable).toEqual(expect.arrayContaining([ids.notes, ids.bobDoc, ids.projects]));
    expect(pickable).not.toContain(ids.bobPrivate);
  });

  test("picking without setAppId returns the doc without driveSuccess", async () => {
    const noAppId = await (
      await picker("pick", {
        developerKey: credentials.api_key,
        view: { viewId: "all", options: {} },
        ids: [ids.plan],
      })
    ).json();
    expect(noAppId.action).toBe("picked");
    expect(noAppId.docs[0].serviceId).toBe("doc");
    expect(noAppId.docs[0].driveSuccess).toBeUndefined();
  });

  test("a pick without setAppId grants nothing", async () => {
    expect((await driveGet(`/drive/v3/files/${ids.plan}`)).status).toBe(404);
  });

  test("picking with setAppId returns Picker-shaped docs with driveSuccess", async () => {
    const withAppId = await (
      await picker("pick", {
        developerKey: credentials.api_key,
        appId: "622449777375",
        view: treeView,
        ids: [ids.plan, ids.bobDoc, ids.projects],
      })
    ).json();
    expect(withAppId.viewToken).toEqual([
      "all",
      null,
      { selectFolder: true, includeFolders: true },
    ]);
    const [planDoc, bobDoc, folderDoc] = withAppId.docs;
    expect(planDoc).toMatchObject({ driveSuccess: true, parentId: alice.root_folder_id });
    expect(planDoc.url).toMatch(endingWith(`/document/d/${ids.plan}/edit?usp=drive_web`));
    expect(bobDoc.isShared).toBe(true);
    expect(bobDoc.parentId).toBeUndefined();
    expect(folderDoc.type).toBe("folder");
    expect(folderDoc.sizeBytes).toBeUndefined();
    expect(folderDoc.embedUrl).toMatch(endingWith(`/embeddedfolderview?id=${ids.projects}`));
  });

  test("alt=media on a Doc is fileNotDownloadable", async () => {
    const planMedia = await driveGet(`/drive/v3/files/${ids.plan}?alt=media`);
    expect(planMedia.status).toBe(403);
    expect((await planMedia.json()).error.errors[0].reason).toBe("fileNotDownloadable");
  });

  test("export returns a granted Doc's text", async () => {
    const planText = await driveGet(`/drive/v3/files/${ids.plan}/export?mimeType=text/plain`);
    expect(planText.status).toBe(200);
    expect(await planText.text()).toBe("Ship the picker");
  });

  test("export of a non-Docs file is fileNotExportable", async () => {
    const binaryExport = await driveGet(`/drive/v3/files/${ids.picked}/export?mimeType=text/plain`);
    expect(binaryExport.status).toBe(403);
    expect((await binaryExport.json()).error.errors[0].reason).toBe("fileNotExportable");
  });

  test("a shared Doc follows the user's role and has no parents", async () => {
    const shared = await (
      await driveGet(`/drive/v3/files/${ids.bobDoc}?fields=parents,capabilities(canEdit),ownedByMe`)
    ).json();
    expect(shared.parents).toBeUndefined();
    expect(shared).toMatchObject({ capabilities: { canEdit: false }, ownedByMe: false });
  });

  test("a picked folder is visible with canListChildren", async () => {
    const folder = await (
      await driveGet(`/drive/v3/files/${ids.projects}?fields=capabilities(canListChildren)`)
    ).json();
    expect(folder.capabilities.canListChildren).toBe(true);
  });

  test("a multipart upload lands in My Drive and is granted", async () => {
    const rootUpload = await (await upload()).json();
    rootUploadId = rootUpload.id;
    expect(rootUpload.parents[0]).toBe(alice.root_folder_id);
    expect(rootUpload.isAppAuthorized).toBe(true);
  });

  test("uploading into someone else's My Drive is notFound", async () => {
    expect((await upload(world.services.google.spec.users[1].root_folder_id)).status).toBe(404);
  });

  test("the app sees the file it created", async () => {
    const afterUpload = await (await driveGet("/drive/v3/files?fields=files(id)")).json();
    expect(fileIds(afterUpload.files)).toContain(rootUploadId);
  });

  test("refresh returns a new access token without rotating", async () => {
    const refreshed = await (
      await fetch(
        `${googleApi}/token`,
        form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, ...credentials }),
      )
    ).json();
    refreshedToken = refreshed.access_token;
    expect(refreshedToken).toBeTruthy();
    expect(refreshed.refresh_token).toBeUndefined();
    expect(refreshed.refresh_token_expires_in).toBeGreaterThan(0);
  });

  test("revoke answers 200 {}", async () => {
    const revoked = await fetch(`${googleApi}/revoke?token=${tokens.refresh_token}`, {
      method: "POST",
    });
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toEqual({});
  });

  test("revoking drops the grant's access tokens", async () => {
    const afterRevoke = await fetch(`${googleApi}/drive/v3/files`, {
      headers: auth(refreshedToken),
    });
    expect(afterRevoke.status).toBe(401);
  });

  test("file grants survive revoke and a new consent", async () => {
    const again = await signIn(alice);
    const second = await (await exchangeCode(again.code)).json();
    token = second.access_token;
    const survived = await (await driveGet("/drive/v3/files?fields=files(id)")).json();
    expect(fileIds(survived.files)).toEqual(
      expect.arrayContaining([ids.picked, ids.plan, ids.bobDoc, ids.projects, rootUploadId]),
    );
  });

  test("the grants control route adds a grant without the Picker", async () => {
    const granted = await fetch(
      `${accounts}/_worlds/google/grants`,
      control("POST", { app: "Probe", user: "alice@smoke.test", file: ids.notes }),
    );
    expect(granted.status).toBe(201);
  });

  test("the state control route lists files and grants", async () => {
    const state = await (await fetch(`${accounts}/_worlds/google/state`, control("GET"))).json();
    expect(state.grants.map((grant: { file: string }) => grant.file)).toContain(ids.notes);
    expect(state.files).toHaveLength(spec.files.length + 1);
  });

  test("the Drive UI is for members of the world's team only", async () => {
    expect((await fetch(`${accounts}/`)).status).toBe(401);
  });
});
