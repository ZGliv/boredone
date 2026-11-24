import React from "react";
import { Button, Sheet } from "../ui";

export default function ImportDialog({ account, importing, importBusy, storageError, onClose, onExport, onExportOriginal, onRestore }) {
  const recovering = !!importing.recovery;
  return (
    <Sheet title={recovering ? "Replace damaged journal?" : "Import backup"} onClose={onClose} canDismiss={!importBusy} className="import-sheet">
      <p className="import-facts t-tab">
        {recovering ? `${importing.count} record${importing.count === 1 ? "" : "s"} in this backup` : account?.owner
          ? `${importing.count} to merge`
          : `${importing.added} new · ${importing.updated} updated`}
      </p>
      {recovering && <p className="import-explanation">Your current damaged journal will be replaced. Its original data will be retained on this device. Unfinished drafts stay unchanged.</p>}
      {storageError && <p className="page-status" role="alert">{storageError}</p>}
      <div className="confirm-actions">
        <Button variant="quiet" disabled={importBusy} onClick={recovering ? onExportOriginal : onExport}>{recovering ? "Download original" : "Export first"}</Button>
        <Button variant="primary" disabled={importBusy} onClick={onRestore}>{importBusy ? (recovering ? "Restoring" : "Merging") : (recovering ? "Replace and restore" : "Merge")}</Button>
      </div>
    </Sheet>
  );
}
