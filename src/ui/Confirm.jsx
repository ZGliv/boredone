import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import Button from "./Button.jsx";
import Sheet from "./Sheet.jsx";
import Word from "./Word.jsx";

const ConfirmContext = createContext(async () => false);
// const confirm = useConfirm();
// if (await confirm("Delete Howlers?", {action: "Delete", detail: "There is no undo."})) ...
// Resolves true only when the action is pressed; dismissing is "no".
export const useConfirm = () => useContext(ConfirmContext);

// On a wide screen the question stands over what was pressed (ui.css).
function spotOf(el) {
  const box = el && el !== document.body ? el.getBoundingClientRect() : null;
  if (!box) return undefined;
  const clamp = (n, most) => `${Math.round(Math.max(0, Math.min(most, n)))}px`;
  return { "--at-x": clamp(box.left - 20, innerWidth - 480), "--at-y": clamp(innerHeight - box.bottom - 12, innerHeight - 320) };
}

export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null);
  const answer = useRef(false);
  const confirm = useCallback((title, { action = "Delete", keep = "Keep", detail = "" } = {}) => new Promise((resolve) => {
    answer.current = false;
    setAsk({ title, action, keep, detail, resolve, at: spotOf(document.activeElement) });
  }), []);
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {ask && (
        <Sheet title={ask.title} plain at={ask.at} className="confirm" onClose={() => { ask.resolve(answer.current); setAsk(null); }}>
          {(close) => <>
            {ask.detail && <p>{ask.detail}</p>}
            <Word side="left" onClick={close}>{ask.keep}</Word>
            <Button onClick={() => { answer.current = true; close(); }}>{ask.action}</Button>
          </>}
        </Sheet>
      )}
    </ConfirmContext.Provider>
  );
}
