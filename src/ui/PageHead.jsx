import React from "react";
import { useApp } from "../app/AppContext";
import Word from "./Word.jsx";

// A page's name with the way back beside its first line, at the right edge:
// "Map", or `back` = [page, word]. onBack: for a way back that is not a page.
export default function PageHead({ title, back = ["map", "Map"], onBack, children }) {
  const { navigate } = useApp();
  return (
    <header className="page-head">
      <div className="page-name"><h1 className={`page-title${String(title || "").length > 26 ? " is-long" : ""}`} tabIndex={-1}>{title}</h1>{children}</div>
      <Word side="right" onClick={onBack || (() => navigate(back[0]))}>{back[1]}</Word>
    </header>
  );
}
