import { v } from "convex/values";
import { Option } from "effect";
import { defineResourceProvider, defineResourceType, OPERATION_DEFAULTS, segmentedId, type ComponentName, type ProviderComponentApi } from "jive-abstract-resource-provider";

const libraryId = segmentedId({
  parts: [{ name: "library", allowed: /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/ }],
  ignoresCase: false,
  reach: "library",
});
const hashOrNull = v.union(v.string(), v.null());

/** A library holds synced skills and the current versions of their files. */
export const skillFiles = defineResourceProvider({
  kind: "skill-files",
  resourceTypes: {
    library: defineResourceType({
      module: "libraries",
      label: "Skill libraries",
      description: "Libraries of synced skills and their files",
      spec: v.object({}),
      resource: v.object({ id: v.string() }),
      changes: v.object({}),
      parent: v.object({}),
      id: libraryId,
      createdIn: { id: libraryId, readId: () => Option.none(), write: (spec) => spec },
      listedIn: "everything",
      idAfterChanges: () => "unchanged",
      permissions: ["read", "write"],
      requires: { create: "write", get: "read", list: "read", update: "write", remove: "write" },
      operations: {
        listSkills: {
          ...OPERATION_DEFAULTS,
          args: {},
          returns: v.object({
            status: v.literal("listed"),
            skills: v.array(v.object({ name: v.string(), files: v.number(), editedAt: v.union(v.number(), v.null()), editedBy: v.union(v.string(), v.null()) })),
          }),
          requires: "read",
        },
        listFiles: {
          ...OPERATION_DEFAULTS,
          args: { cursor: v.optional(v.string()) },
          returns: v.object({
            status: v.literal("listed"),
            files: v.array(v.object({ path: v.string(), hash: v.string() })),
            nextCursor: v.union(v.string(), v.null()),
          }),
          requires: "read",
        },
        readFile: {
          ...OPERATION_DEFAULTS,
          args: { path: v.string() },
          returns: v.union(
            v.object({ status: v.literal("found"), hash: v.string(), text: v.string() }),
            v.object({ status: v.literal("missing") }),
          ),
          requires: "read",
        },
        writeFile: {
          ...OPERATION_DEFAULTS,
          args: { path: v.string(), text: v.string(), ifHash: hashOrNull },
          returns: v.union(
            v.object({ status: v.literal("written"), hash: v.string() }),
            v.object({ status: v.literal("conflict"), currentHash: hashOrNull }),
          ),
          requires: "write",
        },
      },
    }),
  },
});

export type SkillFilesComponentApi<Name extends ComponentName = ComponentName> = ProviderComponentApi<typeof skillFiles, Name>;
