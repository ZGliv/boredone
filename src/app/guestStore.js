import { readLibrary, writeLibrary, restoreDamagedLibrary, readRetainedOriginal, prepareDeviceErase, eraseDeviceJournal, readDrafts, writeDraft, deleteDraft, deleteUnreadDrafts } from "../storage";
import { backupPayload, MAX_BACKUP_BYTES, validateBackup, validateOuting } from "../model";

// The device-only journal used when no account is signed in.
export const guestStore={read:readLibrary,prepareErase:prepareDeviceErase,erase:eraseDeviceJournal,restoreDamaged:restoreDamagedLibrary,readRetainedOriginal,save:(outings,revision,{draftId,draftStamp}={})=>writeLibrary(outings,revision,draftId,draftStamp),readDrafts,writeDraft,deleteDraft,deleteUnreadDrafts,channelName:"boredone-journal",backup:backupPayload,validateBackup,backupLimit:MAX_BACKUP_BYTES,validateOuting:value=>validateOuting(value)};
