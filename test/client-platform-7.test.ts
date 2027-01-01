import { expect, test } from "bun:test";
import { Resources } from "@jive-sh/workflow-platform";
import { Effect, Option, Result } from "effect";
import { skillFilesClient } from "../client";

type Call = Resources.IResources["call"];
type Request = Parameters<Call>[0];

test("propagates a ResourceCallRefused failure unchanged after one call without retrying", async () => {
  const requests: Array<Request> = [];
  const refusal = new Resources.ResourceCallRefused({
    resource: "skills",
    call: "libraries.writeFile",
    refusal: { tag: "OutsideStepAccess", message: "step does not list the resource skills in its access" },
  });
  const call: Call = function* (request) {
    requests.push(request);
    return yield* Effect.fail(refusal);
  };
  const writing = skillFilesClient({ resource: "skills" }).writeFile({ path: "jive/SKILL.md", text: "new", ifHash: Option.none() });
  const outcome = await Effect.runPromise(Effect.result(Effect.provideService(writing, Resources.Resources, { call })));
  expect(requests.map((request) => JSON.stringify(request))).toEqual([
    '{"resource":"skills","module":"libraries","function":"writeFile","args":{"path":"jive/SKILL.md","text":"new","ifHash":null}}',
  ]);
  expect(outcome).toEqual(Result.fail(refusal));
  if (Result.isFailure(outcome) && outcome.failure._tag === "ResourceCallRefused") {
    expect(outcome.failure).toBe(refusal);
    expect(outcome.failure.refusal).toEqual(refusal.refusal);
  }
});
