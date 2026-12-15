import {readRuntimeSource} from '../../helpers/runtime-source.mts';
import {readHostHtml} from '../../../build/host-source.mts';
import {readScript} from '../../../build/source-script.mts';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app=readHostHtml();
const backup=readScript('source/core/backup.ts');
const provider=readScript('source/core/backup-provider.ts');
const presentation=readRuntimeSource('source/core/backup-presentation.ts');
const device=readScript('source/core/device-backup.ts');
const host=readScript('source/core/backup-recovery-host.ts');
const actions=readScript('source/core/backup-actions-host.ts');
const guide=readScript('source/external/guide.ts');
const styles=fs.readFileSync('source/styles/core.css','utf8');
const reconciliation=readScript('source/core/reconciliation.ts');
const reconciliationUi=readScript('source/core/reconciliation-ui.ts');

const dataStart=app.indexOf('class="backup-model-disclosure'),dataEnd=app.indexOf('class="library-danger"',dataStart),dataSurface=app.slice(dataStart,dataEnd);
assert.ok(dataStart>=0&&dataEnd>dataStart);
// after-sdvc1: the rendered Data & Backup explanation (backup model, versions, several devices, portable backup, what is included)
assert.match(dataSurface,/>Backup model</u);assert.match(dataSurface,/Local-first · syncs through Drive/u);assert.match(dataSurface,/>Versions</u);assert.match(dataSurface,/Device Folder and Google Drive each keep verified versions independently/u);assert.match(dataSurface,/>Several devices</u);assert.match(dataSurface,/takes in what your other devices changed, then uploads its own changes/u);assert.match(dataSurface,/marked Needs review/u);assert.match(dataSurface,/>Portable backup</u);assert.match(dataSurface,/one complete <span class="ui-mono">\.sdbackup<\/span> file/u);assert.match(dataSurface,/it is not part of Version History/u);assert.match(dataSurface,/Saved Days \/ Diary &amp; Reflections/u);assert.match(dataSurface,/Notes/u);assert.match(dataSurface,/Active Session/u);assert.match(dataSurface,/Referenced attachments/u);assert.match(dataSurface,/Independently retained attachments/u);assert.match(dataSurface,/>Automatic backup</u);assert.doesNotMatch(dataSurface,/>What is included\?</u);
// One Back up now and one Version History for both locations; neither location is ranked.
// after-sdvc1: one rendered Back up now and Version History for every location
assert.match(dataSurface,/id="backup-shared-actions"[^>]*hidden>[\s\S]*id="backup-now"[^>]*data-action="backup-now">Back up now<[\s\S]*id="open-version-history"[^>]*data-action="open-version-history"[^>]*>Version History</u);
// after-sdvc1: one rendered Back up now and Version History for every location
assert.doesNotMatch(dataSurface,/>Primary<|>Optional<|backup-location-badge|recover-device-backup|recover-drive-backup|device-backup-now|drive-backup-now/u,'no per-location Versions or Back up now, and no ranking badges');
// after-sdvc1: the rendered Device Folder row with its Settings panel
assert.match(dataSurface,/>Device Folder</u);assert.match(dataSurface,/id="device-backup-settings"[^>]*>Settings</u);assert.match(dataSurface,/id="device-backup-settings-panel"/u);assert.match(dataSurface,/id="device-backup-repository-name"/u,'the settings name the backup folder inside the chosen folder');
// after-sdvc1: the rendered Drive row and its sync state
assert.match(dataSurface,/>Google Drive</u);assert.match(dataSurface,/id="backup-provider-actions"/u);assert.match(dataSurface,/<span>Sync<\/span><strong>While signed in<\/strong>/u);
// after-sdvc1: explanations open as info popovers
assert.match(dataSurface,/data-action="toggle-backup-info"/u,'backup explanations must use compact info popovers');

