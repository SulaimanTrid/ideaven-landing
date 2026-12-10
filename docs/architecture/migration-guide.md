# Migration Guide: Legacy Model → Canonical IR v1

## Overview

This guide describes how to migrate existing projects from the legacy model format to the Canonical IR v1.

## Migration Steps

### 1. Automatic Migration (Recommended)

Use the migration API endpoint:

```bash
POST /api/projects/{id}/ir/migrate
{
  "model": <legacy-model-json>,
  "targetVersion": 1,
  "blocklyWorkspace": <optional-blockly-workspace>
}
```

Or use the client-side migration utility:

```typescript
import { migrateToCanonicalIR } from "@/lib/project-model/adapters";

const result = migrateToCanonicalIR({
  projectId: "proj-123",
  ownerId: "user-456",
  existingModel: legacyModel,
  blocklyWorkspaceJson: blocklyWorkspace,
  targetSchemaVersion: 1,
});

if (result.diagnostics.some(d => d.severity === "error")) {
  // Handle errors
}
const canonicalModel = result.model;
```

### 2. Manual Migration (Legacy Format → Canonical IR v1)

If you have a legacy model without `schemaVersion` and `revision`:

```json
// Legacy format (pre-v1)
{
  "type": "app",
  "settings": { "theme": "light" },
  "screens": [
    { "id": "screen-home", "name": "Home", "components": [] }
  ],
  "navigation": { "startScreenId": "screen-home" },
  "variables": [],
  "assets": []
}

// Canonical IR v1
{
  "schemaVersion": 1,
  "revision": 1,
  "type": "app",
  "settings": { "theme": "light" },
  "screens": [
    { "id": "screen-home", "name": "Home", "components": [] }
  ],
  "navigation": { "startScreenId": "screen-home" },
  "variables": [],
  "assets": []
}
```

### 3. Blockly Workspace Migration

If you have a stored Blockly workspace:

```typescript
import { migrateToCanonicalIR } from "@/lib/project-model/adapters";

const result = migrateToCanonicalIR({
  projectId: "proj-123",
  ownerId: "user-456",
  blocklyWorkspaceJson: storedBlocklyWorkspace,
  screenId: "screen-home",
  targetSchemaVersion: 1,
});

// The result.model will have the canonical IR with logic converted from Blockly
```

## Common Migration Issues

### Issue: Missing schemaVersion
**Error**: `INVALID_SCHEMA_VERSION`
**Fix**: Add `"schemaVersion": 1` to the model root.

### Issue: Missing revision
**Error**: `INVALID_REVISION` (revision must be >= 1)
**Fix**: Add `"revision": 1` to the model root.

### Issue: Duplicate component IDs
**Error**: `DUPLICATE_COMPONENT_ID`
**Fix**: Ensure all component IDs are unique within each screen (including nested children).

### Issue: Invalid startScreenId
**Error**: `INVALID_START_SCREEN`
**Fix**: Ensure `navigation.startScreenId` matches an existing screen ID.

### Issue: Unsupported Blockly blocks
**Warning**: `UNSUPPORTED_BLOCK`
**Fix**: These blocks are preserved in diagnostics but not converted. Add custom handlers or update block types.

## Version Upgrades

### v1 → v2 (Future)
When schema version 2 is released, run:

```typescript
import { upgradeSchemaVersion } from "@/lib/project-model/adapters";

const result = upgradeSchemaVersion(model, 2);
// result.model has schemaVersion: 2
// result.diagnostics contains migration info
```

## Validation After Migration

Always validate the migrated model:

```typescript
import { validateModel } from "@/lib/project-model/adapters";

const diagnostics = validateModel(canonicalModel);
const errors = diagnostics.filter(d => d.severity === "error");
if (errors.length > 0) {
  throw new Error(`Migration produced invalid model: ${errors.map(e => e.message).join(", ")}`);
}
```

## Rollback

If migration fails, the original model is preserved. You can:
1. Fix the issues reported in diagnostics
2. Re-run migration
3. Or manually edit the canonical model

## Testing Migration

```typescript
// Round-trip test
const original = createTestModel();
const migrated = migrateToCanonicalIR({ ...options, existingModel: original });
const back = convertIRToBlocklyWorkspace(migrated.model, "screen-home");
expect(back.diagnostics.filter(d => d.severity === "error").length).toBe(0);
```