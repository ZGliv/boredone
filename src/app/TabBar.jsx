import React from "react";
import { Icon } from "../ui";
import { TABS } from "./routes";

// A floating capsule of four tabs on a phone, a floating rail on a wide
// screen; the current tab sits in a darker inset pill.
export default function TabBar({ page, navigate }) {
  const active = page === "settings" ? "journal" : page;
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(([id, label, icon]) => (
        <a key={id} href={`#${id}`} className={`tab tab-${id}`} aria-current={active === id ? "page" : undefined}
          onClick={(event) => { event.preventDefault(); navigate(id); }}>
          <Icon name={icon} size={22} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
