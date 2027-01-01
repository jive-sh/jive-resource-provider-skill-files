import { expect, test } from "bun:test";
import { Resources } from "@jive-sh/workflow-platform";
import { Resources as Platform2 } from "workflow-platform-2";
import { Resources as Platform4 } from "workflow-platform-4";
import { Resources as Platform5 } from "workflow-platform-5";
import { Resources as Platform72 } from "workflow-platform-7-2";
import { Resources as Platform73 } from "workflow-platform-7-3";
import { Effect, Option, Record, Result, Schema } from "effect";
import { skillFilesClient } from "../client";

/** Each older platform the client runs on. `bun run test:platform-2` names one in PLATFORM, and its tsconfig puts that one in the newest one's place. */
const older: Readonly<Record<string, object>> = {
  "2": Platform2.Resources,
  "4": Platform4.Resources,
  "5": Platform5.Resources,
  "7.2": Platform72.Resources,
  "7.3": Platform73.Resources,
};

test("runs on the platform it says it does", () => {
  const maybeOlder = Option.flatMap(Option.fromUndefinedOr(Bun.env["PLATFORM"]), (version) => Record.get(older, version));
  expect(Object.values(older).filter((each) => each === Resources.Resources)).toEqual(Option.toArray(maybeOlder));
});

type Call = Resources.IResources["call"];
type Request = Parameters<Call>[0];

/** What a call answers, as it arrives: JSON, where a connector writes null. */
const parseAnswer = Schema.decodeSync(Schema.fromJsonString(Schema.Unknown));

const answering = (answer: unknown): Resources.IResources => ({
  *call() {
    return answer;
  },
});

test("preserves a conditional write conflict without forwarding a library id", async () => {
  const hash = "a".repeat(64);
  const client = skillFilesClient({ resource: "skills" });
  const requests: Array<Request> = [];
  const call: Call = function* (request) {
    requests.push(request);
    return { status: "conflict", currentHash: hash };
  };

  const edit = { id: "other", path: "jive/SKILL.md", text: "new", ifHash: Option.none() };
  const answer = await Effect.runPromise(Effect.provideService(client.writeFile(edit), Resources.Resources, { call }));
  expect(answer).toEqual({ status: "conflict", existingHash: Option.some(hash) });
  // As JSON, since a connector gets null for the hash of a file that must not exist yet.
  expect(requests.map((request) => JSON.stringify(request))).toEqual([
    '{"resource":"skills","module":"libraries","function":"writeFile","args":{"path":"jive/SKILL.md","text":"new","ifHash":null}}',
  ]);
});

test("lists and reads the declared library with only the operation arguments", async () => {
  const client = skillFilesClient({ resource: "skills" });
  const requests: Array<Request> = [];
  const call: Call = function* (request) {
    requests.push(request);
    if (request.function === "listSkills") return { status: "listed", skills: [] };
    if (request.function === "listFiles") return parseAnswer('{"status":"listed","files":[],"nextCursor":null}');
    return { status: "missing" };
  };
  const page = { id: "other", cursor: Option.some("next") };
  const file = { id: "other", path: "jive/SKILL.md" };
  await Effect.runPromise(
    Effect.provideService(
      Effect.gen(function* () {
        yield* client.listSkills();
        yield* client.listFiles({ cursor: Option.none() });
        yield* client.listFiles(page);
        yield* client.readFile(file);
      }),
      Resources.Resources,
      { call },
    ),
  );

  const library = { resource: "skills", module: "libraries" };
  expect(requests).toStrictEqual([
    { ...library, function: "listSkills", args: {} },
    { ...library, function: "listFiles", args: {} },
    { ...library, function: "listFiles", args: { cursor: "next" } },
    { ...library, function: "readFile", args: { path: file.path } },
  ]);
});

test("reads what a listing of skills knows of the last edit", async () => {
  const listed = parseAnswer(`{"status":"listed","skills":[
    {"name":"jive","files":2,"editedAt":1900000000000,"editedBy":"someone"},
    {"name":"effect","files":1,"editedAt":null,"editedBy":null}
  ]}`);
  const listing = skillFilesClient({ resource: "skills" }).listSkills();
  expect(await Effect.runPromise(Effect.provideService(listing, Resources.Resources, answering(listed)))).toEqual({
    status: "listed",
    skills: [
      { name: "jive", files: 2, lastEditedAt: Option.some(1900000000000), lastEditedBy: Option.some("someone") },
      { name: "effect", files: 1, lastEditedAt: Option.none(), lastEditedBy: Option.none() },
    ],
  });
});

test.each([
  { page: "a page with another after it", nextCursor: '"next"', nextPageCursor: Option.some("next") },
  { page: "the last page", nextCursor: "null", nextPageCursor: Option.none() },
])("reads the cursor of $page of files", async ({ nextCursor, nextPageCursor }) => {
  const hash = "a".repeat(64);
  const listed = parseAnswer(`{"status":"listed","files":[{"path":"jive/SKILL.md","hash":"${hash}"}],"nextCursor":${nextCursor}}`);
  const listing = skillFilesClient({ resource: "skills" }).listFiles({ cursor: Option.none() });
  expect(await Effect.runPromise(Effect.provideService(listing, Resources.Resources, answering(listed)))).toEqual({
    status: "listed",
    files: [{ path: "jive/SKILL.md", hash }],
    nextPageCursor,
  });
});

test("writes over the version an edit was built on, and learns that the file is gone", async () => {
  const requests: Array<Request> = [];
  const call: Call = function* (request) {
    requests.push(request);
    return parseAnswer('{"status":"conflict","currentHash":null}');
  };
  const ifHash = "b".repeat(64);
  const writing = skillFilesClient({ resource: "skills" }).writeFile({ path: "jive/SKILL.md", text: "new", ifHash: Option.some(ifHash) });
  expect(await Effect.runPromise(Effect.provideService(writing, Resources.Resources, { call }))).toEqual({ status: "conflict", existingHash: Option.none() });
  expect(requests).toStrictEqual([{ resource: "skills", module: "libraries", function: "writeFile", args: { path: "jive/SKILL.md", text: "new", ifHash } }]);
});

test("passes on a refusal, and fails on an answer that says less than it should", async () => {
  const listing = skillFilesClient({ resource: "skills" }).listFiles({ cursor: Option.none() });
  const refusal = { status: "refused" as const, reason: "no grant" };
  expect(await Effect.runPromise(Effect.provideService(listing, Resources.Resources, answering(refusal)))).toEqual(refusal);
  const incomplete = Effect.result(Effect.provideService(listing, Resources.Resources, answering({ status: "listed", files: [] })));
  expect(Result.isFailure(await Effect.runPromise(incomplete))).toBe(true);
});

test("propagates a ResourceCallFailed failure unchanged after one call without retrying", async () => {
  const requests: Array<Request> = [];
  const failure = new Resources.ResourceCallFailed({ resource: "skills", call: "libraries.readFile", cause: "unavailable" });
  const call: Call = function* (request) {
    requests.push(request);
    return yield* Effect.fail(failure);
  };
  const reading = skillFilesClient({ resource: "skills" }).readFile({ path: "jive/SKILL.md" });
  const outcome = await Effect.runPromise(Effect.result(Effect.provideService(reading, Resources.Resources, { call })));
  expect(requests).toStrictEqual([{ resource: "skills", module: "libraries", function: "readFile", args: { path: "jive/SKILL.md" } }]);
  expect(outcome).toEqual(Result.fail(failure));
});
