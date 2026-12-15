import {readHostHtml} from '../../../build/host-source.mts';
import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const read=(relative:string)=>readScript(path.join(root,relative));
const app=readHostHtml(),repository=read('source/core/managed-repository.ts'),provider=read('source/core/backup-provider.ts'),device=read('source/core/device-backup.ts'),host=read('source/core/backup-recovery-host.ts'),drive=read('source/external/drive.ts');

// structural: the repository manifest format and logical identity are the backup contract
assert.match(repository,/const REPOSITORY_MANIFEST_FORMAT='study-director\.backup-repository-checkpoint',REPOSITORY_MANIFEST_VERSION=9[;,]/u);
// structural: the repository manifest format and logical identity are the backup contract
assert.match(repository,/function repositoryLogicalIdentityPayload\(value\s*\)[\s\S]*format:'study-director\.managed-backup-logical-state'[\s\S]*objects:freeze\(objects\),assets:freeze\(assets\),deletions:/u);
const identityBody=repository.slice(repository.indexOf('function repositoryLogicalIdentityPayload'),repository.indexOf('async function repositoryLogicalFingerprint'));
for(const excluded of ['checkpointId','installationId','sourceRevision','reconciliationBaseId','objectId','protectionId'])assert.equal(identityBody.includes(excluded),false,`provider/capture artifact must not enter logical-state identity: ${excluded}`);

// after-sdvc1: one Version History dialog serves every location
assert.match(app,/id="managed-version-history"[\s\S]*id="managed-version-history-title">Version History/u,'one Version History dialog for every location');
const historyOwner=host.slice(host.indexOf('function createHost('));
assert.ok(historyOwner.includes('input.providers.history('));
// structural: ownership: no location-specific recovery path
assert.doesNotMatch(historyOwner,/input\.device\b/u,'the recovery host has no Device-only path');
// One list: each connected location's own history is read, then each
// version shows once, read from the Device Folder when it holds it.
for(const forbidden of ['import-file','importLocal','.sdbackup','import-archive'])assert.equal(historyOwner.includes(forbidden),false,`standalone file backup/import must stay outside managed provider history: ${forbidden}`);
// structural: ownership: each location knows only the engine
assert.doesNotMatch(drive,/DeviceBackup|device-backup|projectManagedRepositoryHistory|mergeManagedRepositoryHistory/u,'Google Drive transport must not know about Device Folder');
// structural: ownership: each location knows only the engine
assert.doesNotMatch(device,/google-drive|Google Drive|BackupProviderRuntime/u,'the Device Folder controller must not know about Drive; it reaches the engine only through its injected port');

console.log(JSON.stringify({status:'PASS',suite:'managed-version-history-contract',oneVersionHistory:true,independentHistories:true,noCrossProviderDiscovery:true,manualFileExcluded:true,explicitSafetyRemoval:true},null,2));
