import { createClient } from "@supabase/supabase-js";
import * as tus from "tus-js-client";
import { createReadStream, statSync } from "node:fs";

// Manual Bunny upload check. Everything comes from the environment:
//   VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, TEST_ADMIN_EMAIL,
//   TEST_ADMIN_PASSWORD, and optionally TEST_VIDEO_PATH.
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}
const supabase = createClient(
  requireEnv("VITE_SUPABASE_URL"),
  requireEnv("VITE_SUPABASE_PUBLISHABLE_KEY"),
);

const filePath = process.env.TEST_VIDEO_PATH ?? "/tmp/upload-test.mp4";
const title = `Upload test ${new Date().toISOString()}`;

const { data: signInData, error: signInError } =
  await supabase.auth.signInWithPassword({
    email: requireEnv("TEST_ADMIN_EMAIL"),
    password: requireEnv("TEST_ADMIN_PASSWORD"),
  });
if (signInError || !signInData.session)
  throw new Error(`Signin failed: ${signInError?.message}`);
console.log("signed in as admin");

const { data, error } = await supabase.functions.invoke("bunny-create-video", {
  body: { title },
});
if (error)
  throw new Error(
    `create function failed: ${error.message} ${JSON.stringify(error.context ?? {})}`,
  );
console.log("create function returned", {
  videoId: data.videoId,
  libraryId: data.libraryId,
  endpoint: data.tusEndpoint,
  expire: data.authorizationExpire,
});

await new Promise<void>((resolve, reject) => {
  const size = statSync(filePath).size;
  const upload = new tus.Upload(createReadStream(filePath), {
    endpoint: data.tusEndpoint,
    uploadSize: size,
    retryDelays: [0, 1000, 3000],
    chunkSize: 50 * 1024 * 1024,
    removeFingerprintOnSuccess: true,
    headers: {
      AuthorizationSignature: data.authorizationSignature,
      AuthorizationExpire: String(data.authorizationExpire),
      VideoId: data.videoId,
      LibraryId: data.libraryId,
    },
    metadata: {
      filetype: "video/mp4",
      title,
    },
    onProgress(sent, total) {
      console.log(`progress ${sent}/${total}`);
    },
    onError(err) {
      reject(err);
    },
    onSuccess() {
      console.log("upload success", upload.url);
      resolve();
    },
  });
  upload.start();
});
