import { Resources } from "@jive-sh/workflow-platform";
import { Effect, pipe, Schema } from "effect";
import type { OperationArgs } from "jive-abstract-resource-provider";
import type { skillFiles } from "../src/provider";

type Library = typeof skillFiles.resourceTypes.library;
const Refused = Schema.Struct({ status: Schema.Literal("refused"), reason: Schema.String });
const Hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

/** What the methods take that may be absent, as a connector gets it: no cursor for the first page, a null hash for no file. */
const requests = {
  listFiles: Schema.Struct({ cursor: Schema.OptionFromOptionalKey(Schema.String) }),
  writeFile: Schema.Struct({ path: Schema.String, text: Schema.String, ifHash: Schema.OptionFromNullOr(Schema.String) }),
};

/** What the methods answer. A field that may be absent has a name of its own here, so that a check for null fails to compile. */
const answers = {
  listSkills: Schema.Struct({
    status: Schema.Literal("listed"),
    skills: Schema.Array(
      pipe(
        Schema.Struct({
          name: Schema.String,
          files: Schema.Finite,
          lastEditedAt: Schema.OptionFromNullOr(Schema.Finite),
          lastEditedBy: Schema.OptionFromNullOr(Schema.String),
        }),
        Schema.encodeKeys({ lastEditedAt: "editedAt", lastEditedBy: "editedBy" }),
      ),
    ),
  }),
  listFiles: pipe(
    Schema.Struct({
      status: Schema.Literal("listed"),
      files: Schema.Array(Schema.Struct({ path: Schema.String, hash: Hash })),
      nextPageCursor: Schema.OptionFromNullOr(Schema.String),
    }),
    Schema.encodeKeys({ nextPageCursor: "nextCursor" }),
  ),
  readFile: Schema.Union([
    Schema.Struct({ status: Schema.Literal("found"), hash: Hash, text: Schema.String }),
    Schema.Struct({ status: Schema.Literal("missing") }),
  ]),
  writeFile: Schema.Union([
    Schema.Struct({ status: Schema.Literal("written"), hash: Hash }),
    pipe(
      Schema.Struct({ status: Schema.Literal("conflict"), existingHash: Schema.OptionFromNullOr(Hash) }),
      Schema.encodeKeys({ existingHash: "currentHash" }),
    ),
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
    listFiles: (page: typeof requests.listFiles.Type) => call("listFiles", Schema.encodeSync(requests.listFiles)(page), answers.listFiles),
    readFile: ({ path }: OperationArgs<Operations["readFile"]>) => call("readFile", { path }, answers.readFile),
    writeFile: (edit: typeof requests.writeFile.Type) => call("writeFile", Schema.encodeSync(requests.writeFile)(edit), answers.writeFile),
  };
}
