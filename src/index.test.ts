import { expect, test } from "bun:test";
import { Result, Schema } from "effect";
import {
  extractResourceProviderManifest,
  ResourceProviderManifestSchema,
  validateResourceProvider,
} from "jive-abstract-resource-provider";
import * as providerModule from "./index";
import { skillFiles } from "./index";

test("extractResourceProviderManifest and validateResourceProvider accept skillFiles", () => {
  const extracted = extractResourceProviderManifest({
    packageName: "jive-resource-provider-skill-files",
    entry: providerModule,
  });
  expect(Result.isSuccess(extracted)).toBe(true);
  if (Result.isFailure(extracted)) return;

  expect(extracted.success.kind).toBe("skill-files");
  expect(extracted.success.exportName).toBe("skillFiles");
  expect(extracted.success.resourceTypes.map((rt) => rt.name)).toEqual(["library"]);
  expect(extracted.success.resourceTypes[0]?.module).toBe("libraries");
  expect(extracted.success.resourceTypes[0]?.idParts).toEqual(["library"]);
  expect(extracted.success.resourceTypes[0]?.permissions).toEqual(["read", "write"]);
  expect(extracted.success.resourceTypes[0]?.operations.map((op) => op.name)).toEqual([
    "listSkills",
    "listFiles",
    "readFile",
    "writeFile",
  ]);
  expect(() =>
    Schema.decodeUnknownSync(ResourceProviderManifestSchema, { onExcessProperty: "error" })(extracted.success),
  ).not.toThrow();

  const validated = validateResourceProvider({
    provider: skillFiles,
    exportName: "skillFiles",
    packageName: "jive-resource-provider-skill-files",
  });
  expect(Result.isSuccess(validated)).toBe(true);
});
