"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";

type Option<T> = Readonly<{ id: T; name: string; detail: string }>;

export function MapSearchField<T extends string | number>({
  id, label, placeholder = label, listLabel, value, options, empty, chosen, autoFocus, onChange, onPick,
}: Readonly<{
  id: string;
  label: string;
  placeholder?: string;
  listLabel: string;
  value: string;
  options: readonly Option<T>[];
  empty?: string;
  chosen?: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  onPick: (id: T) => void;
}>) {
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(false);
  const [at, setAt] = useState(0);
  const visible = shown && (options.length > 0 || !!empty);
  const active = visible ? options[at] : undefined;
  const activeId = active && `${id}-esito-${active.id}`;

  // Focus stays in the input, so the browser won't scroll the active option for us.
  useEffect(() => {
    if (activeId) list.current?.children[at]?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [activeId, at]);

  function pick(key: T) {
    setShown(false);
    onChange(chosen ?? "");
    onPick(key);
    // Keep the on-screen keyboard from covering the detail sheet.
    if (window.matchMedia("(max-width: 860px), (pointer: coarse)").matches) field.current?.blur();
  }

  return (
    <div className="map-search-field">
      <Icon name="search" size={18} />
      <input ref={field} type="text" role="combobox" value={value} placeholder={placeholder} aria-label={label}
        autoComplete="off" spellCheck={false} autoFocus={autoFocus}
        aria-expanded={visible} aria-controls={`${id}-esiti`} aria-autocomplete="list" aria-activedescendant={activeId}
        onFocus={(event) => {
          setShown(true);
          setAt(0);
          if (chosen !== undefined) event.target.select();
        }}
        onBlur={() => {
          setShown(false);
          if (chosen !== undefined) onChange(chosen);
        }}
        onChange={(event) => { onChange(event.target.value); setAt(0); setShown(true); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
            event.preventDefault();
            setShown(true);
            const next = at + (event.key === "ArrowDown" ? 1 : -1);
            setAt(visible ? Math.max(0, Math.min(options.length - 1, next)) : 0);
          } else if (event.key === "Enter" && active) {
            event.preventDefault();
            pick(active.id);
          } else if (event.key === "Escape" && visible) {
            event.stopPropagation();
            setShown(false);
          }
        }} />
      <div className="map-search-menu" hidden={!visible}>
        <ul ref={list} id={`${id}-esiti`} role="listbox" aria-label={listLabel}>
          {/* Pick on click so the end of a tap cannot press the map behind the list. */}
          {options.map((item, index) => (
            <li key={item.id} id={`${id}-esito-${item.id}`} role="option" aria-selected={index === at}
              onMouseDown={(event) => event.preventDefault()} onClick={() => pick(item.id)}>
              <strong>{item.name}</strong><small>{item.detail}</small>
            </li>
          ))}
          {visible && !options.length ? <li role="option" aria-selected={false} aria-disabled="true"><small>{empty}</small></li> : null}
        </ul>
      </div>
    </div>
  );
}
