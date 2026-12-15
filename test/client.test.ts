import { expect, test } from "bun:test";
import { Resources } from "@jive-sh/workflow-platform";
import { Effect } from "effect";
import { skillFilesClient } from "../client";

test("preserves a conditional write conflict without forwarding a library id", async () => {
  const hash = "a".repeat(64);
  const client = skillFilesClient({ resource: "skills" });
  const call: Resources.IResources["call"] = function* (request) {
    expect(request).toStrictEqual({
      resource: "skills",
      module: "libraries",
      function: "writeFile",
      args: { path: "jive/SKILL.md", text: "new", ifHash: null },
    });
    return { status: "conflict", currentHash: hash };
  };

  const edit = { id: "other", path: "jive/SKILL.md", text: "new", ifHash: null };
  const answer = await Effect.runPromise(Effect.provideService(
    client.writeFile(edit),
    Resources.Resources,
    { call },
  ));
  expect(answer).toEqual({ status: "conflict", currentHash: hash });
});

test("lists and reads the declared library with only the operation arguments", async () => {
  const client = skillFilesClient({ resource: "skills" });
  const requests: Parameters<Resources.IResources["call"]>[0][] = [];
  const call: Resources.IResources["call"] = function* (request) {
    requests.push(request);
    if (request.function === "listSkills") return { status: "listed", skills: [] };
    if (request.function === "listFiles") return { status: "listed", files: [], nextCursor: null };
    return { status: "missing" };
  };
  const page = { id: "other", cursor: "next" };
  const file = { id: "other", path: "jive/SKILL.md" };
  await Effect.runPromise(Effect.provideService(Effect.gen(function* () {
    yield* client.listSkills();
    yield* client.listFiles();
    yield* client.listFiles(page);
    yield* client.readFile(file);
  }), Resources.Resources, { call }));

  const library = { resource: "skills", module: "libraries" };
  expect(requests).toStrictEqual([
    { ...library, function: "listSkills", args: {} },
    { ...library, function: "listFiles", args: {} },
    { ...library, function: "listFiles", args: { cursor: "next" } },
    { ...library, function: "readFile", args: { path: file.path } },
  ]);
});
