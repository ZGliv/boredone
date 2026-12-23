import React from "react";
import { Button, Sheet } from "../ui";

export default function ImportDialog({ account, importing, importBusy, storageError, onClose, onExport, onExportOriginal, onRestore }) {
  const recovering = !!importing.recovery;
  return (
    <Sheet title={recovering ? "Replace what is here?" : "Add this backup?"} onClose={onClose} canDismiss={!importBusy} className="import-sheet">
      <p>
        {recovering ? `${importing.count} ${importing.count === 1 ? "place" : "places"} in this backup.` : account?.owner
          ? `${importing.count} to add to your account.`
          : `${importing.added} new, ${importing.updated} updated. Where both have a place, the newer copy is kept.`}
      </p>
      {recovering && <p>They replace the damaged data on this device. A copy of that data stays on this device, and unfinished visits and plans stay as they are.</p>}
      {storageError && <p className="error-line" role="alert">{storageError}</p>}
      <div className="actions">
        <Button disabled={importBusy} onClick={onRestore}>{importBusy ? (recovering ? "Replacing" : "Adding") : (recovering ? "Replace" : "Add")}</Button>
        <Button kind="plain" disabled={importBusy} onClick={recovering ? onExportOriginal : onExport}>{recovering ? "Download the original first" : "Save a backup first"}</Button>
      </div>
    </Sheet>
  );
}