// after-sdvc1: Advanced opens closed
assert.match(dataSurface,/class="backup-advanced-disclosure ui-disclosure"/u);assert.doesNotMatch(dataSurface,/class="backup-advanced-disclosure ui-disclosure"[^>]*\sopen(?:\s|>|=)/u,'Advanced must default closed');
// after-sdvc1: the rendered Portable backup section with Export and Restore
assert.match(dataSurface,/id="backup-file-heading">Portable backup</u);assert.match(dataSurface,/>Export backup…</u);assert.match(dataSurface,/>Restore from file…</u);
{
  // How far back versions go is stated once, and matches the retention policy.
  const repository=readScript('source/core/managed-repository.ts'),policy=repository.match(/normalLimit:(\d+),dailyDays:(\d+),weeklyPeriods:(\d+),monthlyPeriods:(\d+),hourlyLimit:(\d+),hourlyWindowHours:(\d+),protectedLimit:1,beforeRestoreProtectionMs:(\d+)\*24\*60\*60\*1000/u);
  assert.ok(policy,'retention policy must be readable');const [,normal,daily,weekly,monthly,hourly,hours,protectedDays]=policy;
// after-sdvc1: the rendered retention note states how many versions are kept
  assert.match(dataSurface,new RegExp(`id="backup-retention-note">Your backups keep ${normal} versions: the latest, ${daily} daily, ${weekly} weekly and ${monthly} monthly, so about ${['','one','two','three','four','five','six'][Number(monthly)]} to ${['','one','two','three','four','five','six'][Number(monthly)+1]} months back\\. They also keep one version per hour from the last ${hours} hours when your notes changed, up to ${hourly} more\\. Before a restore, each device also keeps a safety version for ${Number(protectedDays)} days\\. The Device Folder and Google Drive use the same retention rules but keep independent version histories\\.<`,'u'),'the retention note must match the retention policy');
  // One verb family for getting data back. The Version History labels are checked on the rendered list in tests/unit/backup/backup-recovery-host.mjs.
}
// after-sdvc1: the rendered Storage section
assert.match(dataSurface,/id="security-storage-heading">Storage</u);assert.match(dataSurface,/>Backup encryption</u);assert.match(dataSurface,/>Local storage</u);
// after-sdvc1: the disclosure styling renders; no obsolete Recovery styling
assert.match(styles,/\.backup-advanced-disclosure>summary/u);assert.doesNotMatch(styles,/\.backup-recovery-/u,'obsolete Recovery & History styling must be removed');

