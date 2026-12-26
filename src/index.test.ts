import { describe, expect, test } from "bun:test";
import { Option, Result, Schema } from "effect";
import {
  extractResourceProviderManifest,
  ResourceProviderManifestSchema,
  validateResourceProvider,
  type OperationDefinition,
} from "jive-abstract-resource-provider";
import * as providerModule from "./index";
import { skillFiles } from "./index";

test("extractResourceProviderManifest and validateResourceProvider accept skillFiles", () => {
  const source = { packageName: "jive-resource-provider-skill-files", maybeConfiguredKind: Option.none() };
  const manifest = Result.getOrThrow(extractResourceProviderManifest({ ...source, entry: providerModule }));

  expect(manifest.kind).toBe("skill-files");
  expect(manifest.exportName).toBe("skillFiles");
  expect(manifest.resourceTypes.map(({ name, module, idParts }) => ({ name, module, idParts }))).toEqual([
    { name: "library", module: "libraries", idParts: Option.some(["library"]) },
  ]);
  const published = Schema.encodeSync(ResourceProviderManifestSchema)(manifest);
  expect(Schema.decodeUnknownSync(ResourceProviderManifestSchema, { onExcessProperty: "error" })(published)).toEqual(manifest);

  const validated = validateResourceProvider({ ...source, provider: skillFiles, exportName: "skillFiles" });
  expect(Result.getOrThrow(validated)).toEqual(manifest);
});

describe("what a grant on a skill library is checked against", () => {
  const { library } = skillFiles.resourceTypes;
  const skills = { id: "My_Skills-1", reach: "my_skills-1", parts: { library: "My_Skills-1" } };

  test("an id is read into its library, and the library back into the same id", () => {
    expect(library.id.parseId("My_Skills-1")).toEqual(Option.some(skills));
    expect(library.id.fromParts(skills.parts)).toEqual(Option.some(skills));
  });

  test.each(["", "*", "..", "-skills", "_skills", "my.skills", "my skills", "skills/jive", "a".repeat(81)])("%p names no library", (text) => {
    expect(library.id.parseId(text)).toEqual(Option.none());
    expect(library.id.fromParts({ library: text })).toEqual(Option.none());
  });

  test("no library is created: the outside system manages them, and lists every one", () => {
    expect(library.createdIn.id).toBe(library.id);
    expect(library.createdIn.readId({})).toEqual(Option.none());
    expect(library.createdIn.write({}, skills)).toEqual({});
    expect(library.listedIn).toBe("everything");
    expect(library.idAfterChanges(skills, {})).toBe("unchanged");
  });

  test("reading needs read, and only writing a file needs write", () => {
    expect(library.permissions).toEqual(["read", "write"]);
    expect(library.requires).toEqual({ create: "write", get: "read", list: "read", update: "write", remove: "write" });
    const definitions: Readonly<Record<string, OperationDefinition>> = library.operations;
    expect(Object.entries(definitions).map(([name, { requires, authorizeOn, idArguments }]) => ({ name, requires, authorizeOn, idArguments }))).toEqual([
      { name: "listSkills", requires: "read", authorizeOn: "resource", idArguments: [] },
      { name: "listFiles", requires: "read", authorizeOn: "resource", idArguments: [] },
      { name: "readFile", requires: "read", authorizeOn: "resource", idArguments: [] },
      { name: "writeFile", requires: "write", authorizeOn: "resource", idArguments: [] },
    ]);
  });
});
