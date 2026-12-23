import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import Button from "./Button.jsx";
import Sheet from "./Sheet.jsx";

const ConfirmContext = createContext(async () => false);
// const confirm = useConfirm();
// if (await confirm("Delete Howlers?", {action: "Delete", detail: "There is no undo."})) ...
// Resolves true only when the action is pressed; dismissing is "no".
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  const answer = useRef(false);
  const confirm = useCallback((title, { action = "Delete", keep = "Keep", detail = "" } = {}) => new Promise((resolve) => {
    answer.current = false;
    setAsk({ title, action, keep, detail, resolve });
  }), []);
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {ask && (
        <Sheet title={ask.title} plain className="confirm" onClose={() => { ask.resolve(answer.current); setAsk(null); }}>
          {(close) => <>
            {ask.detail && <p>{ask.detail}</p>}
            <div className="actions"><Button kind="plain" onClick={close}>{ask.keep}</Button>
            <Button className={/^(Delete|Discard)/.test(ask.action) ? "btn-danger" : ""} onClick={() => { answer.current = true; close(); }}>{ask.action}</Button></div>
          </>}
        </Sheet>
      )}
    </ConfirmContext.Provider>
  );
}
