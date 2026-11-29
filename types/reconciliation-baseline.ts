import type {Limits} from './record-models.ts';
import type {MetaCompanion,MetaOwner} from './app-meta.ts';
import type {ReconciliationBaselineModule} from '../source/core/reconciliation-baseline.ts';
export type BaselineNote=Readonly<{label:string;text:string}>;
export type BaselineDays=Readonly<Record<string,string>>;
export type PersonalFields=Readonly<{format:'study-director.reconciliation-personal-fields';version:1;preferences:Readonly<Record<'studentName'|'theme'|'presentation'|'quote'|'practiceCueMode'|'fontScale'|'practiceTargetMs'|'soundMode',string>>;nudge:Readonly<Record<'present'|'enabled'|'sound'|'nudgeAfter'|'breakMinutes',string>>;draft:string;defaultId:string;savedPlanOrder:string;savedPlans:Readonly<Record<string,string>>;order:readonly string[]}>;
export type BaselineHeader=Readonly<{format:'study-director.reconciliation-base';version:5;checkpointId:string;establishedAt:string;noteCount:number;noteKeyFingerprint:string;personalFingerprint:string;personalFields:PersonalFields|null;sessionFingerprint:string;sessionContentFingerprint:string|null}>;
export type BaselineNoteRecord=BaselineNote&Readonly<{format:'study-director.reconciliation-base-note';version:1;key:string}>;
export type BaselineDayRecord=Readonly<{format:'study-director.reconciliation-base-days';version:2;month:string;days:BaselineDays;semanticDays:BaselineDays}>;
export type BaselineCodecInput={limits:Pick<Limits,'maxRichTextBytes'|'maxAreaNameChars'|'maxNotes'>;isNoteKey(value:unknown):boolean};
export type BaselineStoreInput={codec:ReturnType<ReconciliationBaselineModule['createCodec']>;families:{days:string;header:string;notes:string};meta:MetaOwner};
export type BaselineUpdate={format:'study-director.reconciliation-base-update';version:4;noteCount:number;noteKeyFingerprint:string;updates:Readonly<Record<string,BaselineNote>>;deletes:readonly string[];personalFields:PersonalFields|null}&({full:true;baseCheckpointId:string;personalFingerprint:string;sessionFingerprint:string;sessionContentFingerprint:string;noteKeys:readonly string[];days:Readonly<Record<string,BaselineDays>>;semanticDays:Readonly<Record<string,BaselineDays>>}|{full:false;baseCheckpointId:string;personalFingerprint:string|null;sessionFingerprint:string|null;sessionContentFingerprint:string|null;noteKeys:null;days:Readonly<Record<string,BaselineDays|null>>;semanticDays:Readonly<Record<string,BaselineDays|null>>});
// A validated base update to apply inside another owner's appMeta transaction.
export type BaselineStage=Readonly<{checkpointId:string;join:MetaCompanion}>;