// The host draws Google Drive's row from the engine's status, like the Device Folder row.
// structural: ownership: the engine reports status and the host draws every location
assert.doesNotMatch(provider,/document\.createElement\('button'\)|backup-provider-actions/u,'the engine reports status; it never draws location controls');
// after-sdvc1: the Drive row renders from the shared location presentation
assert.match(actions,/function renderDrive\(\)\{[\s\S]*providers\.locationStatus\('google-drive'\)[\s\S]*presentation\.locationLabel\('google-drive',state\)/u,'Drive row must use the shared location presentation with connection history');
// after-sdvc1: the Drive row re-renders on provider status
assert.match(app,/function renderDriveBackup\(\)\{return requireBackupActions\(\)\.renderDrive\(\);\}/u,'the host retains only the checked Drive render bridge');
// after-sdvc1: the Drive row re-renders on provider status
assert.match(app,/BackupProviderRuntime\.subscribeStatus\(renderDriveBackup\)/u);
// after-sdvc1: the Drive row updates when authorization changes
assert.match(provider,/normalized\.subscribeConnection\)normalized\.subscribeConnection\(\(\)=>\{[^\n]*notifyStatus\(\)/u,'provider UI must subscribe to live authorization changes instead of waiting for the next user action');
// after-sdvc1: the Drive row renders connect, cancel and settings
assert.match(dataSurface,/id="connect-drive-backup"[\s\S]*id="cancel-drive-backup"[\s\S]*id="drive-backup-settings"[^>]*data-action="toggle-backup-settings"/u,'the Drive row has the same parts as the Device Folder row: connect, cancel and settings');
// after-sdvc1: Drive settings open in place
assert.match(dataSurface,/id="drive-backup-settings-panel"[\s\S]*id="disconnect-drive-backup"[^>]*data-action="disconnect-drive-backup"/u,'Drive settings open in place, as the Device Folder\'s do');
// structural: ownership: one provider-scoped recovery implementation
assert.doesNotMatch(provider,/backup-provider-import|importLabel/u,'provider overlay must reuse the shared provider-scoped recovery host rather than a second import implementation');
// Every restore names its version, chosen in Version History; no location has a picker of its own.

// after-sdvc1: Kept Versions opens through its checked port
assert.match(app,/createKeptVersions\(Object\.freeze\s*\(\{[\s\S]*controller:Object\.freeze\s*\(\{[\s\S]*status:\(\)=>BackupController\.status\(\)[\s\S]*resolveConvergedKeptVersions:\(\)=>BackupController\.resolveConvergedKeptVersions\(\)[\s\S]*reviewKeptVersions:options=>BackupController\.reviewKeptVersions\(options\)/u,'Kept Versions must adapt the broad Backup controller to its exact checked port.');
// structural: ownership: the host merges location histories; the repository does not
assert.doesNotMatch(host,/input\.repository\.mergeHistory/u,'the host merges what the locations return; the repository is not asked to');
assert.ok(host.includes('choices:[presentation.restoreChoices.missing,presentation.restoreChoices.combine,...(partialAttachments?[]:[presentation.restoreChoices.replace])]'),'partial attachment backups must never offer exact Replace');
// after-sdvc1: recovery progress renders inside Version History
assert.match(app,/id="managed-version-history-progress"[\s\S]*id="managed-version-history-progress-stage"[\s\S]*id="managed-version-history-progress-detail"/u,'Version History must own its structured recovery progress surface.');
// after-sdvc1: recovery progress renders inside Version History
assert.match(host,/function setHistoryProgress[\s\S]*progressStage[\s\S]*progressDetail/u,'managed recovery progress must be rendered inside Version History rather than a generic page footer.');
// after-sdvc1: Version History renders as a centered modal
assert.match(styles,/\.managed-version-history\{position:fixed;inset:0;[\s\S]*margin:auto/u,'Version History must be explicitly centered as an application modal.');
// structural: ownership: the engine reports status and the host draws every location
assert.doesNotMatch(provider,/document\s*\.|getElementById|classList|requestAnimationFrame/u,'the engine draws nothing: the host draws every location from its status and presentation events');
// after-sdvc1: there is no separate Drive dialog in the built app
assert.doesNotMatch(app,/backup-provider-overlay|BackupProviderRuntime\.open\(/u,'there is no separate Drive dialog');
// after-sdvc1: the Drive row's Cancel button reaches the controls
assert.match(app,/'cancel-drive-backup': \(\)=>BackupActions\.cancelDrive\(\)/u,'Drive Cancel routes through the checked controls owner');
// after-sdvc1: Connect prepares sign-in while background work yields, and success leaves no message
assert.match(provider,/async function connectProvider\s*\(selected\s*\)[\s\S]*Promise\s*\.all\s*\(\[foreground\s*\.settled\s*,selected\s*\.prepare\?selected\s*\.prepare\s*\(\s*\):null\]\s*\)[\s\S]*statusText\s*\(''\s*\);return true;/u,'Connect prepares sign-in alongside background work giving way, and a success leaves no message: the row says On');
// after-sdvc1: Version History reopens onto a running recovery from Data & Backup
assert.match(actions,/function renderActions\(\)\{[\s\S]*recovering=rows\.some\(row=>row\.busy===true&&\['history','restore-version','bring-in','remove-version'\]\.includes[\s\S]*versions\.disabled=busy&&!recovering/u,'Version History must remain available to reattach to an active recovery operation.');
// after-sdvc1: permission renewal shows Allow access, not reselection
assert.match(actions,/connect\.textContent=state\.mode==='permission'\?'Allow access':'Choose folder…'/u,'configured Device Folder permission renewal must be presented as Allow access rather than folder reselection.');
// after-sdvc1: returning to the app re-checks folder permission through the activation owner
assert.match(app,/AppActivation\.subscribe\(event=>\{[\s\S]*void DeviceBackupActivation\.handle\(event\.kind\)/u,'foreground return must delegate Device Folder permission opportunity to the checked activation owner.');
// after-sdvc1: returning to the app re-checks folder permission through the activation owner
assert.match(actions,/function createDeviceActivation\([\s\S]*input\.refreshKinds\.has\(String\(kind\|\|''\)\)[\s\S]*await device\.refreshPermission\(\)/u,'the checked Device Folder activation owner filters activation kinds before permission refresh.');
// after-sdvc1: takeover, focus and visibility re-check folder permission
assert.match(app,/refreshKinds:new Set\(\[APP_ACTIVATION_KINDS\.OWNERSHIP_TAKEOVER,APP_ACTIVATION_KINDS\.ORDINARY_FOCUS,APP_ACTIVATION_KINDS\.VISIBILITY_RETURN\]\)/u,'Device Folder permission refresh covers takeover, ordinary focus and visibility return.');
// after-sdvc1: a date rollover does not re-check folder permission
assert.doesNotMatch(app,/refreshKinds:new Set\([^\n]*DATE_ROLLOVER/u,'a date rollover must not prompt/reconnect a Device Folder permission flow.');
// after-sdvc1: returning to the app re-checks folder permission through the activation owner
assert.doesNotMatch(app,/async function refreshDeviceBackgroundPermission\(/u,'unchecked Device Folder activation policy must not return to the main host.');

// after-sdvc1: the optional file safety copy is not offered as a conflict choice
assert.doesNotMatch(backup,/id:'safetyCopy',label:'Optional extra backup copy'[\s\S]*choices:/u,'optional file safety copy must not render as another radio-choice conflict row');


// structural: host composition of the Clear Library safety requirement; the safety version itself is witnessed in device-backup, the host page has no unit harness and P6.3's built-app tests cover it
assert.match(app,/BackupProviderRuntime\.createProtectedSafety\(location\.id,purpose\)/u,'Clear Library must require a verified protected safety version at the connected backup location');
// structural: host composition of the Clear Library safety requirement; the safety version itself is witnessed in device-backup, the host page has no unit harness and P6.3's built-app tests cover it
assert.match(app,/Clear Library stopped because the \$\{location\.label\} safety version could not be verified/u);
// after-sdvc1: Back up now backs up the Device Folder first, then Drive
assert.match(app,/'backup-now': \(\)=>BackupActions\.backUpEverywhere\(\)/u);assert.match(actions,/async function backUpEverywhere\(\)\{[\s\S]*captureActionAuthority\('back up to connected locations'\)[\s\S]*device\.backupNow\(\)[\s\S]*if\(!current\(assertOrigin\)\)return false;[\s\S]*providers\.backup\('google-drive'\)/u,'one Back up now: the Device Folder first, so Drive can take its version');
// after-sdvc1: the Version History button opens it under action authority
assert.match(app,/'open-version-history': \(\)=>BackupActions\.openHistory\(\)/u);assert.match(actions,/async function openHistory\(\)\{[\s\S]*captureActionAuthority\('open backup version history'\)[\s\S]*return withPassword\(\(\)=>current\(assertOrigin\)\?input\.openHistory\(\):false\)/u);
// after-sdvc1: a version's Restore button reaches the recovery host
assert.match(app,/'recover-managed-version': ev=>BackupRecoveryHost\.history\.recover\(ev\)/u);
// after-sdvc1: no retired restore actions exist in the built app
assert.doesNotMatch(app,/'restore-latest-backup'|'recover-device-backup'|'recover-provider-backup'|'bring-in-managed-backup'|'restore-managed-version'/u);
assert.match(host,/reconcileNotes:\(importedNotes,deletions=\[\]\)=>input\.recoveryNotes\.lifecycle\.run\('reconciled-notes',[\s\S]*allowDuringRecoveryQuiescence:true/u,'note recovery must checkpoint Review state through managed-recovery quiescence before canonical note mutation.');
assert.match(host,/restoreNotesSnapshot:snapshotNotes=>input\.recoveryNotes\.lifecycle\.run\('restored-notes-snapshot',[\s\S]*allowDuringRecoveryQuiescence:true/u,'note rollback must retain the same recovery-authorized lifecycle checkpoint path.');
// structural: ownership: recovery note policy stays in the checked recovery host
assert.doesNotMatch(app,/SessionLifecycle\.run\('(?:reconciled-notes|restored-notes-snapshot)'/u,'recovery-specific note lifecycle policy must not return to the unchecked main host.');
// after-sdvc1: Version History is blocked while a study session is active
assert.match(app,/ACTIVE_SESSION_BLOCKED_CLICK_ACTIONS=new Set\(\[[^\]]*'open-version-history'[^\]]*'recover-managed-version'/u);

// after-sdvc1: the guide names no retired restore actions
assert.doesNotMatch(guide,/\["Restore latest"|\["Backup history"|\["Merge from backup"/u);
// after-sdvc1: reconciliation labels the backup side Backup copy
assert.match(reconciliation,/label:'Backup copy'/u);

console.log('Backup/recovery UX architecture contract passed.');
