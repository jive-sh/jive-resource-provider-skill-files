import { Resources } from "@jive-sh/workflow-platform";
import { Effect, Schema } from "effect";
import type { OperationArgs } from "jive-abstract-resource-provider";
import type { skillFiles } from "../src/provider";

type Library = typeof skillFiles.resourceTypes.library;
const Refused = Schema.Struct({ status: Schema.Literal("refused"), reason: Schema.String });
const Hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

const answers = {
  listSkills: Schema.Struct({
    status: Schema.Literal("listed"),
    skills: Schema.Array(Schema.Struct({
      name: Schema.String,
      files: Schema.Finite,
      editedAt: Schema.NullOr(Schema.Finite),
      editedBy: Schema.NullOr(Schema.String),
    })),
  }),
  listFiles: Schema.Struct({
    status: Schema.Literal("listed"),
    files: Schema.Array(Schema.Struct({ path: Schema.String, hash: Hash })),
    nextCursor: Schema.NullOr(Schema.String),
  }),
  readFile: Schema.Union([
    Schema.Struct({ status: Schema.Literal("found"), hash: Hash, text: Schema.String }),
    Schema.Struct({ status: Schema.Literal("missing") }),
  ]),
  writeFile: Schema.Union([
    Schema.Struct({ status: Schema.Literal("written"), hash: Hash }),
    Schema.Struct({ status: Schema.Literal("conflict"), currentHash: Schema.NullOr(Hash) }),
  ]),
};

type Operations = Library["operations"];

/** The organization resolves the declared resource name to a library. */
export function skillFilesClient({ resource }: { readonly resource: string }) {
  const call = <Name extends keyof Operations, S extends Schema.Top>(name: Name, args: OperationArgs<Operations[Name]>, schema: S) =>
    Effect.gen(function* () {
      const resources = yield* Resources.Resources;
      const answer = yield* resources.call({ resource, module: "libraries" satisfies Library["module"], function: name, args });
      return yield* Schema.decodeUnknownEffect(Schema.Union([schema, Refused]))(answer);
    });

  return {
    listSkills: () => call("listSkills", {}, answers.listSkills),
    listFiles: ({ cursor }: OperationArgs<Operations["listFiles"]> = {}) =>
      call("listFiles", cursor === undefined ? {} : { cursor }, answers.listFiles),
    readFile: ({ path }: OperationArgs<Operations["readFile"]>) => call("readFile", { path }, answers.readFile),
    writeFile: ({ path, text, ifHash }: OperationArgs<Operations["writeFile"]>) =>
      call("writeFile", { path, text, ifHash }, answers.writeFile),
  };
}
