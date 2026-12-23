import React from "react";
import { useApp } from "../app/AppContext";
import Button from "./Button.jsx";
import Icon from "./Icon.jsx";
import IconButton from "./IconButton.jsx";

// The top of a page: its name and the X that goes to the map. back = [page,
// name] or onBack adds the way back above it.
export default function PageHead({ title, back, onBack, children }) {
  const { navigate } = useApp();
  return (
    <header className="page-head">
      {back && <Button kind="text" className="page-back" onClick={onBack || (() => navigate(back[0]))}><Icon name="back" size={18} />{back[1]}</Button>}
      <div className="page-name"><h1 className="page-title" tabIndex={-1}>{title}</h1>{children}</div>
      <IconButton icon="close" label="Close, back to the map" className="page-close" onClick={() => navigate("map")} />
    </header>
  );
}
