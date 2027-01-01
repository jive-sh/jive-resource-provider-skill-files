# jive-resource-provider-skill-files

The Jive resource provider for skill files: libraries of synced skills and the current versions of their files. It
defines what every skill library looks like to Jive: its resource type, the permissions a grant can give on it, and the
functions a connector exposes for it. A connector for a real system implements it, so a workflow step reads and edits
skills the same way wherever they are kept, and the Jive app shows the same name for skill libraries on every skill
files connector's page. It also ships a typed client a workflow step calls.

This package extends [`jive-abstract-resource-provider`](https://www.npmjs.com/package/jive-abstract-resource-provider),
which defines `defineResourceProvider` and builds and validates resource provider contracts with the
`jive-resource-provider` CLI. Signing in, the gate that checks every call, and the `jive-connector` CLI that builds a
connector belong to [jive-abstract-connector](https://github.com/jive-sh/jive-abstract-connector), which defines
`defineConnector`.

## Resource types

| Type | Label | Module | Is | Permissions |
| --- | --- | --- | --- | --- |
| `library` | Skill libraries | `libraries` | A library of synced skills and their files | `read` (get, list, `listSkills`, `listFiles`, `readFile`), `write` (`writeFile`) |

Grant `read` to list skills and files or read their text. Grant `write` to create or replace one file at a time,
conditionally. The outside system manages its libraries, so a connector refuses creating one.

## Workflow steps

Install `@jive-sh/workflow-platform` `^2.2.0`, `^4.0.0`, `^5.0.0`, `^7.2.0` or `^8.0.0` to use the workflow client. The audit tests it on each, and verifies the provider without the optional peer.

Declare `skills` in the workflow's `resources` and give the step access to it and the platform's
`Resources.Resources` service. The organization resolves `skills` to the bound library.

```ts
import { Resources } from "@jive-sh/workflow-platform";
import { skillFilesClient } from "jive-resource-provider-skill-files/client/index.ts";

const resources = {
  skills: { provider: "skill-files", type: "library", permissions: ["read", "write"] },
};
const access = { services: [Resources.Resources], resources: ["skills"] };

const skills = skillFilesClient({ resource: "skills" });
```

| Method | Result |
| --- | --- |
| `listSkills()` | Synced skill names and file counts, with the time and author of the latest edit in `lastEditedAt` and `lastEditedBy`. |
| `listFiles({ cursor })` | Live file paths and SHA-256 hashes. Pass `Option.none()` on the first call. Continue until `nextPageCursor` is none, even if a page has no files. |
| `readFile({ path })` | Current UTF-8 text and its SHA-256 hash, or `missing`. Paths are relative to the library, such as `jive/SKILL.md`. |
| `writeFile({ path, text, ifHash })` | `written` with the new hash, or `conflict` with the current one in `existingHash`. Use the hash the edit was built on, or `Option.none()` to require the path to be absent. |

What may be absent is an Effect `Option` in both directions, where a connector takes and answers null or leaves the field out.

Every call can return `refused` with a reason. A write is atomic for one file. To append history after a conflict, read
the new version and rebuild the edit before retrying. Large files and binary content need another transport.

## Implementing it

A connector lists this provider with every other provider its account offers, under one sign-in:

```ts
import { defineConnector } from "jive-abstract-connector";
import { skillFiles } from "jive-resource-provider-skill-files";

export const connector = defineConnector({ providers: [skillFiles], system });
```

Its component then exposes `SkillFilesComponentApi`, and the connector's build fails when the component's functions
differ from it.
